// Servidor do app Reunião IA (roda atrás do Gateway Black Hole do Vibecode).
// Toda rota /api exige a sessão do usuário injetada pelo Gateway em X-Vibe-Authorization.
import { createServer } from 'node:http'
import { randomUUID } from 'node:crypto'
import { open, readFile, rm, mkdir, stat } from 'node:fs/promises'
import { join, extname, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'
import { criarCliente, sessaoValida, mensagemParaUsuario } from './vibe.js'
import { opcoesDasListas, camposPresentes } from './campos.js'
import { montarPedido, lerAnalise, hojeEmBrasilia } from './ia.js'
import { tipoDoArquivo, arquivoParaTexto } from './texto.js'
import { transcreverAudio } from './audio.js'
import { salvarNoNegocio } from './crm.js'

const RAIZ = fileURLToPath(new URL('..', import.meta.url))
const DIST = join(RAIZ, 'dist')
const TEMP = process.env.PASTA_TEMP || '/tmp/reuniao-ia'
const PORTA = Number(process.env.PORT) || 3000

const TAMANHO_PARTE = 768 * 1024 // abaixo de 1 MiB, que é o que o Gateway entrega inteiro
const MAX_AUDIO = 500 * 1024 * 1024
const MAX_TEXTO = 20 * 1024 * 1024
const VIDA_JOB_MS = 3 * 3600 * 1000

const uploads = new Map() // id -> { usuario, nome, tamanho, tipo, partes:Set, caminho, criadoEm }
const jobs = new Map() //    id -> { usuario, dealId, etapa, progresso, status, erro, analise, transcricao, ... }

// ---------- utilidades HTTP ----------
function responder (res, status, corpo) {
  const json = JSON.stringify(corpo)
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' })
  res.end(json)
}

async function lerCorpo (req, limite) {
  const pedacos = []
  let total = 0
  for await (const p of req) {
    total += p.length
    if (total > limite) throw Object.assign(new Error('Corpo grande demais'), { status: 413 })
    pedacos.push(p)
  }
  return Buffer.concat(pedacos)
}

async function lerJson (req) {
  const buf = await lerCorpo(req, 1024 * 1024)
  try { return JSON.parse(buf.toString('utf8') || '{}') } catch { throw Object.assign(new Error('JSON inválido'), { status: 400 }) }
}

// Identidade vem só dos headers do Gateway (o Gateway remove os que o navegador tentar forjar).
function quem (req) {
  const sessao = req.headers['x-vibe-authorization']
  if (!sessaoValida(sessao)) return null
  const bruto = String(req.headers['x-vibe-user-id'] || '')
  let nome = ''
  try { nome = decodeURIComponent(String(req.headers['x-vibe-user-name-encoded'] || '')) } catch {}
  return {
    sessao,
    usuario: bruto || 'desconhecido',
    // Só ID numérico serve como responsável no Bitrix24 (pode vir "net_..." ou "share:...").
    usuarioBitrixId: /^\d+$/.test(bruto) ? Number(bruto) : null,
    nome
  }
}

const idNegocio = v => (/^\d{1,12}$/.test(String(v ?? '')) ? String(v) : null)

function erroPublico (erro) {
  const status = erro?.status && erro.status >= 400 && erro.status < 600 ? erro.status : 500
  return { status, corpo: { erro: mensagemParaUsuario(erro), codigo: erro?.codigo || null } }
}

// ---------- rotas da API ----------
async function rotaContexto (req, res, url, eu) {
  const dealId = idNegocio(url.searchParams.get('dealId'))
  const corpo = { usuario: eu.nome || null, negocio: null }
  if (dealId) {
    const chamar = criarCliente(eu.sessao)
    const r = await chamar('GET', `/deals/${dealId}?select=id,title,assignedById`)
    corpo.negocio = { id: String(r.data.id), titulo: r.data.title || `Negócio ${dealId}` }
  }
  responder(res, 200, corpo)
}

async function rotaBuscarNegocios (req, res, url, eu) {
  const termo = String(url.searchParams.get('q') || '').trim().slice(0, 100)
  const chamar = criarCliente(eu.sessao)
  const filtro = termo ? { title: { $contains: termo } } : {}
  const r = await chamar('POST', '/deals/search', {
    json: { filter: filtro, select: ['id', 'title'], order: { updatedAt: 'desc' }, limit: 20 }
  })
  const itens = (r.data || []).map(d => ({ id: String(d.id), titulo: d.title || `Negócio ${d.id}` }))
  responder(res, 200, { itens })
}

async function rotaIniciarUpload (req, res, eu) {
  const { nome, tamanho } = await lerJson(req)
  const tipo = tipoDoArquivo(nome)
  const bytes = Number(tamanho)
  if (!tipo) return responder(res, 400, { erro: 'Formato não aceito. Envie áudio (mp3, m4a, wav, ogg) ou transcrição (txt, vtt, srt, docx).' })
  if (!Number.isInteger(bytes) || bytes <= 0) return responder(res, 400, { erro: 'Arquivo vazio.' })
  if (bytes > (tipo === 'audio' ? MAX_AUDIO : MAX_TEXTO)) {
    return responder(res, 413, { erro: tipo === 'audio' ? 'Áudio acima de 500 MB.' : 'Arquivo de texto acima de 20 MB.' })
  }
  const id = randomUUID()
  await mkdir(TEMP, { recursive: true })
  const caminho = join(TEMP, `${id}${extname(String(nome)).toLowerCase().replace(/[^.a-z0-9]/g, '')}`)
  const fh = await open(caminho, 'w')
  await fh.truncate(bytes)
  await fh.close()
  const totalPartes = Math.ceil(bytes / TAMANHO_PARTE)
  uploads.set(id, { usuario: eu.usuario, nome: String(nome).slice(0, 200), tamanho: bytes, tipo, partes: new Set(), totalPartes, caminho, criadoEm: Date.now() })
  responder(res, 201, { id, tamanhoParte: TAMANHO_PARTE, totalPartes })
}

async function rotaParteUpload (req, res, url, eu, id) {
  const up = uploads.get(id)
  if (!up || up.usuario !== eu.usuario) return responder(res, 404, { erro: 'Envio não encontrado. Comece de novo.' })
  const n = Number(url.searchParams.get('parte'))
  if (!Number.isInteger(n) || n < 0 || n >= up.totalPartes) return responder(res, 400, { erro: 'Parte inválida.' })
  const esperado = n === up.totalPartes - 1 ? up.tamanho - n * TAMANHO_PARTE : TAMANHO_PARTE
  const buf = await lerCorpo(req, TAMANHO_PARTE)
  // O Gateway pode truncar corpo grande sem avisar: conferimos o tamanho de cada parte.
  if (buf.length !== esperado) return responder(res, 422, { erro: 'Parte chegou incompleta.', codigo: 'PARTE_INCOMPLETA' })
  const fh = await open(up.caminho, 'r+')
  await fh.write(buf, 0, buf.length, n * TAMANHO_PARTE)
  await fh.close()
  up.partes.add(n)
  responder(res, 200, { recebidas: up.partes.size, total: up.totalPartes })
}

async function rotaAnalisar (req, res, eu) {
  const corpo = await lerJson(req)
  const dealId = idNegocio(corpo.dealId)
  if (!dealId) return responder(res, 400, { erro: 'Escolha o negócio antes de analisar.' })

  let fonte
  if (corpo.uploadId) {
    const up = uploads.get(String(corpo.uploadId))
    if (!up || up.usuario !== eu.usuario) return responder(res, 404, { erro: 'Arquivo não encontrado. Envie de novo.' })
    if (up.partes.size !== up.totalPartes) return responder(res, 409, { erro: 'O envio do arquivo não terminou.' })
    uploads.delete(String(corpo.uploadId))
    fonte = { tipo: up.tipo, nome: up.nome, caminho: up.caminho }
  } else if (typeof corpo.texto === 'string' && corpo.texto.trim().length >= 80) {
    fonte = { tipo: 'colado', nome: 'texto colado', texto: corpo.texto.slice(0, 600_000) }
  } else {
    return responder(res, 400, { erro: 'Envie um arquivo ou cole a transcrição (pelo menos algumas frases).' })
  }

  // Confere já, com a sessão do usuário, que ele enxerga o negócio.
  const chamar = criarCliente(eu.sessao)
  const negocio = (await chamar('GET', `/deals/${dealId}?select=id,title,assignedById`)).data

  const id = randomUUID()
  const job = {
    id, usuario: eu.usuario, dealId, status: 'processando', etapa: 'Preparando', progresso: 5,
    criadoEm: Date.now(), salvo: null, negocio: { id: dealId, titulo: negocio.title, responsavelId: Number(negocio.assignedById) || null }
  }
  jobs.set(id, job)
  processar(job, fonte, eu.sessao).catch(() => {}) // erros ficam dentro do job
  responder(res, 202, { jobId: id })
}

async function processar (job, fonte, sessao) {
  const chamar = criarCliente(sessao)
  try {
    let transcricao
    if (fonte.tipo === 'audio') {
      job.etapa = 'Transcrevendo o áudio'
      job.progresso = 10
      transcricao = await transcreverAudio({
        chamar,
        arquivo: fonte.caminho,
        pastaTemp: join(TEMP, `partes-${job.id}`),
        idJob: job.id,
        aoProgredir: (i, total) => {
          job.etapa = total > 1 ? `Transcrevendo o áudio (parte ${i + 1} de ${total})` : 'Transcrevendo o áudio'
          job.progresso = 10 + Math.round((i / total) * 55)
        }
      })
      job.origem = `áudio "${fonte.nome}"`
    } else if (fonte.tipo === 'texto') {
      job.etapa = 'Lendo a transcrição'
      transcricao = await arquivoParaTexto(fonte.nome, await readFile(fonte.caminho))
      job.origem = `arquivo "${fonte.nome}"`
    } else {
      transcricao = fonte.texto.trim()
      job.origem = 'texto colado'
    }
    if (fonte.caminho) await rm(fonte.caminho, { force: true })
    if (!transcricao || transcricao.length < 80) throw Object.assign(new Error('Transcrição curta demais para analisar.'), { publica: true })
    job.transcricao = transcricao

    job.etapa = 'Lendo os campos do negócio'
    job.progresso = 70
    const schema = (await chamar('GET', '/deals/fields')).data?.fields || {}
    job.opcoes = opcoesDasListas(schema)
    job.presentes = [...camposPresentes(schema)]

    job.etapa = 'Analisando a conversa com o BitrixGPT'
    job.progresso = 80
    const pedido = montarPedido({ transcricao, tituloNegocio: job.negocio.titulo, opcoes: job.opcoes })
    const resposta = await chamar('POST', '/chat/completions', { json: pedido, timeoutMs: 10 * 60 * 1000 })
    job.analise = lerAnalise(resposta, job.opcoes)

    job.status = 'pronto'
    job.etapa = 'Pronto para revisar'
    job.progresso = 100
  } catch (erro) {
    job.status = 'erro'
    job.erro = erro?.publica ? erro.message : mensagemParaUsuario(erro)
    console.error(`[job ${job.id}] falhou na etapa "${job.etapa}": ${erro?.codigo || ''} ${erro?.status || ''} ${String(erro?.message || '').slice(0, 200)}`)
    if (fonte.caminho) await rm(fonte.caminho, { force: true }).catch(() => {})
  }
}

function rotaJob (res, eu, id) {
  const job = jobs.get(id)
  if (!job || job.usuario !== eu.usuario) return responder(res, 404, { erro: 'Análise não encontrada. Comece de novo.' })
  responder(res, 200, {
    status: job.status, etapa: job.etapa, progresso: job.progresso, erro: job.erro || null,
    negocio: { id: job.negocio.id, titulo: job.negocio.titulo },
    analise: job.analise || null,
    salvo: job.salvo ? resumoSalvo(job.salvo) : null
  })
}

function resumoSalvo (r) {
  return {
    campos: r.campos, comentario: Boolean(r.comentario),
    tarefas: r.tarefas.length, atividades: r.atividades.length,
    falhas: r.erros.map(e => ({ etapa: e.etapa, titulo: e.titulo || null, erro: typeof e.erro === 'string' ? e.erro : mensagemParaUsuario(e.erro) }))
  }
}

async function rotaSalvar (req, res, eu, id) {
  const job = jobs.get(id)
  if (!job || job.usuario !== eu.usuario) return responder(res, 404, { erro: 'Análise não encontrada. Comece de novo.' })
  if (job.status !== 'pronto') return responder(res, 409, { erro: 'A análise ainda não terminou.' })
  if (job.salvo) return responder(res, 200, { salvo: resumoSalvo(job.salvo) }) // não duplica tarefas
  if (job.salvando) return responder(res, 409, { erro: 'Já estou salvando.' })

  const corpo = await lerJson(req)
  const manter = (lista, indices) => (Array.isArray(indices) ? lista.filter((_, i) => indices.includes(i)) : lista)
  const analise = {
    ...job.analise,
    tarefas: manter(job.analise.tarefas, corpo.tarefas),
    atividades: manter(job.analise.atividades, corpo.atividades)
  }

  job.salvando = true
  try {
    const chamar = criarCliente(eu.sessao) // grava com a sessão de quem clicou em salvar
    const resultado = await salvarNoNegocio({
      chamar,
      dealId: job.dealId,
      analise,
      opcoes: job.opcoes,
      presentes: new Set(job.presentes),
      responsavelId: job.negocio.responsavelId || eu.usuarioBitrixId,
      hoje: hojeEmBrasilia().hoje,
      origem: job.origem,
      transcricao: job.transcricao
    })
    for (const e of resultado.erros) {
      console.error(`[job ${job.id}] falha ao salvar (${e.etapa}): ${e.erro?.codigo || ''} ${String(e.erro?.message || e.erro || '').slice(0, 200)}`)
    }
    if (resultado.campos || resultado.comentario || resultado.tarefas.length || resultado.atividades.length) job.salvo = resultado
    responder(res, job.salvo ? 200 : 502, { salvo: resumoSalvo(resultado) })
  } finally {
    job.salvando = false
  }
}

// ---------- arquivos estáticos ----------
const TIPOS = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.png': 'image/png' }

async function estatico (res, caminhoUrl) {
  let relativo = decodeURIComponent(caminhoUrl.split('?')[0])
  if (relativo === '/' || !extname(relativo)) relativo = '/index.html'
  const alvo = normalize(join(DIST, relativo))
  if (!alvo.startsWith(DIST)) return responder(res, 404, { erro: 'Não encontrado' })
  try {
    await stat(alvo)
    const conteudo = await readFile(alvo)
    const cache = relativo.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache'
    res.writeHead(200, { 'Content-Type': TIPOS[extname(alvo)] || 'application/octet-stream', 'Cache-Control': cache })
    res.end(conteudo)
  } catch {
    responder(res, 404, { erro: 'Não encontrado' })
  }
}

// ---------- servidor ----------
export const servidor = createServer(async (req, res) => {
  const url = new URL(req.url, 'http://local')
  const caminho = url.pathname
  try {
    if (caminho === '/healthz') return responder(res, 200, { ok: true })
    if (!caminho.startsWith('/api/')) {
      // O Bitrix24 abre o placement com POST; a casca é a mesma.
      if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'POST') return await estatico(res, caminho)
      return responder(res, 405, { erro: 'Método não permitido' })
    }

    const eu = quem(req)
    if (!eu) return responder(res, 401, { erro: 'Abra o aplicativo pelo Bitrix24.', codigo: 'SESSAO_AUSENTE' })

    let m
    if (req.method === 'GET' && caminho === '/api/contexto') return await rotaContexto(req, res, url, eu)
    if (req.method === 'GET' && caminho === '/api/negocios') return await rotaBuscarNegocios(req, res, url, eu)
    if (req.method === 'POST' && caminho === '/api/uploads') return await rotaIniciarUpload(req, res, eu)
    if (req.method === 'PUT' && (m = /^\/api\/uploads\/([0-9a-f-]{36})$/.exec(caminho))) return await rotaParteUpload(req, res, url, eu, m[1])
    if (req.method === 'POST' && caminho === '/api/analises') return await rotaAnalisar(req, res, eu)
    if (req.method === 'GET' && (m = /^\/api\/analises\/([0-9a-f-]{36})$/.exec(caminho))) return rotaJob(res, eu, m[1])
    if (req.method === 'POST' && (m = /^\/api\/analises\/([0-9a-f-]{36})\/salvar$/.exec(caminho))) return await rotaSalvar(req, res, eu, m[1])
    return responder(res, 404, { erro: 'Rota não encontrada' })
  } catch (erro) {
    if (erro?.status === 413 || erro?.status === 400) return responder(res, erro.status, { erro: erro.message })
    console.error(`[${req.method} ${caminho}] ${erro?.codigo || ''} ${erro?.status || ''} ${String(erro?.message || '').slice(0, 200)}`)
    const { status, corpo } = erroPublico(erro)
    if (!res.headersSent) responder(res, status, corpo)
  }
})

// Limpeza: envios e análises antigos saem da memória e do disco.
setInterval(async () => {
  const limite = Date.now() - VIDA_JOB_MS
  for (const [id, up] of uploads) if (up.criadoEm < limite) { uploads.delete(id); await rm(up.caminho, { force: true }).catch(() => {}) }
  for (const [id, job] of jobs) if (job.criadoEm < limite) jobs.delete(id)
}, 10 * 60 * 1000).unref()

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  servidor.listen(PORTA, () => console.log(`Reunião IA ouvindo na porta ${PORTA}`))
}

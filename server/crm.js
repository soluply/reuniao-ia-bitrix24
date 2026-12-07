// Monta e grava no Bitrix24 o resultado da análise: campos do negócio, comentário na
// timeline, tarefas (entregas) e to-dos do CRM (próximos contatos).
// As funções "montar*" são puras e cobertas por teste; "salvarNoNegocio" faz as chamadas.
import { CAMPOS_TEXTO, CAMPOS_LISTA, CAMPO_NUMERO, CAMPO_DATA, CAMPO_REUNIAO_REALIZADA } from './campos.js'

const FUSO = '-03:00' // Brasília, sem horário de verão desde 2019

// Texto que veio de fora (transcrição/IA) não pode virar BBCode no Bitrix24.
export function escaparBBCode (texto) {
  return String(texto ?? '').replace(/\[/g, '(').replace(/\]/g, ')')
}

export function montarCamposNegocio (analise, opcoes, presentes) {
  const campos = {}
  const pode = codigo => !presentes || presentes.has(codigo)

  for (const [chave, { codigo }] of Object.entries(CAMPOS_TEXTO)) {
    const valor = analise[chave]
    if (valor && pode(codigo)) campos[codigo] = valor
  }
  if (analise[CAMPO_NUMERO.chave] != null && pode(CAMPO_NUMERO.codigo)) {
    campos[CAMPO_NUMERO.codigo] = analise[CAMPO_NUMERO.chave]
  }
  if (analise[CAMPO_DATA.chave] && pode(CAMPO_DATA.codigo)) {
    campos[CAMPO_DATA.codigo] = analise[CAMPO_DATA.chave]
  }
  for (const [chave, { codigo }] of Object.entries(CAMPOS_LISTA)) {
    const opcao = (opcoes?.[chave] || []).find(o => o.valor === analise[chave])
    if (opcao && pode(codigo)) campos[codigo] = opcao.id // lista grava o ID, não o rótulo
  }
  if (opcoes?._reuniaoRealizadaId && pode(CAMPO_REUNIAO_REALIZADA.codigo)) {
    campos[CAMPO_REUNIAO_REALIZADA.codigo] = opcoes._reuniaoRealizadaId
  }
  return campos
}

export function montarComentario (analise, { origem }) {
  const e = escaparBBCode
  const linhas = ['[B]Resumo da reunião (IA)[/B]', e(analise.resumo)]
  if (analise.pontosChave?.length) {
    linhas.push('', '[B]Pontos-chave[/B]', ...analise.pontosChave.map(p => `• ${e(p)}`))
  }
  const detalhes = [
    ['Dor principal', analise.dorPrincipal],
    ['Sistema atual', analise.sistemaAtual],
    ['Decisor', analise.decisor],
    ['Objeções', analise.objecoes],
    ['Próximo passo', analise.proximoPasso]
  ].filter(([, v]) => v)
  if (detalhes.length) {
    linhas.push('', ...detalhes.map(([r, v]) => `[B]${r}:[/B] ${e(v)}`))
  }
  if (analise.tarefas?.length || analise.atividades?.length) {
    linhas.push('', '[B]Criado a partir desta reunião[/B]')
    for (const t of analise.tarefas || []) linhas.push(`• Tarefa: ${e(t.titulo)}`)
    for (const a of analise.atividades || []) linhas.push(`• ${e(a.tipo)}: ${e(a.titulo)}`)
  }
  linhas.push('', `Fonte: ${e(origem)}. Gerado pelo app Reunião IA; confira antes de usar com o cliente.`)
  return linhas.join('\n')
}

// Próximo dia útil a partir de "hoje" (AAAA-MM-DD), pulando sábado e domingo.
export function diaUtil (hoje, diasAFrente) {
  const d = new Date(`${hoje}T12:00:00Z`)
  let faltam = diasAFrente
  while (faltam > 0) {
    d.setUTCDate(d.getUTCDate() + 1)
    const dia = d.getUTCDay()
    if (dia !== 0 && dia !== 6) faltam--
  }
  return d.toISOString().slice(0, 10)
}

export function montarTarefas (analise, { dealId, responsavelId, hoje }) {
  return (analise.tarefas || []).map(t => ({
    title: t.titulo,
    description: [escaparBBCode(t.descricao), '', 'Criada pelo app Reunião IA a partir da reunião registrada no negócio.'].join('\n').trim(),
    responsibleId: responsavelId,
    deadline: `${t.prazo || diaUtil(hoje, 2)}T18:00:00${FUSO}`,
    ufCrmTask: [`D_${dealId}`] // tem de ser lista: string é aceita em silêncio e a tarefa fica sem vínculo
  }))
}

export function montarAtividades (analise, { dealId, responsavelId, hoje }) {
  return (analise.atividades || []).map(a => ({
    ownerTypeId: 2,
    ownerId: Number(dealId),
    deadline: a.dataHora ? `${a.dataHora}:00${FUSO}` : `${diaUtil(hoje, 1)}T10:00:00${FUSO}`,
    title: `${a.tipo}: ${a.titulo}`.slice(0, 250),
    description: escaparBBCode(a.descricao),
    responsibleId: responsavelId,
    pingOffsets: [30]
  }))
}

// Grava tudo. Cada etapa é independente: se uma falhar, as outras seguem e o erro volta no resumo.
export async function salvarNoNegocio ({ chamar, dealId, analise, opcoes, presentes, responsavelId, hoje, origem, transcricao }) {
  const resultado = { campos: null, comentario: null, tarefas: [], atividades: [], erros: [] }

  const campos = montarCamposNegocio(analise, opcoes, presentes)
  if (Object.keys(campos).length) {
    try {
      const r = await chamar('PATCH', `/deals/${dealId}`, { json: campos })
      resultado.campos = Object.keys(campos).length
      const avisos = (r?.meta?.warnings || []).filter(w => w?.code === 'UNRECOGNIZED_WRITE_FIELD')
      if (avisos.length) resultado.erros.push({ etapa: 'campos', erro: `${avisos.length} campo(s) não reconhecido(s)` })
    } catch (erro) {
      resultado.erros.push({ etapa: 'campos', erro })
    }
  }

  const comentario = { entityType: 'deal', entityId: Number(dealId), comment: montarComentario(analise, { origem }) }
  if (transcricao) {
    comentario.FILES = [['transcricao-reuniao.txt', Buffer.from(transcricao, 'utf8').toString('base64')]]
  }
  try {
    const r = await chamar('POST', '/timelines', { json: comentario })
    resultado.comentario = r?.data?.id ?? true
  } catch (erro) {
    // Sem o anexo, ao menos o resumo entra.
    if (comentario.FILES) {
      try {
        delete comentario.FILES
        const r = await chamar('POST', '/timelines', { json: comentario })
        resultado.comentario = r?.data?.id ?? true
        resultado.erros.push({ etapa: 'anexo', erro })
      } catch (erro2) {
        resultado.erros.push({ etapa: 'comentario', erro: erro2 })
      }
    } else {
      resultado.erros.push({ etapa: 'comentario', erro })
    }
  }

  for (const corpo of montarTarefas(analise, { dealId, responsavelId, hoje })) {
    try {
      const r = await chamar('POST', '/tasks', { json: corpo })
      resultado.tarefas.push({ id: r?.data?.id, titulo: corpo.title })
    } catch (erro) {
      resultado.erros.push({ etapa: 'tarefa', titulo: corpo.title, erro })
    }
  }

  for (const corpo of montarAtividades(analise, { dealId, responsavelId, hoje })) {
    try {
      const r = await chamar('POST', '/activity-todos', { json: corpo })
      resultado.atividades.push({ id: r?.data?.id, titulo: corpo.title })
    } catch (erro) {
      // 502 com createdId: a atividade foi criada, só a leitura falhou. Não repetir.
      if (erro?.codigo === 'ACTIVITY_CREATED_READ_FAILED') resultado.atividades.push({ id: null, titulo: corpo.title })
      else resultado.erros.push({ etapa: 'atividade', titulo: corpo.title, erro })
    }
  }

  return resultado
}

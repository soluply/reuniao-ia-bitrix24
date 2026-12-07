import { test } from 'node:test'
import assert from 'node:assert/strict'
import { montarCamposNegocio, montarComentario, montarTarefas, montarAtividades, diaUtil, escaparBBCode, salvarNoNegocio } from '../server/crm.js'
import { opcoesDasListas, camposPresentes } from '../server/campos.js'

const schema = {
  ufCrmResumoReuniao: { type: 'string' },
  ufCrmDorPrincipal: { type: 'string' },
  ufCrmSistemaAtual: { type: 'string' },
  ufCrmDecisorPapel: { type: 'string' },
  ufCrmObjecoes: { type: 'string' },
  ufCrmProximoPasso: { type: 'string' },
  ufCrmNumUsuarios: { type: 'integer' },
  ufCrmDataProximoPasso: { type: 'date' },
  ufCrmProdutoInteresse: { type: 'enumeration', items: [{ ID: '1', VALUE: 'Bitrix24 Standard' }, { ID: '2', VALUE: 'Bitrix24 Professional' }] },
  ufCrmTemperatura: { type: 'enumeration', items: [{ ID: '11', VALUE: 'Quente' }, { ID: '12', VALUE: 'Morno' }, { ID: '13', VALUE: 'Frio' }] },
  ufCrmEtapaSugerida: { type: 'enumeration', items: [{ ID: '21', VALUE: 'Descoberta' }, { ID: '22', VALUE: 'Proposta enviada' }] },
  ufCrmReuniaoRealizada: { type: 'enumeration', items: [{ ID: '31', VALUE: 'Sim' }, { ID: '32', VALUE: 'Não' }] }
}
const opcoes = opcoesDasListas(schema)
const presentes = camposPresentes(schema)

const analise = {
  resumo: 'Cliente quer organizar o funil.',
  pontosChave: ['Usa planilha hoje'],
  dorPrincipal: 'Perde leads no WhatsApp',
  sistemaAtual: 'Planilha',
  decisor: 'Sócia, decide sozinha',
  objecoes: null,
  proximoPasso: 'Enviar proposta',
  numUsuarios: 12,
  produtoInteresse: 'Bitrix24 Professional',
  temperatura: 'Quente',
  etapaSugerida: 'Proposta enviada',
  dataProximoPasso: '2026-12-10',
  tarefas: [{ titulo: 'Enviar proposta', descricao: 'Com 12 usuários', prazo: null }],
  atividades: [{ tipo: 'Ligação', titulo: 'Ligar para confirmar', descricao: '', dataHora: '2026-12-11T15:00' }]
}

test('lista grava o ID da opção, não o rótulo', () => {
  const c = montarCamposNegocio(analise, opcoes, presentes)
  assert.equal(c.ufCrmTemperatura, '11')
  assert.equal(c.ufCrmProdutoInteresse, '2')
  assert.equal(c.ufCrmEtapaSugerida, '22')
  assert.equal(c.ufCrmReuniaoRealizada, '31') // Reunião Realizada = Sim
})

test('campo vazio na análise não apaga o valor que já está no negócio', () => {
  const c = montarCamposNegocio(analise, opcoes, presentes)
  assert.ok(!('ufCrmObjecoes' in c))
  assert.equal(c.ufCrmNumUsuarios, 12)
  assert.equal(c.ufCrmDataProximoPasso, '2026-12-10')
})

test('campo que não existe no portal é pulado', () => {
  const semData = new Set([...presentes].filter(c => c !== 'ufCrmDataProximoPasso'))
  const c = montarCamposNegocio(analise, opcoes, semData)
  assert.ok(!('ufCrmDataProximoPasso' in c))
})

test('texto da reunião não vira BBCode no comentário', () => {
  const maldosa = { ...analise, resumo: 'Veja [URL=http://x.example]aqui[/URL] e [USER=1]chefe[/USER]' }
  const comentario = montarComentario(maldosa, { origem: 'texto colado' })
  assert.ok(!comentario.includes('[URL'))
  assert.ok(!comentario.includes('[USER'))
  assert.ok(comentario.includes('(URL=http://x.example)aqui(/URL)'))
  assert.ok(comentario.startsWith('[B]Resumo da reunião (IA)[/B]')) // a formatação nossa continua
  assert.equal(escaparBBCode('[b]'), '(b)')
})

test('tarefa vai vinculada ao negócio como lista D_<id> e prazo padrão em 2 dias úteis', () => {
  const [t] = montarTarefas(analise, { dealId: '42', responsavelId: 7, hoje: '2026-12-04' }) // sexta
  assert.deepEqual(t.ufCrmTask, ['D_42'])
  assert.equal(t.deadline, '2026-12-08T18:00:00-03:00') // pula o fim de semana
  assert.equal(t.responsibleId, 7)
})

test('to-do usa data e hora combinadas, no fuso de Brasília', () => {
  const [a] = montarAtividades(analise, { dealId: '42', responsavelId: 7, hoje: '2026-12-07' })
  assert.equal(a.ownerTypeId, 2)
  assert.equal(a.ownerId, 42)
  assert.equal(a.deadline, '2026-12-11T15:00:00-03:00')
  assert.equal(a.title, 'Ligação: Ligar para confirmar')
})

test('to-do sem data cai no próximo dia útil às 10h', () => {
  const [a] = montarAtividades({ atividades: [{ tipo: 'Follow-up', titulo: 'Retomar', descricao: '', dataHora: null }] }, { dealId: '1', responsavelId: 1, hoje: '2026-12-05' })
  assert.equal(a.deadline, '2026-12-07T10:00:00-03:00')
})

test('diaUtil pula sábado e domingo', () => {
  assert.equal(diaUtil('2026-12-04', 1), '2026-12-07')
  assert.equal(diaUtil('2026-12-07', 2), '2026-12-09')
})

test('falha numa tarefa não impede o resto de ser salvo', async () => {
  const chamadas = []
  const chamar = async (metodo, caminho, { json }) => {
    chamadas.push(`${metodo} ${caminho}`)
    if (caminho === '/tasks') throw Object.assign(new Error('x'), { status: 403, codigo: 'BITRIX_ACCESS_DENIED' })
    return { data: { id: 1 } }
  }
  const r = await salvarNoNegocio({ chamar, dealId: '42', analise, opcoes, presentes, responsavelId: 7, hoje: '2026-12-07', origem: 'texto colado', transcricao: 'abc' })
  assert.deepEqual(chamadas, ['PATCH /deals/42', 'POST /timelines', 'POST /tasks', 'POST /activity-todos'])
  assert.equal(r.atividades.length, 1)
  assert.equal(r.erros[0].etapa, 'tarefa')
})

test('comentário é salvo sem anexo se o anexo for recusado', async () => {
  let tentativas = 0
  const chamar = async (metodo, caminho, { json }) => {
    if (caminho === '/timelines') {
      tentativas++
      if (json.FILES) throw Object.assign(new Error('x'), { status: 400, codigo: 'INVALID_FILES_SHAPE' })
    }
    return { data: { id: 9 } }
  }
  const r = await salvarNoNegocio({ chamar, dealId: '42', analise: { ...analise, tarefas: [], atividades: [] }, opcoes, presentes, responsavelId: 7, hoje: '2026-12-07', origem: 'x', transcricao: 'abc' })
  assert.equal(tentativas, 2)
  assert.equal(r.comentario, 9)
  assert.equal(r.erros[0].etapa, 'anexo')
})

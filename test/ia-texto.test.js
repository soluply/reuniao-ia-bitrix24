import { test } from 'node:test'
import assert from 'node:assert/strict'
import { montarSchema, montarPedido, lerAnalise, hojeEmBrasilia } from '../server/ia.js'
import { legendaParaTexto, segmentosParaTexto, tipoDoArquivo } from '../server/texto.js'
import { sessaoValida, criarCliente } from '../server/vibe.js'

const opcoes = {
  produtoInteresse: [{ id: '1', valor: 'Bitrix24 Standard' }],
  temperatura: [{ id: '11', valor: 'Quente' }, { id: '12', valor: 'Morno' }],
  etapaSugerida: [{ id: '21', valor: 'Descoberta' }]
}

test('schema estrito: todo campo é obrigatório e listas aceitam só as opções do portal', () => {
  const s = montarSchema(opcoes)
  assert.deepEqual(s.required.sort(), Object.keys(s.properties).sort())
  assert.equal(s.additionalProperties, false)
  assert.deepEqual(s.properties.temperatura.enum, ['Quente', 'Morno', null])
  assert.equal(s.properties.tarefas.items.additionalProperties, false)
})

test('pedido usa o BitrixGPT 5.6 Agent com json_schema strict', () => {
  const p = montarPedido({ transcricao: 'x'.repeat(100), tituloNegocio: 'Teste', opcoes, agora: new Date('2026-12-07T15:00:00Z') })
  assert.equal(p.model, 'bitrix/bitrixgpt-5.6-agent')
  assert.equal(p.response_format.json_schema.strict, true)
  assert.match(p.messages[0].content, /segunda-feira, 2026-12-07/)
})

test('lerAnalise descarta valor fora das opções e datas inválidas', () => {
  const conteudo = JSON.stringify({
    resumo: ' ok ', pontosChave: ['a', ''], dorPrincipal: '', sistemaAtual: null, decisor: null, objecoes: null, proximoPasso: null,
    numUsuarios: -3, produtoInteresse: 'Produto inventado', temperatura: 'Quente', etapaSugerida: null,
    dataProximoPasso: '10/12/2026',
    tarefas: [{ titulo: 'Enviar proposta', descricao: 'x', prazo: '2026-13-40' }, { titulo: '', descricao: '', prazo: null }],
    atividades: [{ tipo: 'Telegrama', titulo: 'Ligar', descricao: '', dataHora: '2026-12-11T15:00' }]
  })
  const a = lerAnalise({ choices: [{ message: { content: conteudo } }] }, opcoes)
  assert.equal(a.resumo, 'ok')
  assert.deepEqual(a.pontosChave, ['a'])
  assert.equal(a.dorPrincipal, null)
  assert.equal(a.numUsuarios, null)
  assert.equal(a.produtoInteresse, null)
  assert.equal(a.temperatura, 'Quente')
  assert.equal(a.dataProximoPasso, '2026-12-11') // data inválida descartada; cai no 1º compromisso com data
  assert.equal(a.tarefas.length, 1)
  assert.equal(a.tarefas[0].prazo, null)
  assert.equal(a.atividades[0].tipo, 'Follow-up')
  assert.equal(a.atividades[0].dataHora, '2026-12-11T15:00')
})

test('lerAnalise recusa resposta sem JSON', () => {
  assert.throws(() => lerAnalise({ choices: [{ message: { content: 'não sei' } }] }, opcoes), /JSON inválido/)
})

test('hoje em Brasília vira o dia à meia-noite local, não UTC', () => {
  assert.equal(hojeEmBrasilia(new Date('2026-12-08T02:30:00Z')).hoje, '2026-12-07')
})

test('legenda VTT vira texto com falante e sem tempos', () => {
  const vtt = 'WEBVTT\n\nNOTE gerado\nlinha da nota\n\n1\n00:00:01.000 --> 00:00:03.000\n<v Ana>Bom dia, tudo bem?\n\n2\n00:00:03.500 --> 00:00:05.000\n<v Bruno>Tudo ótimo.'
  assert.equal(legendaParaTexto(vtt), 'Ana: Bom dia, tudo bem?\nBruno: Tudo ótimo.')
})

test('SRT vira texto corrido', () => {
  const srt = '1\n00:00:01,000 --> 00:00:02,000\nOlá\n\n2\n00:00:02,000 --> 00:00:03,000\nQuero uma proposta'
  assert.equal(legendaParaTexto(srt), 'Olá\nQuero uma proposta')
})

test('segmentos da diarização viram falas agrupadas por falante', () => {
  const t = segmentosParaTexto([
    { speaker: '1', text: 'Oi.' }, { speaker: '1', text: 'Tudo bem?' }, { speaker: '2', text: 'Tudo.' }, { speaker: null, text: '' }
  ])
  assert.equal(t, 'Falante 1: Oi. Tudo bem?\nFalante 2: Tudo.')
})

test('tipo do arquivo pela extensão', () => {
  assert.equal(tipoDoArquivo('reuniao.M4A'), 'audio')
  assert.equal(tipoDoArquivo('ata.docx'), 'texto')
  assert.equal(tipoDoArquivo('foto.png'), null)
})

test('sessão só no formato que o Gateway injeta', () => {
  assert.equal(sessaoValida('Bearer vibe_session_abcdefghijklmnop1234'), true)
  assert.equal(sessaoValida('Bearer qualquer'), false)
  assert.equal(sessaoValida(undefined), false)
})

test('sem chave do app no servidor, recusa', () => {
  const antes = process.env.VIBE_APP_KEY
  process.env.VIBE_APP_KEY = ''
  try {
    assert.throws(() => criarCliente('Bearer vibe_session_abcdefghijklmnop1234'), /Chave do aplicativo/)
  } finally {
    if (antes === undefined) delete process.env.VIBE_APP_KEY
    else process.env.VIBE_APP_KEY = antes
  }
})

test('sem data do próximo passo, usa o primeiro compromisso com data', () => {
  const conteudo = JSON.stringify({
    resumo: 'r', pontosChave: [], dorPrincipal: null, sistemaAtual: null, decisor: null, objecoes: null, proximoPasso: null,
    numUsuarios: null, produtoInteresse: null, temperatura: null, etapaSugerida: null, dataProximoPasso: null,
    tarefas: [{ titulo: 'Enviar proposta', descricao: '', prazo: '2026-12-10' }],
    atividades: [{ tipo: 'Ligação', titulo: 'Ligar', descricao: '', dataHora: '2026-12-09T14:00' }]
  })
  assert.equal(lerAnalise({ choices: [{ message: { content: conteudo } }] }, opcoes).dataProximoPasso, '2026-12-09')
})

test('calendário dá o dia da semana certo para a IA', async () => {
  const { calendarioDe } = await import('../server/ia.js')
  assert.equal(calendarioDe('2026-12-07', 4).split('\n')[3], '2026-12-11 (sexta-feira)')
})

// Campos do negócio que a análise preenche. A chave é o nome que a IA devolve;
// `codigo` é o campo personalizado do negócio no Bitrix24, no formato da API do Vibecode
// (UF_CRM_RESUMO_REUNIAO vira ufCrmResumoReuniao). Crie os campos com esses códigos ou troque
// os códigos abaixo pelos do seu portal (veja em GET /v1/deals/fields). Campo que não existe é pulado. Listas (enumeration) são gravadas pelo ID da opção,
// que o servidor descobre em tempo real pelo rótulo.

export const CAMPOS_TEXTO = {
  resumo: { codigo: 'ufCrmResumoReuniao', rotulo: 'Resumo da reunião' },
  dorPrincipal: { codigo: 'ufCrmDorPrincipal', rotulo: 'Dor principal' },
  sistemaAtual: { codigo: 'ufCrmSistemaAtual', rotulo: 'Sistema atual' },
  decisor: { codigo: 'ufCrmDecisorPapel', rotulo: 'Decisor / papel do contato' },
  objecoes: { codigo: 'ufCrmObjecoes', rotulo: 'Objeções' },
  proximoPasso: { codigo: 'ufCrmProximoPasso', rotulo: 'Próximo passo' }
}

export const CAMPO_NUMERO = { chave: 'numUsuarios', codigo: 'ufCrmNumUsuarios', rotulo: 'Nº de usuários' }
export const CAMPO_DATA = { chave: 'dataProximoPasso', codigo: 'ufCrmDataProximoPasso', rotulo: 'Data do próximo passo' }

export const CAMPOS_LISTA = {
  produtoInteresse: { codigo: 'ufCrmProdutoInteresse', rotulo: 'Produto de interesse' },
  temperatura: { codigo: 'ufCrmTemperatura', rotulo: 'Temperatura' },
  etapaSugerida: { codigo: 'ufCrmEtapaSugerida', rotulo: 'Etapa sugerida do funil' }
}

// Marcado sempre como "Sim" depois de uma análise salva.
export const CAMPO_REUNIAO_REALIZADA = { codigo: 'ufCrmReuniaoRealizada', valor: 'Sim' }

export const TIPOS_ATIVIDADE = ['Ligação', 'Reunião', 'Follow-up', 'E-mail', 'WhatsApp']

// Lê as opções das listas a partir do schema do Bitrix24:
// { produtoInteresse: [{ id: '1', valor: 'Bitrix24 Standard' }, ...], ... }
export function opcoesDasListas (schemaCampos) {
  const opcoes = {}
  for (const [chave, campo] of Object.entries(CAMPOS_LISTA)) {
    const itens = schemaCampos?.[campo.codigo]?.items || []
    opcoes[chave] = itens
      .filter(i => i && i.ID != null && typeof i.VALUE === 'string')
      .map(i => ({ id: String(i.ID), valor: i.VALUE }))
  }
  const realizada = schemaCampos?.[CAMPO_REUNIAO_REALIZADA.codigo]?.items || []
  const sim = realizada.find(i => i?.VALUE === CAMPO_REUNIAO_REALIZADA.valor)
  opcoes._reuniaoRealizadaId = sim ? String(sim.ID) : null
  return opcoes
}

// Quais campos existem de fato no portal (os ausentes são pulados, com aviso).
export function camposPresentes (schemaCampos) {
  const todos = [
    ...Object.values(CAMPOS_TEXTO).map(c => c.codigo),
    CAMPO_NUMERO.codigo,
    CAMPO_DATA.codigo,
    ...Object.values(CAMPOS_LISTA).map(c => c.codigo),
    CAMPO_REUNIAO_REALIZADA.codigo
  ]
  return new Set(todos.filter(c => schemaCampos && c in schemaCampos))
}

// Cliente da API do Vibecode em nome do usuário que abriu o app.
// A sessão do usuário chega pelo Gateway no header X-Vibe-Authorization e é
// repassada como Authorization, junto com a chave do próprio app (VIBE_APP_KEY).
// Nunca registrar em log nem devolver ao navegador a sessão ou a chave.

const BASE = 'https://vibecode.bitrix24.com/v1'

export class ErroVibe extends Error {
  constructor (status, codigo, mensagem, retryAfter) {
    super(mensagem || codigo || `HTTP ${status}`)
    this.status = status
    this.codigo = codigo || null
    this.retryAfter = retryAfter ? Number(retryAfter) : null
  }
}

export function chaveDoApp () {
  const chave = process.env.VIBE_APP_KEY || ''
  // Sem segredo, recusa.
  if (!/^vibe_app_[A-Za-z0-9_]{24,}$/.test(chave)) {
    throw new ErroVibe(500, 'APP_KEY_AUSENTE', 'Chave do aplicativo não configurada no servidor.')
  }
  return chave
}

// Aceita só o formato que o Gateway injeta: "Bearer vibe_session_...".
export function sessaoValida (valor) {
  return typeof valor === 'string' && /^Bearer vibe_session_[A-Za-z0-9._-]{16,}$/.test(valor)
}

const espera = ms => new Promise(resolve => setTimeout(resolve, ms))

export function criarCliente (sessao, { fetchImpl = fetch, tentativas = 3 } = {}) {
  if (!sessaoValida(sessao)) throw new ErroVibe(401, 'SESSAO_AUSENTE', 'Sessão do Bitrix24 ausente.')
  const chave = chaveDoApp()

  async function chamar (metodo, caminho, { json, form, headers = {}, timeoutMs = 60_000 } = {}) {
    const h = {
      'X-Api-Key': chave,
      Authorization: sessao,
      'X-Crm-Api': 'v2',
      'X-Vibe-Timezone': 'America/Sao_Paulo',
      ...headers
    }
    let body
    if (json !== undefined) {
      h['Content-Type'] = 'application/json'
      body = JSON.stringify(json)
    } else if (form) {
      body = form
    }

    for (let tentativa = 1; ; tentativa++) {
      const resp = await fetchImpl(BASE + caminho, {
        method: metodo,
        headers: h,
        body,
        redirect: 'manual',
        signal: AbortSignal.timeout(timeoutMs)
      })
      const texto = await resp.text()
      let dados
      try { dados = texto ? JSON.parse(texto) : {} } catch { dados = { bruto: texto } }

      const falhou = !resp.ok || dados?.success === false
      if (!falhou) return dados

      const erro = dados?.error || {}
      const codigo = erro.code || erro.type || dados?.code || null
      const retryAfter = resp.headers.get('retry-after')
      // 429 e congestionamento da IA: espera o que o servidor pediu e tenta de novo.
      if (resp.status === 429 && tentativa < tentativas) {
        await espera(Math.min(Number(retryAfter) || 2, 30) * 1000)
        continue
      }
      throw new ErroVibe(resp.status, codigo, erro.message || dados?.message || `HTTP ${resp.status}`, retryAfter)
    }
  }

  return chamar
}

// Mensagem curta e sem detalhe técnico para mostrar ao vendedor.
export function mensagemParaUsuario (erro) {
  const codigo = erro?.codigo || ''
  if (erro?.status === 401) return 'Sua sessão no Bitrix24 expirou. Feche e abra o aplicativo de novo.'
  if (codigo === 'BITRIX_ACCESS_DENIED' || erro?.status === 403) return 'Você não tem permissão para alterar este negócio.'
  if (codigo === 'ENTITY_NOT_FOUND') return 'Negócio não encontrado.'
  if (/quota|budget|balance/i.test(codigo)) return 'O saldo de IA da conta acabou. Fale com o administrador do Bitrix24.'
  if (codigo === 'request_too_large') return 'Um trecho do áudio ficou grande demais para transcrever.'
  if (codigo === 'invalid_audio' || codigo === 'empty_file') return 'Não consegui ler esse áudio. Tente outro formato (mp3, m4a ou wav).'
  if (erro?.status === 429 || /congested|pacing|cooldown/i.test(codigo)) return 'A IA está ocupada agora. Tente de novo em alguns minutos.'
  return 'Algo deu errado. Tente de novo; se continuar, avise o suporte.'
}

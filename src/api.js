// Chamadas ao servidor do app. A sessão do Bitrix24 é posta pelo Gateway do Vibecode;
// o navegador nunca vê nem guarda token.

async function pedir (metodo, caminho, corpo, extra = {}) {
  const resp = await fetch(caminho, {
    method: metodo,
    headers: corpo instanceof Blob ? { 'Content-Type': 'application/octet-stream' } : corpo ? { 'Content-Type': 'application/json' } : {},
    body: corpo instanceof Blob ? corpo : corpo ? JSON.stringify(corpo) : undefined,
    credentials: 'same-origin',
    ...extra
  })
  let dados = {}
  try { dados = await resp.json() } catch {}
  if (!resp.ok) {
    const erro = new Error(dados.erro || 'Algo deu errado. Tente de novo.')
    erro.status = resp.status
    erro.codigo = dados.codigo
    throw erro
  }
  return dados
}

export const contexto = dealId => pedir('GET', `/api/contexto${dealId ? `?dealId=${encodeURIComponent(dealId)}` : ''}`)
export const buscarNegocios = termo => pedir('GET', `/api/negocios?q=${encodeURIComponent(termo || '')}`)
export const iniciarAnalise = corpo => pedir('POST', '/api/analises', corpo)
export const consultarAnalise = id => pedir('GET', `/api/analises/${id}`)
export const salvarAnalise = (id, corpo) => pedir('POST', `/api/analises/${id}/salvar`, corpo)

// Envia o arquivo em partes abaixo de 1 MiB (o Gateway não entrega corpo maior inteiro).
export async function enviarArquivo (arquivo, aoProgredir = () => {}) {
  const { id, tamanhoParte, totalPartes } = await pedir('POST', '/api/uploads', { nome: arquivo.name, tamanho: arquivo.size })
  let feitas = 0
  const fila = [...Array(totalPartes).keys()]
  async function trabalhador () {
    while (fila.length) {
      const n = fila.shift()
      const pedaco = arquivo.slice(n * tamanhoParte, Math.min(arquivo.size, (n + 1) * tamanhoParte))
      for (let tentativa = 1; ; tentativa++) {
        try {
          await pedir('PUT', `/api/uploads/${id}?parte=${n}`, pedaco)
          break
        } catch (erro) {
          if (tentativa >= 3 || erro.status === 404 || erro.status === 401) throw erro
          await new Promise(r => setTimeout(r, 800 * tentativa))
        }
      }
      aoProgredir(++feitas / totalPartes)
    }
  }
  await Promise.all([trabalhador(), trabalhador(), trabalhador()])
  return id
}

// Contexto do placement: na aba do negócio o Bitrix24 manda o ID em placement_options.
export function lerPlacement () {
  const p = new URLSearchParams(location.search)
  let opcoes = {}
  try { opcoes = JSON.parse(p.get('placement_options') || p.get('PLACEMENT_OPTIONS') || '{}') } catch {}
  const id = String(opcoes.ID ?? opcoes.id ?? p.get('dealId') ?? '')
  return { placement: p.get('placement') || p.get('PLACEMENT') || '', dealId: /^\d+$/.test(id) ? id : null }
}

// Altura automática do iframe (precisa de placementResizeEnabled no app).
export function ajustarAltura () {
  const avisar = () => window.parent?.postMessage({ type: 'vibe:resize', height: document.documentElement.scrollHeight }, '*')
  new ResizeObserver(avisar).observe(document.body)
  avisar()
}

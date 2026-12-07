// Extrai texto corrido de arquivos de transcrição (.txt, .md, .vtt, .srt, .docx).
import mammoth from 'mammoth'

export const EXT_AUDIO = ['mp3', 'm4a', 'wav', 'ogg', 'oga', 'opus', 'webm', 'mp4', 'aac', 'flac', 'mpeg', 'mpga']
export const EXT_TEXTO = ['txt', 'md', 'vtt', 'srt', 'docx']

export function extensao (nome) {
  const m = /\.([A-Za-z0-9]{1,5})$/.exec(String(nome || ''))
  return m ? m[1].toLowerCase() : ''
}

export function tipoDoArquivo (nome) {
  const ext = extensao(nome)
  if (EXT_AUDIO.includes(ext)) return 'audio'
  if (EXT_TEXTO.includes(ext)) return 'texto'
  return null
}

// WebVTT e SRT: tira cabeçalho, numeração e tempos; mantém o falante de <v Nome>.
export function legendaParaTexto (conteudo) {
  const linhas = String(conteudo).replace(/^﻿/, '').split(/\r?\n/)
  const saida = []
  let ultimo = null
  let pularBloco = false
  for (const bruta of linhas) {
    const linha = bruta.trim()
    if (!linha) { pularBloco = false; continue }
    if (pularBloco) continue
    if (/^WEBVTT/.test(linha) || /^(NOTE|STYLE|REGION)\b/.test(linha)) { pularBloco = true; continue }
    if (/^\d+$/.test(linha)) continue
    if (/-->/.test(linha)) continue
    let texto = linha
    const voz = /^<v(?:\.[^ >]*)?\s+([^>]+)>(.*)$/.exec(texto)
    if (voz) texto = `${voz[1].trim()}: ${voz[2]}`
    texto = texto.replace(/<[^>]+>/g, '').trim()
    if (!texto || texto === ultimo) continue
    saida.push(texto)
    ultimo = texto
  }
  return saida.join('\n')
}

export async function arquivoParaTexto (nome, buffer) {
  const ext = extensao(nome)
  if (ext === 'docx') {
    const { value } = await mammoth.extractRawText({ buffer })
    return value.trim()
  }
  const conteudo = buffer.toString('utf8')
  if (ext === 'vtt' || ext === 'srt') return legendaParaTexto(conteudo)
  return conteudo.replace(/^﻿/, '').trim()
}

// Junta os segmentos da diarização em falas: "Falante 1: ...".
export function segmentosParaTexto (segmentos, prefixoParte = '') {
  const falas = []
  for (const s of segmentos || []) {
    const texto = String(s?.text || '').trim()
    if (!texto) continue
    const falante = s.speaker != null ? `${prefixoParte}Falante ${s.speaker}` : null
    const ultima = falas[falas.length - 1]
    if (ultima && ultima.falante === falante) ultima.texto += ' ' + texto
    else falas.push({ falante, texto })
  }
  return falas.map(f => (f.falante ? `${f.falante}: ${f.texto}` : f.texto)).join('\n')
}

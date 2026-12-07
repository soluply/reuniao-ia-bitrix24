// Áudio: corta em partes de 25 minutos (mono, 48 kbps, ~9 MB cada, abaixo do limite
// de 25 MB por arquivo da transcrição) e transcreve uma a uma com diarização.
import { spawn } from 'node:child_process'
import { mkdir, readdir, readFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { segmentosParaTexto } from './texto.js'

export const MODELO_TRANSCRICAO = 'bitrix/bitrixgpt-6.0-diarization'
const SEGUNDOS_POR_PARTE = 25 * 60

function rodar (cmd, args, timeoutMs) {
  return new Promise((resolve, reject) => {
    const p = spawn(cmd, args, { stdio: ['ignore', 'ignore', 'pipe'] })
    let erro = ''
    p.stderr.on('data', d => { erro = (erro + d).slice(-2000) })
    const t = setTimeout(() => p.kill('SIGKILL'), timeoutMs)
    p.on('error', e => { clearTimeout(t); reject(e) })
    p.on('close', codigo => {
      clearTimeout(t)
      codigo === 0 ? resolve() : reject(new Error(`ffmpeg saiu com ${codigo}: ${erro.split('\n').slice(-3).join(' ')}`))
    })
  })
}

export async function cortarAudio (arquivo, pasta) {
  await mkdir(pasta, { recursive: true })
  await rodar('ffmpeg', [
    '-hide_banner', '-loglevel', 'error', '-y',
    '-i', arquivo,
    '-vn', '-ac', '1', '-ar', '16000', '-b:a', '48k',
    '-f', 'segment', '-segment_time', String(SEGUNDOS_POR_PARTE), '-reset_timestamps', '1',
    join(pasta, 'parte%03d.mp3')
  ], 30 * 60 * 1000)
  const partes = (await readdir(pasta)).filter(n => /^parte\d{3}\.mp3$/.test(n)).sort()
  if (!partes.length) throw new Error('O áudio não tem som que dê para transcrever.')
  return partes.map(n => join(pasta, n))
}

export async function transcreverAudio ({ chamar, arquivo, pastaTemp, idJob, aoProgredir = () => {} }) {
  const partes = await cortarAudio(arquivo, pastaTemp)
  const textos = []
  for (let i = 0; i < partes.length; i++) {
    aoProgredir(i, partes.length)
    const form = new FormData()
    form.append('file', new Blob([await readFile(partes[i])], { type: 'audio/mpeg' }), `parte${i + 1}.mp3`)
    form.append('model', MODELO_TRANSCRICAO)
    form.append('response_format', 'verbose_json')
    const resp = await chamar('POST', '/audio/transcriptions', {
      form,
      headers: { 'Idempotency-Key': `reuniao-${idJob}:p${i + 1}` },
      timeoutMs: 16 * 60 * 1000
    })
    // Os números de falante mudam entre partes: identificamos a parte no rótulo.
    const prefixo = partes.length > 1 ? `[parte ${i + 1}] ` : ''
    const texto = Array.isArray(resp.segments) && resp.segments.length
      ? segmentosParaTexto(resp.segments, prefixo)
      : String(resp.text || '').trim()
    if (texto) textos.push(texto)
  }
  await rm(pastaTemp, { recursive: true, force: true })
  const final = textos.join('\n')
  if (!final.trim()) throw new Error('A transcrição voltou vazia. Confira se o áudio tem fala.')
  return final
}

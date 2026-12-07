// Fronteira HTTP: sem a sessão injetada pelo Gateway, nenhuma rota /api responde dados.
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'

process.env.PASTA_TEMP = '/tmp/reuniao-ia-teste'
const { servidor } = await import('../server/index.js')
let base

before(async () => {
  await new Promise(r => servidor.listen(0, r))
  base = `http://127.0.0.1:${servidor.address().port}`
})
after(() => servidor.close())

test('rota da API sem sessão do Gateway responde 401', async () => {
  for (const [metodo, caminho] of [['GET', '/api/contexto'], ['GET', '/api/negocios?q=a'], ['POST', '/api/uploads'], ['POST', '/api/analises']]) {
    const r = await fetch(base + caminho, { method: metodo, headers: { 'Content-Type': 'application/json' }, body: metodo === 'POST' ? '{}' : undefined })
    assert.equal(r.status, 401, `${metodo} ${caminho}`)
  }
})

test('sessão forjada fora do formato também é recusada', async () => {
  const r = await fetch(base + '/api/contexto', { headers: { 'X-Vibe-Authorization': 'Bearer inventado' } })
  assert.equal(r.status, 401)
})

test('envio de outro usuário não é aceito', async () => {
  const sessao = { 'X-Vibe-Authorization': 'Bearer vibe_session_abcdefghijklmnop1234', 'Content-Type': 'application/json' }
  const criar = await fetch(base + '/api/uploads', {
    method: 'POST', headers: { ...sessao, 'X-Vibe-User-Id': '7' }, body: JSON.stringify({ nome: 'a.txt', tamanho: 10 })
  })
  assert.equal(criar.status, 201)
  const { id } = await criar.json()
  const outro = await fetch(`${base}/api/uploads/${id}?parte=0`, {
    method: 'PUT', headers: { ...sessao, 'X-Vibe-User-Id': '8', 'Content-Type': 'application/octet-stream' }, body: Buffer.alloc(10)
  })
  assert.equal(outro.status, 404)
  const dono = await fetch(`${base}/api/uploads/${id}?parte=0`, {
    method: 'PUT', headers: { ...sessao, 'X-Vibe-User-Id': '7', 'Content-Type': 'application/octet-stream' }, body: Buffer.alloc(10)
  })
  assert.equal(dono.status, 200)
})

test('parte truncada é recusada (Gateway corta corpo sem avisar)', async () => {
  const sessao = { 'X-Vibe-Authorization': 'Bearer vibe_session_abcdefghijklmnop1234', 'X-Vibe-User-Id': '7' }
  const criar = await fetch(base + '/api/uploads', {
    method: 'POST', headers: { ...sessao, 'Content-Type': 'application/json' }, body: JSON.stringify({ nome: 'a.mp3', tamanho: 2_000_000 })
  })
  const { id } = await criar.json()
  const r = await fetch(`${base}/api/uploads/${id}?parte=0`, { method: 'PUT', headers: sessao, body: Buffer.alloc(1000) })
  assert.equal(r.status, 422)
})

test('formato não aceito é recusado no início do envio', async () => {
  const r = await fetch(base + '/api/uploads', {
    method: 'POST',
    headers: { 'X-Vibe-Authorization': 'Bearer vibe_session_abcdefghijklmnop1234', 'Content-Type': 'application/json' },
    body: JSON.stringify({ nome: 'foto.png', tamanho: 10 })
  })
  assert.equal(r.status, 400)
})

test('caminho com .. não sai da pasta da tela', async () => {
  const r = await fetch(base + '/..%2f..%2fpackage.json')
  assert.notEqual(r.status, 200)
})

#!/bin/sh
# Compila a tela, empacota e publica no servidor do Vibecode. Lê as chaves do .env local sem imprimir.
set -eu
cd "$(dirname "$0")/.."
API=https://vibecode.bitrix24.com/v1
K=$(grep '^VIBE_API_KEY=' .env | cut -d= -f2-)
A=$(grep '^VIBE_APP_KEY=' .env | cut -d= -f2-)
SERVIDOR=$(grep '^VIBE_SERVER_ID=' .env | cut -d= -f2-)
[ -n "$K" ] && [ -n "$A" ] && [ -n "$SERVIDOR" ] || { echo 'Faltam VIBE_API_KEY, VIBE_APP_KEY e VIBE_SERVER_ID no .env (veja .env.example)' >&2; exit 1; }

npm test >/dev/null
npx vite build >/dev/null
T=$(mktemp -d)
trap 'rm -rf "$T"' EXIT
COPYFILE_DISABLE=1 tar -czf "$T/app.tar.gz" package.json package-lock.json server dist
CORPO="$T/corpo.json"
python3 -I - "$T/app.tar.gz" "$CORPO" "$A" <<'PY'
import base64, json, sys
arquivo, saida, chave = sys.argv[1:4]
json.dump({
  "source": {"content": base64.b64encode(open(arquivo, "rb").read()).decode()},
  "runtime": "node24",
  "install": "cd /opt/app && npm ci --omit=dev --no-audit --no-fund",
  "preStart": "command -v ffmpeg >/dev/null || (apt-get update -qq && DEBIAN_FRONTEND=noninteractive apt-get install -y -qq ffmpeg)",
  "start": "cd /opt/app && node server/index.js",
  "port": 3000,
  "healthPath": "/healthz",
  "displayName": "Reunião IA",
  "description": "Transcreve e analisa reuniões de vendas e preenche o negócio com resumo, campos, tarefas e próximos passos.",
  "env": {"NODE_ENV": "production", "VIBE_APP_KEY": chave, "PASTA_TEMP": "/tmp/reuniao-ia"}
}, open(saida, "w"))
PY
curl -sS --max-time 900 -X POST "$API/infra/servers/$SERVIDOR/deploy" \
  -H "X-Api-Key: $K" -H 'Content-Type: application/json' --data-binary @"$CORPO" \
  | python3 -I -c '
import json, sys
d = json.load(sys.stdin)
x = d.get("data") or {}
print("ok" if d.get("success") else "FALHOU", json.dumps(d.get("error"), ensure_ascii=False) if d.get("error") else "")
for s in x.get("steps", []):
    print(" -", s.get("step"), s.get("status"), str(s.get("stdout") or s.get("error") or "")[:160].replace("\n", " "))
for w in (d.get("warnings") or x.get("warnings") or []):
    print(" aviso:", str(w)[:300])
'

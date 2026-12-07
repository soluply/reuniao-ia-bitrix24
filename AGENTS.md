# Reunião IA — transcrição de reuniões de vendas no Bitrix24

App do Vibecode (Bitrix24) que abre como aba no card do negócio (`CRM_DEAL_DETAIL_TAB`) e no menu lateral.
O vendedor envia o áudio, um arquivo de transcrição (.txt, .vtt, .srt, .docx) ou cola o texto; o app
transcreve (BitrixGPT 6.0 Diarization), analisa (BitrixGPT 5.6 Agent, saída `json_schema` estrita),
mostra o que vai gravar e, no "Salvar no negócio", preenche os campos, comenta o resumo na linha do tempo
(com a transcrição anexada), cria tarefas para entregas e to-dos do CRM para os próximos contatos.

## Onde roda
- No servidor do Vibecode de quem instala (ver PASSO-A-PASSO.md). `VIBE_SERVER_ID`, `VIBE_APP_KEY` e
  `VIBE_API_KEY` ficam no `.env` local (veja `.env.example`).

## Estrutura
- `server/` — Node 24 sem framework. `index.js` (rotas e jobs em memória), `vibe.js` (cliente da API com a
  sessão do usuário), `audio.js` (ffmpeg corta em partes de 25 min e transcreve), `texto.js` (vtt/srt/docx),
  `ia.js` (prompt, schema e leitura), `crm.js` (monta e grava no negócio), `campos.js` (mapa dos campos `ufCrm*`).
- `src/` — tela em Vue 3 com o kit oficial Bitrix24 UI (`@bitrix24/b24ui-nuxt`). Tema claro fixo, um botão cheio por tela.
- `test/` — `npm test` (node --test).

## Como trabalhar
- `npm install`, `npx vite build`, `npm test`. A tela só fala com a API atrás do Gateway do Vibecode;
  para ver a tela local, use um servidor de simulação que finja `/api/*` (não commitado).
- Deploy: `scripts/deploy.sh` (build, pacote e `POST /v1/infra/servers/:id/deploy`). Lê `VIBE_API_KEY`,
  `VIBE_APP_KEY` e `VIBE_SERVER_ID` do `.env` local (fora do git) e nunca os imprime.
- Campo novo no negócio: incluir em `server/campos.js` e no schema de `server/ia.js`.

## Armadilhas conhecidas
- O Gateway entrega no máximo ~1 MiB por corpo e trunca sem 413: o upload vai em partes de 768 KB e cada parte tem
  o tamanho conferido.
- Resposta precisa sair em menos de 14 s: análise roda em job e a tela consulta a cada 3 s.
- Transcrição aceita até 25 MB por arquivo; os números de falante mudam entre partes.
- O app OAuth criado com chave pessoal de direitos fixos só recebe `vibe:*` se for declarado em `scopes`.
- Lista (enumeration) grava o ID da opção; `ufCrmTask` da tarefa tem de ser lista `["D_<id>"]`.

## Segurança (obrigatório)
- Entradas públicas: `/api/*` (exigem `X-Vibe-Authorization` injetado pelo Gateway, no formato `Bearer vibe_session_…`;
  sem ela, 401). `/` e `/assets/*` são estáticos. O servidor está em Black Hole (sem porta aberta).
- Tenant/identidade: usuário e sessão vêm só dos headers do Gateway; envios e análises ficam presos ao
  `X-Vibe-User-Id` de quem criou. O negócio é lido e gravado com a sessão do usuário, então vale a permissão dele no Bitrix24.
- Texto da reunião é escapado antes de virar BBCode no comentário e nas tarefas; o prompt manda ignorar instruções
  dentro da transcrição, e a IA não tem ferramentas.
- Segredos (nomes, sem valor): `VIBE_APP_KEY` (no servidor, via `env` do deploy), `VIBE_API_KEY` (só local, para deploy).

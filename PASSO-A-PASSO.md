# Passo a passo manual

Para quem quer instalar sem assistente de IA. Os comandos usam `curl` e leem as chaves do `.env`, sem imprimi-las.
Base da API: `https://vibecode.bitrix24.com/v1`. Documentação oficial: https://vibecode.bitrix24.com/llms.txt

## 0. Preparar

```bash
cp .env.example .env        # cole a sua VIBE_API_KEY
chmod 600 .env
npm install
npm test
K=$(grep '^VIBE_API_KEY=' .env | cut -d= -f2-)
```

## 1. Criar o servidor

```bash
curl -s -X POST -H "X-Api-Key: $K" -H 'Content-Type: application/json' \
  https://vibecode.bitrix24.com/v1/infra/servers \
  -d '{"provider":"bitrix-cloud","name":"reuniao-ia","displayName":"Reunião IA","plan":"bc-small","region":"bc-eu-central","placement":"dedicated"}'
```

Anote o `id` como `VIBE_SERVER_ID` no `.env` e a URL do servidor (`https://app-….vibecode.bitrix24.com`) para o próximo passo.

## 2. Criar o app OAuth

Os escopos `vibe:ai` e `vibe:storage` são obrigatórios: sem eles o app não acessa o BitrixGPT.

```bash
curl -s -X POST -H "X-Api-Key: $K" -H 'Content-Type: application/json' https://vibecode.bitrix24.com/v1/apps \
  -d '{"title":"Reunião IA","description":"Transcreve e analisa reuniões de vendas e preenche o negócio.","scopes":["crm","task","tasks","user","user_basic","placement","disk","vibe:ai","vibe:storage"],"appUrl":"<URL DO SERVIDOR>","mode":"READWRITE"}'
```

A resposta traz `rawKey` (`vibe_app_…`) uma única vez: salve como `VIBE_APP_KEY` no `.env`. Anote também o `id` do app.
Para a aba ajustar a altura sozinha:

```bash
curl -s -X PATCH -H "X-Api-Key: $K" -H 'Content-Type: application/json' \
  https://vibecode.bitrix24.com/v1/apps/<ID DO APP> -d '{"placementResizeEnabled":true}'
```

## 3. Publicar o código

```bash
sh scripts/deploy.sh
```

O script roda os testes, compila a tela, empacota e envia ao servidor. O `ffmpeg` (usado para cortar áudios longos) é
instalado no servidor na primeira subida.

## 4. Autorizar e colocar a aba no negócio

1. Abra `https://vibecode.bitrix24.com/v1/oauth/authorize?app_key=<VIBE_APP_KEY>&state=<um texto aleatório de 24+ caracteres>`
   no navegador, logado no Bitrix24, e autorize. Não compartilhe esse link: ele leva a chave do app.
2. Publique no portal com a aba no negócio e o item no menu lateral:

```bash
curl -s -X POST -H "X-Api-Key: $K" -H 'Content-Type: application/json' \
  https://vibecode.bitrix24.com/v1/apps/<ID DO APP>/publish \
  -d '{"catalogTitle":"Reunião IA","catalogDescription":"Transcreve e analisa reuniões de vendas e preenche o negócio.","placements":["CRM_DEAL_DETAIL_TAB","LEFT_MENU"],"sourceServerId":"<VIBE_SERVER_ID>"}'
```

## 5. Testar

Abra um negócio, clique na aba **Reunião IA**, envie a transcrição de uma reunião sua (ou o áudio) e clique em analisar. Confira o que
vai ser gravado e salve.

## 6. Depois

- Apague no Vibecode as chaves que não for usar mais.
- O servidor cobra da carteira enquanto estiver ligado. Se foi só um teste, desligue ou apague o servidor.

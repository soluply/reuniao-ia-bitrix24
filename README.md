# Reunião IA para Bitrix24 (Vibecode)

App de exemplo que preenche o CRM pelo vendedor. Ele abre como uma aba dentro do negócio no Bitrix24. O vendedor envia
o áudio da reunião, um arquivo de transcrição (.txt, .vtt, .srt, .docx) ou cola o texto. A IA do próprio Bitrix24
(BitrixGPT) lê a conversa e grava no negócio:

- **campos da reunião:** resumo, dor principal, sistema atual, decisor, objeções, próximo passo, nº de usuários,
  produto de interesse, temperatura e etapa sugerida;
- **comentário na linha do tempo** com o resumo e a transcrição anexada;
- **tarefas** para as entregas combinadas (proposta, orçamento, demonstração…);
- **atividades** de próximo contato (ligação, reunião, follow-up, e-mail, WhatsApp).

Antes de gravar, o vendedor vê tudo o que vai ser preenchido e confirma. A análise roda com o BitrixGPT da conta, sem
chave de IA externa.

Feito ao vivo no vídeo da [Soluply](https://soluply.co) no YouTube. É um ponto de partida para você adaptar ao seu
processo comercial, não um produto pronto.

## O que você precisa

- Bitrix24 com plano **Vibe** e acesso ao **Vibecode** (menu lateral, junto de Marketing).
- Saldo na carteira do Vibecode para o servidor (o menor plano, `bc-small`, basta).
- Uma chave pessoal do Vibecode (`vibe_api_…`): Vibecode → Platform → **Create Application** → copie a chave.
- Um assistente de IA com acesso a terminal, como Claude Code ou Codex. Se preferir fazer à mão, os comandos estão em
  [PASSO-A-PASSO.md](PASSO-A-PASSO.md).

## Jeito mais rápido: com um assistente de IA

1. Baixe ou clone este repositório.
2. Crie os campos no negócio (tabela abaixo) ou peça para o assistente criar.
3. Abra o assistente na pasta do projeto e use o prompt de [PROMPT.md](PROMPT.md), seção "Instalar este modelo".
4. Abra um negócio no Bitrix24, clique na aba **Reunião IA** e teste com uma transcrição de uma reunião sua (o arquivo que
   o Google Meet, o Teams ou o seu gravador de reunião gera).

## Campos do negócio

O app grava nestes campos personalizados do **Negócio**. O código é o que a API do Vibecode usa: `UF_CRM_RESUMO_REUNIAO`
vira `ufCrmResumoReuniao`. Se você criar os campos pela tela do Bitrix24, eles ganham um código automático
(`UF_CRM_1727…`). Nesse caso, troque os códigos em [`server/campos.js`](server/campos.js) pelos do seu portal.
**Campo que não existe é pulado**, então dá para começar com poucos.

| Campo | Tipo | Código no `campos.js` |
|---|---|---|
| Resumo da reunião | Texto | `ufCrmResumoReuniao` |
| Dor principal | Texto | `ufCrmDorPrincipal` |
| Sistema atual | Texto | `ufCrmSistemaAtual` |
| Decisor / papel do contato | Texto | `ufCrmDecisorPapel` |
| Objeções | Texto | `ufCrmObjecoes` |
| Próximo passo | Texto | `ufCrmProximoPasso` |
| Nº de usuários | Número | `ufCrmNumUsuarios` |
| Data do próximo passo | Data | `ufCrmDataProximoPasso` |
| Produto de interesse | Lista (os seus produtos) | `ufCrmProdutoInteresse` |
| Temperatura | Lista: Quente, Morno, Frio | `ufCrmTemperatura` |
| Etapa sugerida do funil | Lista (as suas etapas) | `ufCrmEtapaSugerida` |
| Reunião realizada | Lista: Sim, Não | `ufCrmReuniaoRealizada` |

As opções das listas são lidas do seu portal na hora da análise: a IA só escolhe entre as opções que existem.

## Como testar

Use uma transcrição de uma reunião comercial sua: o arquivo que o Google Meet (Gemini), o Teams, o Zoom ou outro
gravador gera (.txt, .vtt, .srt ou .docx), ou o próprio áudio. Se for testar com dados de cliente, faça num negócio de
teste e confira o que a IA preencheu antes de usar.

## Boas práticas (as dicas do vídeo)

- **Versione o código.** O que fica só no servidor do Vibecode e no seu computador se perde. Mantenha o projeto num
  repositório Git (GitHub, por exemplo), como este.
- **Histórico das análises:** este exemplo não tem banco de dados. A transcrição e o resumo ficam no próprio negócio
  (comentário com o arquivo anexado). Se quiser um histórico consultável, salve numa lista ou num processo inteligente
  (SPA) do Bitrix24, ou num banco como o Supabase.
- **Segredos fora do código.** As chaves ficam só no `.env` local (que não vai para o Git) e nas variáveis do servidor.
  Depois de terminar, apague as chaves que não vai mais usar no Vibecode.
- **Revise antes de usar com cliente.** O app pede confirmação antes de gravar; mantenha isso.

## Para desenvolvedores

- `npm install`, `npm test` (node --test), `npx vite build`.
- Estrutura, segurança e armadilhas da plataforma: [AGENTS.md](AGENTS.md).
- Publicar uma nova versão: `scripts/deploy.sh` (lê `VIBE_API_KEY`, `VIBE_APP_KEY` e `VIBE_SERVER_ID` do `.env`;
  veja [.env.example](.env.example)).

## Licença

MIT. Use, adapte e distribua. Sem garantia: confira os dados antes de confiar neles.

---

Precisa de ajuda para colocar isso (ou algo sob medida) no seu Bitrix24? Fale com a [Soluply](https://soluply.co).

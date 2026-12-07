# Prompts

## 1. Os prompts do vídeo (criar o app do zero)

Foram estes os pedidos usados no vídeo, na ordem. O assistente era o Claude Code (Opus, esforço médio).

**Prompt 1: desenhar o processo**

> Vou criar um app dentro do Vibecode do Bitrix24 sobre transcrição de reuniões de vendas para que ele salve as
> informações dentro do negócio. Vou te passar mais informações depois. Faça um fluxograma deste processo.

**Prompt 2: a chave**

Cole o texto que o Vibecode mostra ao criar a aplicação (Platform → Create Application), com o código de acesso, e
acrescente:

> Segue a chave e vou te passar as instruções. Não use nada de clientes da nossa base como contexto.

**Prompt 3: as instruções (no vídeo, ditado por voz)**

> Além do que a gente já falou, quero te passar mais informações dessa aplicação. Ela vai ser uma aplicação dentro do
> nosso Bitrix24. A ideia é que seja um placement, com iframe dentro do Bitrix24, tanto pelo menu lateral quanto por
> dentro do card de negócio. Abrir pelo card de negócio serve para a gente não precisar informar o ID do negócio: você já
> economiza esse trabalho de associação.
>
> Quero uma tela bonita, simples e objetiva, para um leigo poder usar, com poucas informações e poucos botões. Use o kit
> de UX do Bitrix24. Não é para seguir cores da sua cabeça, é para seguir o kit de UX do Bitrix24.
>
> Para a parte de IA, use o BitrixGPT que temos dentro do Vibecode, direto da conta da pessoa. A ideia é que ela abra o
> card de negócio, abra a aba do aplicativo e envie o áudio, o arquivo de transcrição ou o texto corrido para você
> fazer a análise.
>
> Mapeie os campos que temos no Bitrix24, porque já criamos alguns campos relacionados às reuniões. Preencha esses campos
> e coloque o resumo da reunião no comentário. Além disso, se houver gatilhos de próximas etapas, reuniões e afins, não
> só salve as informações no card como também crie tarefas para o que precisa ser executado (propostas e afins) e as
> atividades de próximo passo, para o vendedor não esquecer de fazer uma ligação, uma reunião, um follow-up e assim por
> diante.

Depois disso, o assistente apresentou o plano. No vídeo a resposta foi só: "Sim, bc-small" (o tamanho do servidor).

## 2. Instalar este modelo no seu portal

Abra o assistente na pasta deste repositório e envie:

> Este repositório é um app do Vibecode do Bitrix24 (leia README.md, AGENTS.md e PASSO-A-PASSO.md). Quero instalar no
> meu portal. Minha chave pessoal do Vibecode está no arquivo .env como VIBE_API_KEY; não imprima a chave em nenhum
> momento.
>
> 1. Leia os campos do negócio do meu portal (GET /v1/deals/fields) e me mostre quais campos da tabela do README já
>    existem. Para os que faltam, me pergunte se crio ou se mapeio para um campo que já tenho, e ajuste server/campos.js.
> 2. Crie o servidor bc-small, o app OAuth com os escopos do PASSO-A-PASSO e salve VIBE_APP_KEY e VIBE_SERVER_ID no .env.
> 3. Me dê o link de autorização, espere eu autorizar, publique o app com a aba no negócio e no menu lateral e faça o
>    deploy com scripts/deploy.sh.
> 4. No fim, me diga como testar com uma transcrição de reunião minha.

## 3. Adaptar ao seu processo

> Quero que o app também preencha o campo "<nome do campo>" do negócio com <o que a IA deve extrair>. Inclua em
> server/campos.js e no schema de server/ia.js, rode os testes e publique com scripts/deploy.sh.

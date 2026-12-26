# Acervo do ChoroBook

Transcrições de choro sincronizadas com vídeos do YouTube, feitas no editor deste site e lidas no YouTube com a extensão ChoroBook Play.

[Ver o acervo](https://chorobook.github.io/chorobook-acervo/)

## Enviar ou corrigir

No editor, **Enviar ao acervo** baixa o arquivo e abre o formulário já preenchido. Também dá para usar os formulários direto: [enviar transcrição](https://github.com/chorobook/chorobook-acervo/issues/new?template=transcricao.yml) ou [pedir correção ou remoção](https://github.com/chorobook/chorobook-acervo/issues/new?template=correcao.yml). Problemas e sugestões sobre a extensão, o editor ou o site vão pelo formulário [sugerir ou relatar um problema](https://github.com/chorobook/chorobook-acervo/issues/new?template=problema.yml), que a extensão abre já com a versão preenchida. Quem usa git pode abrir um pull request direto. Sem conta no GitHub, o arquivo pode ir por e-mail para chorobook.contact@gmail.com.

## Licença

As transcrições (`charts/`) estão sob a licença [Creative Commons Atribuição-CompartilhaIgual 4.0](https://creativecommons.org/licenses/by-sa/4.0/deed.pt-br) (CC BY-SA 4.0): dá para usar, copiar e adaptar, inclusive para fins comerciais, dando o crédito de quem transcreveu e compartilhando as adaptações na mesma licença. Quem envia também autoriza o ChoroBook a usar a transcrição nos seus aplicativos e materiais, inclusive pagos, sempre com o crédito. A licença cobre o trabalho de transcrever, não a composição nem a gravação. Detalhes em [Licença e termos](https://chorobook.github.io/chorobook-acervo/termos.html).

## Para quem mantém

Ninguém publica sozinho: o envio vira uma issue, e só quem tem permissão de escrita põe o arquivo na `main`.

1. Escolha um envio e rode a automação **Envio** com o número da issue: no GitHub, Actions → Envio → *Run workflow*, ou `gh workflow run envio.yml -f issue=<nº>`. Ela só roda quando você manda, para você escolher quantos envios avaliar. A automação (`scripts/envio.mjs`) baixa o arquivo anexado, confere como o `npm run validate` confere e, se estiver certo, põe em `charts/` num branch `envio/<nº da issue>` e abre um PR para a `main`. Ela comenta na issue o resultado, o que mudou em relação à versão publicada e o link **avaliar no editor**. Quando os tempos e as cifras são os mesmos da versão publicada, o PR vem marcado **(só dados)**, com a lista dos dados que mudaram (nome, compositores, quem toca, arranjo, fonte da transcrição, tom, créditos): basta conferir a lista, sem ouvir a música de novo. Envio sem arquivo, inválido ou de quem já tem 3 abertos é fechado com a explicação; quem envia pela primeira vez ganha o rótulo `primeiro envio`.
   O crédito é fixo por conta (`transcritores.json`, conferido em `scripts/people.mjs`): no primeiro envio, o PR já traz a conta com o nome digitado em "Quem transcreveu" (ou em "Quem corrigiu", numa correção); nos seguintes, a automação troca o nome digitado pelo registrado e diz no comentário o que trocou. Se o nome digitado já é o crédito de outra conta, nada é registrado e o comentário avisa: confira com quem enviou. Para trocar o nome de alguém, edite `transcritores.json` (e, se quiser, os créditos já publicados). Envio por e-mail não passa pela automação: preencha o crédito à mão.
2. Abra o link: o editor traz o envio já completo (`editor.html?v=<vídeo>&envio=<nº>`), num rascunho separado dos seus. Ouça e confira cada etapa (a barra de etapas, acima delas, leva de uma a outra).
3. Para publicar, faça o merge do PR: a página é publicada sozinha. Para recusar, feche o PR e a issue com um comentário. Para corrigir antes, reabra a etapa no editor, ajuste, clique em **Baixar o arquivo** e ponha o arquivo no branch do envio. Se quem enviou trocar o arquivo editando a issue, rode a automação de novo: o branch e o PR são atualizados.

Há uma transcrição por vídeo: uma correção substitui o arquivo. Quem transcreveu continua no crédito, e quem corrige entra em `revisers`. O "Corrigir esta transcrição" da extensão abre `editor.html?v=<vídeo>&corrigir=1`, que traz a versão publicada para o rascunho, com as etapas já concluídas: os dados da música ficam editáveis, e só reabre uma etapa quem for mexer em tempo ou cifra. Uma correção já em andamento continua, e um rascunho com outro trabalho só é trocado depois de perguntar. Quem usa git também pode pôr o arquivo em `charts/` e fazer o commit na `main`, direto ou por pull request.

A automação precisa que o repositório deixe o GitHub Actions criar pull requests (Settings → Actions → General → *Allow GitHub Actions to create and approve pull requests*). Os PRs abertos por ela não rodam a validação do `acervo.yml` (o GitHub não dispara workflows por ações do próprio token), mas o arquivo já foi conferido, e o merge na `main` roda tudo de novo antes de publicar.

### Novidades

As músicas novas e corrigidas aparecem sozinhas na página. Para dar outro aviso, acrescente uma linha em `site/novidades.json`:

```json
{ "date": "2026-12-20", "text": "O acervo está no ar, aberto a envios." }
```

### Destaques

Os destaques do alto da página são escolhidos à mão em `site/destaques.json`, na ordem em que aparecem; o primeiro sai maior. Cada um aponta para vídeos do acervo e pode ser uma música (`song`), um álbum (`album`), um show (`show`) ou uma série de shows (`series`):

```json
{ "kind": "series", "title": "Brasil Toca Choro", "text": "Uma linha sobre o destaque.", "videos": ["h7j5bvbhBKs"] }
```

`title` e `text` são opcionais numa música (vêm o nome e os compositores da transcrição). Um destaque cujos vídeos não estão no acervo não aparece.

## O que é publicado

- A página, em `site/`: HTML, CSS e JavaScript sem etapa de compilação.
- `index.json`: a lista, com uma entrada por música: `videoId`, `song` (a posição dela no vídeo), `start` (onde ela começa, em segundos), `title`, `composers`, `artist` (quem toca, como se lê: "Ana (flauta) e Bruno"), `key`, `transcriber`, `revisers` (quem corrigiu, em ordem), `timeSignature`, `revision` e `updatedAt`.
- `compositores.json`: a lista de compositores, um nome por pessoa (com as outras grafias como apelidos), e as obras conhecidas com os seus compositores. O editor busca os nomes nela e sugere os compositores pelo título; o validador confere que não há nome repetido. Um título pode aparecer mais de uma vez quando são obras diferentes (homônimos, como as duas "Gargalhada", de Pixinguinha e de Bonfiglio de Oliveira): os compositores separam uma da outra, e, se nem eles separarem, cada uma ganha um `id`. Para acrescentar um compositor ou uma obra, abra um PR mudando este arquivo. No editor, quem não acha o compositor escreve o nome e o cadastra na Revisão (outras grafias e um link de referência); o cadastro vai nas Observações do envio, e a automação põe o nome neste arquivo no PR do envio, para a moderação conferir.
- `moderacao.json`: os envios esperando moderação (issues abertas com o rótulo `envio`): `videoId`, `issue`, `title`, `correction` e `openedAt`, sem quem enviou. A lista do acervo marca "correção em moderação" e mostra os vídeos novos já enviados; o editor avisa ao abrir um vídeo que já tem envio, para ninguém transcrever em dobro. É gerado na publicação (o build lê as issues com o token do workflow; sem token, sai vazio), e abrir ou fechar um envio republica o site.
- `transcritores.json`: o crédito fixo de quem transcreve, um usuário do GitHub com o nome que vai no crédito. A automação Envio acrescenta quem envia pela primeira vez; o validador confere que não há usuário nem nome repetido.
- `charts/<videoId>.chart.json`: cada transcrição, no formato 3 da extensão (um vídeo, com uma ou mais músicas; quem toca como lista, e as linhas de instrumentos, que a extensão e o editor ainda não mostram). A extensão lê só uma versão do formato: o acervo e a extensão mudam juntos.
- `charts/<videoId>.wave.json`: a onda do som de cada música (opcional), num arquivo à parte para o formato da cifra não mudar e o leitor não baixar a onda. Só o editor a carrega, ao corrigir ou avaliar um envio. Vem no arquivo do envio, em `waves`, e a automação **Envio** a separa (formato em `site/editor/waves.js`). Uma onda errada não impede o envio nem a publicação: fica de fora.

`revision` conta quantas vezes o arquivo mudou na `main`. Não reescreva o histórico da `main`: a contagem voltaria atrás e as extensões não veriam a mudança.

## Desenvolvimento

Precisa do Node 22 ou mais novo. Os scripts e os testes rápidos não têm dependências; só os testes de navegador pedem o `npm ci`.

```sh
npm run validate   # confere charts/, compositores.json e transcritores.json
npm run build      # gera dist/
python3 -m http.server -d dist   # vê a página em http://localhost:8000
npm test           # testes rápidos (node:test), em todo PR
```

### Testes de navegador

Os fluxos principais do editor ponta a ponta, no Chromium (pasta `e2e/`, com Playwright): calcular e ajustar o tempo, a leitura das Cifras, a revisão e o arquivo do envio. Não precisam da extensão nem do YouTube: `e2e/fake-embed.html` entra no endereço do player e responde como o player e a ponte, com uma escuta de verdade gravada (`e2e/fixtures/escuta.json`).

```sh
npm ci
npx playwright install chromium   # uma vez
npm run build && npm run e2e
```

Na CI eles rodam só no PR `develop` → `main` (workflow Navegador) e à mão pela aba Actions; os PRs do dia a dia ficam com os testes rápidos. Uma mudança de propósito na tela pode quebrá-los: os testes acham os elementos pelos `id` e `aria-label`, então renomear um deles pede o mesmo no teste.

### Branches

O código (página, editor, scripts) vai por pull request para a `develop`; a `develop` vai para a `main` quando estiver pronta para publicar. As transcrições continuam entrando direto na `main`, como descrito acima.

### Editor (prévia)

`site/editor.html` é o editor de transcrições. Ele mostra o vídeo embutido (youtube-nocookie) e conversa com a extensão pela ponte, que ouve o vídeo e calcula os tempos. O protocolo está em `docs/PONTE.md`, no repositório da extensão. Para testar em casa, gere a extensão aceitando a página local e carregue `dist/` dela no Chrome:

```sh
EDITOR_ORIGINS=http://localhost:8000 npm run build   # no repositório da extensão
```

Depois abra http://localhost:8000/editor.html.

`scripts/vendor/chart.mjs` é a validação da própria extensão. Quando o formato mudar, rode `npm run acervo:schema` no repositório dela.

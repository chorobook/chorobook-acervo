# Acervo do ChoroBook

Transcrições de choro sincronizadas com vídeos do YouTube, feitas com a extensão do ChoroBook.

[Ver o acervo](https://ricardo-kowalski.github.io/chorobook-acervo/)

## Enviar ou corrigir

No editor, **Enviar ao acervo** baixa o arquivo e abre o formulário já preenchido. Também dá para usar os formulários direto: [enviar transcrição](https://github.com/ricardo-kowalski/chorobook-acervo/issues/new?template=transcricao.yml) ou [pedir correção ou remoção](https://github.com/ricardo-kowalski/chorobook-acervo/issues/new?template=correcao.yml). Quem usa git pode abrir um pull request direto.

## Para quem mantém

1. Baixe o arquivo do envio, renomeie para `<ID do vídeo>.chart.json` e ponha em `charts/`. Há uma transcrição por vídeo: uma correção substitui o arquivo.
2. Confira com `npm run validate` e ouvindo na extensão (popup, **Importar documento de vídeo**).
3. Faça o commit na `main`, direto ou por pull request. A validação roda de novo, e o índice e a página são publicados sozinhos.

### Novidades

As músicas novas e corrigidas aparecem sozinhas na página. Para dar outro aviso, acrescente uma linha em `site/novidades.json`:

```json
{ "date": "2026-12-20", "text": "O acervo está no ar, aberto a envios." }
```

## O que é publicado

- A página, em `site/`: HTML, CSS e JavaScript sem etapa de compilação.
- `index.json`: a lista, com uma entrada por música: `videoId`, `song` (a posição dela no vídeo), `start` (onde ela começa, em segundos), `title`, `artist`, `key`, `transcriber`, `timeSignature`, `revision` e `updatedAt`.
- `charts/<videoId>.chart.json`: cada transcrição, no formato 2 da extensão (um vídeo, com uma ou mais músicas).

`revision` conta quantas vezes o arquivo mudou na `main`. Não reescreva o histórico da `main`: a contagem voltaria atrás e as extensões não veriam a mudança.

## Desenvolvimento

Precisa do Node 22 ou mais novo, sem dependências.

```sh
npm run validate   # confere charts/
npm run build      # gera dist/
python3 -m http.server -d dist   # vê a página em http://localhost:8000
npm test
```

### Branches

O código (página, editor, scripts) vai por pull request para a `develop`; a `develop` vai para a `main` quando estiver pronta para publicar. As transcrições continuam entrando direto na `main`, como descrito acima.

### Editor (prévia)

`site/editor.html` é o editor de transcrições, em construção. Ele mostra o vídeo embutido (youtube-nocookie) e conversa com a extensão pela ponte, que ouve o vídeo e calcula os tempos. O protocolo está em `docs/PONTE.md`, no repositório da extensão. Para testar em casa, gere a extensão aceitando a página local e carregue `dist/` dela no Chrome:

```sh
EDITOR_ORIGINS=http://localhost:8000 npm run build   # no repositório da extensão
```

Depois abra http://localhost:8000/editor.html.

`scripts/vendor/chart.mjs` é a validação da própria extensão. Quando o formato mudar, rode `npm run acervo:schema` no repositório dela.

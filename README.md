# Acervo do ChoroBook

Transcrições de choro sincronizadas com vídeos do YouTube, feitas com a extensão do ChoroBook.

## Incluir ou corrigir uma transcrição

1. Na extensão, conclua a Revisão com o nome da música e o de quem transcreveu, e clique em **Exportar**.
2. Renomeie o arquivo para `<ID do vídeo>.chart.json` e ponha em `charts/`. Há uma transcrição por vídeo: uma correção substitui o arquivo.
3. Abra um pull request. A validação roda sozinha, e um mantenedor revisa antes de aceitar.

Ao entrar na `main`, o índice é refeito e publicado sozinho.

## O que é publicado

- `index.json`: a lista, com `videoId`, `title`, `artist`, `key`, `transcriber`, `timeSignature`, `revision` e `updatedAt`.
- `charts/<videoId>.chart.json`: cada transcrição.

`revision` conta quantas vezes o arquivo mudou na `main`. Não reescreva o histórico da `main`: a contagem voltaria atrás e as extensões não veriam a mudança.

## Desenvolvimento

Precisa do Node 22 ou mais novo, sem dependências.

```sh
npm run validate   # confere charts/
npm run build      # gera dist/
npm test
```

`scripts/vendor/chart.mjs` é a validação da própria extensão. Quando o formato mudar, rode `npm run acervo:schema` no repositório dela.

# Acervo do ChoroBook

Transcrições de choro sincronizadas com vídeos do YouTube, lidas no YouTube com a extensão [ChoroBook Play](https://chromewebstore.google.com/detail/pdbcmcddikfdccmfhgpaondfffofcngj) e feitas no [editor do acervo](https://acervo.chorobook.com.br/editor.html).

[Ver o acervo](https://acervo.chorobook.com.br/)

## Enviar ou corrigir

No editor, **Enviar ao acervo** baixa o arquivo e abre o formulário já preenchido. Também dá para usar os formulários direto: [enviar transcrição](https://github.com/chorobook/chorobook-acervo/issues/new?template=transcricao.yml) ou [pedir correção](https://github.com/chorobook/chorobook-acervo/issues/new?template=correcao.yml). Pedidos de remoção vão por e-mail, para chorobook.contact@gmail.com, sem nada público. Problemas e sugestões sobre a extensão, o editor ou o site vão pelo formulário [sugerir ou relatar um problema](https://github.com/chorobook/chorobook-acervo/issues/new?template=problema.yml). Quem usa git pode abrir um pull request direto. Sem conta no GitHub, o arquivo pode ir por e-mail para chorobook.contact@gmail.com.

Ninguém publica sozinho: todo envio vira um pull request, e só quem modera faz o merge. A cada merge na `main`, o site se publica de novo.

## O que tem aqui

- `charts/<videoId>.chart.json`: cada transcrição, no formato da extensão (um vídeo, com uma ou mais músicas).
- `charts/<videoId>.wave.json`: a onda do som de cada música (opcional), que só o editor carrega.
- `compositores.json`: a lista de compositores, um nome por pessoa (com as outras grafias como apelidos), e as obras conhecidas com os seus compositores. Cada obra tem um `id` fixo (letras minúsculas, números e hífens, como `tres-estrelinhas`): o campo `work` de cada música, no arquivo da transcrição, liga a gravação à obra, e os compositores da música são os da obra. A lista vale para as pessoas em geral: quem compõe também toca e faz arranjo, e o editor busca nela os músicos e o arranjo. Em `ensembles` ficam os conjuntos e regionais (um nome por grupo, com as outras grafias): o campo `ensemble` da música é o nome de um deles, e `performers` lista só os músicos. Para acrescentar um compositor, um conjunto ou uma obra, abra um pull request mudando este arquivo.
- `transcritores.json`: uma ficha por pessoa que transcreve ou corrige, com um código fixo (`id`, o endereço da página dela no acervo), o nome do crédito, os nomes que ela já usou (`nomesAnteriores`) e, se ela quiser, uma descrição breve e as redes. As transcrições guardam o crédito como texto, e a página junta as que levam o nome atual ou um anterior: por isso nenhum nome, atual ou anterior, pode ser de duas fichas. Quem envia pelo GitHub tem o usuário na ficha (`github`), e o nome escolhido no primeiro envio passa a valer para os próximos. Trocar o nome é mudar `name` e pôr o velho em `nomesAnteriores`.

Há uma transcrição por vídeo: uma correção substitui o arquivo. Quem transcreveu continua no crédito, e quem corrige entra em `revisers`. Não reescreva o histórico da `main`: o número de revisões de cada transcrição é contado nele.

## Conferir antes de enviar

Precisa do Node 22 ou mais novo, sem outras dependências:

```sh
npm run validate   # confere charts/, compositores.json e transcritores.json
```

A mesma conferência roda em todo pull request. Os arquivos em `scripts/` são uma cópia do validador do site: mudanças nele vão por lá.

## Licença

As transcrições (`charts/`) estão sob a licença [Creative Commons Atribuição-CompartilhaIgual 4.0](https://creativecommons.org/licenses/by-sa/4.0/deed.pt-br) (CC BY-SA 4.0): dá para usar, copiar e adaptar, inclusive para fins comerciais, dando o crédito de quem transcreveu e compartilhando as adaptações na mesma licença. Quem envia também autoriza o ChoroBook a usar a transcrição nos seus aplicativos e materiais, inclusive pagos, sempre com o crédito. A licença cobre o trabalho de transcrever, não a composição nem a gravação. Detalhes em [Licença e termos](https://acervo.chorobook.com.br/termos.html).

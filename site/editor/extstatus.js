// A situação da extensão ChoroBook Play no editor: sem ela não dá para calcular os tempos nem ouvir
// de novo. Um componente só para os três momentos (procurando, conectada, sem resposta); sem resposta,
// diz o que pode ser (não instalada, ou um navegador que não aceita a extensão) e onde baixar.

/** A página da extensão na Chrome Web Store. */
export const STORE_URL = 'https://chromewebstore.google.com/detail/pdbcmcddikfdccmfhgpaondfffofcngj';

/**
 * Se o navegador aceita a extensão: 'ok' (Chrome no computador, ou outro baseado no Chromium),
 * 'mobile' (celular ou tablet), 'firefox' ou 'safari'.
 */
export function browserSupport(userAgent) {
  const ua = String(userAgent);
  if (/Android|iPhone|iPad|iPod|Mobile/i.test(ua)) return 'mobile';
  if (/Firefox\//.test(ua)) return 'firefox';
  if (/Safari\//.test(ua) && !/Chrome\/|Chromium\//.test(ua)) return 'safari';
  return 'ok';
}

/** Por que um navegador que não aceita a extensão não acha ela. */
const UNSUPPORTED = {
  mobile: 'A extensão só funciona no navegador do computador: no celular e no tablet, abra o editor num computador.',
  firefox: 'A extensão ainda não existe para o Firefox: abra o editor no Google Chrome.',
  safari: 'A extensão ainda não existe para o Safari: abra o editor no Google Chrome.',
};

/**
 * O que mostrar: { state: 'searching' | 'ok' | 'missing', title, text, note, store, reload }. `note`:
 * a compatibilidade, numa linha menor; `store`: o link da loja; `reload`: o botão de recarregar.
 */
export function extStatus({ connected, missing, lost = false, userAgent }) {
  if (lost && !connected) {
    return {
      state: 'missing',
      title: 'A conexão com a extensão caiu',
      text: 'Acontece quando a extensão é atualizada com o editor aberto. Recarregue a página: o rascunho fica guardado.',
      reload: true,
    };
  }
  if (connected) return { state: 'ok', title: 'Extensão conectada', text: 'O ChoroBook Play calcula os tempos e ouve de novo os trechos.' };
  if (!missing) return { state: 'searching', title: 'Procurando a extensão ChoroBook Play…', text: 'Ela calcula os tempos e ouve de novo os trechos.' };
  const support = browserSupport(userAgent);
  if (support !== 'ok') return { state: 'missing', title: 'Este navegador não aceita a extensão', text: UNSUPPORTED[support] };
  return {
    state: 'missing',
    title: 'A extensão ChoroBook Play não respondeu',
    text: 'Instale (ou atualize) a extensão pela Chrome Web Store e recarregue a página.',
    note: 'Funciona no Google Chrome do computador; Edge, Brave e Opera costumam aceitar extensões da Chrome Web Store. Não funciona no Firefox, no Safari nem no celular.',
    store: true,
    reload: true,
  };
}

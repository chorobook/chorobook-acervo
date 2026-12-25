// Página "Sugerir ou relatar um problema": a extensão abre esta página com a versão (dela e do
// Chrome) e o vídeo; a página os repassa ao formulário do GitHub e ao e-mail. Os valores vêm do
// endereço, então só passam se tiverem a cara certa.

export const FORM_URL = 'https://github.com/chorobook/chorobook-acervo/issues/new';
export const EMAIL = 'chorobook.contact@gmail.com';
const MAX_VERSION = 80;

/** O que a página aceita do endereço: { versao, video } (vazios se não servem). */
export function readParams(search) {
  const params = new URLSearchParams(search);
  const versao = (params.get('versao') ?? '').replace(/\s+/g, ' ').trim();
  const id = (params.get('video') ?? '').match(/^https:\/\/www\.youtube\.com\/watch\?v=([\w-]{11})$/)?.[1] ?? (params.get('video') ?? '').match(/^[\w-]{11}$/)?.[0];
  return {
    versao: versao.length <= MAX_VERSION && /^[\p{L}\p{N} .·()/_-]+$/u.test(versao) ? versao : '',
    video: id ? `https://www.youtube.com/watch?v=${id}` : '',
  };
}

/** O formulário do GitHub já com a versão e o vídeo. */
export function formUrl({ versao = '', video = '' } = {}) {
  const params = new URLSearchParams({ template: 'problema.yml' });
  if (video) params.set('video', video);
  if (versao) params.set('versao', versao);
  return `${FORM_URL}?${params}`;
}

/** O e-mail já com o assunto e o roteiro, para quem não tem conta no GitHub. */
export function mailUrl({ versao = '', video = '' } = {}) {
  const body = [
    'É um problema ou uma sugestão?',
    'Onde (na extensão, no editor, no site)?',
    'O que você fez, o que esperava e o que aconteceu:',
    '',
    `Vídeo: ${video}`,
    `Compasso ou minuto:`,
    `Versão: ${versao}`,
    '',
    '(Se puder, anexe uma captura de tela.)',
  ].join('\n');
  return `mailto:${EMAIL}?subject=${encodeURIComponent('ChoroBook: problema ou sugestão')}&body=${encodeURIComponent(body)}`;
}

if (typeof document !== 'undefined') {
  const params = readParams(location.search);
  document.querySelectorAll('[data-form]').forEach((link) => (link.href = formUrl(params)));
  document.querySelectorAll('[data-mail]').forEach((link) => (link.href = mailUrl(params)));
  const filled = document.getElementById('filled');
  if (filled && (params.versao || params.video)) {
    filled.hidden = false;
    document.getElementById('filled-list').replaceChildren(
      ...[params.versao && `Versão: ${params.versao}`, params.video && `Vídeo: ${params.video}`].filter(Boolean).map((text) => Object.assign(document.createElement('li'), { textContent: text })),
    );
  }
}

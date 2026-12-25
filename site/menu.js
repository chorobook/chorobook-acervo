// O menu do site, o mesmo em todas as páginas: a marca e Acervo, Transcreva, Guia e Relatar um
// problema. Cada página põe só o lugar dele, <header data-menu="acervo|transcreva|guia|privacidade">,
// e este módulo preenche. `data-compact`: a versão baixa do editor, onde o que sai da página abre
// numa aba nova para não perder o vídeo.

export const PROBLEM_URL = 'https://github.com/chorobook/chorobook-acervo/issues/new?template=problema.yml';

/** Os links do menu: { id, label, href, current }. */
export function menuLinks(current) {
  return [
    { id: 'acervo', label: 'Acervo', href: './' },
    { id: 'transcreva', label: 'Transcreva', href: 'editor.html' },
    { id: 'guia', label: 'Guia', href: 'guia.html' },
    { id: 'problema', label: 'Relatar um problema', href: PROBLEM_URL },
  ].map((link) => ({ ...link, current: link.id === current }));
}

function make(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

/** Preenche o <header data-menu>. */
export function renderMenu(header) {
  const current = header.dataset.menu;
  const compact = header.hasAttribute('data-compact');
  header.classList.add('menu');
  header.classList.toggle('menu--compact', compact);
  const inner = make('div', 'menu__inner');
  const brand = make('a', 'menu__brand');
  brand.href = './';
  const logo = make('img');
  Object.assign(logo, { src: 'icon.svg', alt: '', width: compact ? 26 : 36, height: compact ? 26 : 36 });
  const name = make('span', null, 'Acervo do ');
  name.append(make('em', null, 'ChoroBook'));
  brand.append(logo, name);
  const nav = make('nav', 'menu__links');
  nav.setAttribute('aria-label', 'Menu do site');
  for (const link of menuLinks(current)) {
    const a = make('a', `menu__link${link.id === 'problema' ? ' menu__link--quiet' : ''}`, link.label);
    a.href = link.href;
    if (link.current) a.setAttribute('aria-current', 'page');
    // No editor, sair da página perde o vídeo tocando: o resto abre numa aba nova.
    if ((compact && link.id !== 'transcreva') || link.id === 'problema') Object.assign(a, { target: '_blank', rel: 'noopener' });
    nav.append(a);
  }
  inner.append(brand, nav);
  header.replaceChildren(inner);
}

if (typeof document !== 'undefined') document.querySelectorAll('header[data-menu]').forEach(renderMenu);

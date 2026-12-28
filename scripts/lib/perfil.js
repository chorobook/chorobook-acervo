// Cópia feita pelo repositório do site (npm run validador): mude lá, não aqui.
// O que quem transcreve mostra na página dela no acervo (Perfil, no Painel): uma descrição breve e as
// redes (Instagram, YouTube e um site), tudo opcional e público. A pessoa escreve as redes do jeito
// que tiver (@usuario, o endereço inteiro, sem https); aqui elas viram uma forma só, guardada na conta
// e levada à página de quem transcreve. Usado pelo serviço do Painel (api/contas.mjs), que confere, e
// pelas páginas, que montam os links.

/** Quantos caracteres cabem na descrição breve. */
export const DESCRICAO_MAX = 160;

/** A descrição breve numa linha só, sem espaços de sobra; lança erro se passa do tamanho. */
export function normalDescricao(texto) {
  const linha = String(texto ?? '').replace(/\s+/g, ' ').trim();
  if (linha.length > DESCRICAO_MAX) throw new Error(`A descrição breve pode ter até ${DESCRICAO_MAX} caracteres (está com ${linha.length}).`);
  return linha;
}

export const REDES = [
  { id: 'instagram', label: 'Instagram' },
  { id: 'youtube', label: 'YouTube' },
  { id: 'site', label: 'Site' },
];

const tirarEndereco = (texto, hosts) => texto.replace(new RegExp(`^(https?://)?(www\\.|m\\.)?(${hosts})/`, 'i'), '');

/** O usuário do Instagram (sem @), de "@usuario", "usuario" ou do endereço do perfil. */
function instagram(texto) {
  const usuario = tirarEndereco(texto, 'instagram\\.com').replace(/^@/, '').replace(/[/?#].*$/, '');
  if (!/^[A-Za-z0-9._]{1,30}$/.test(usuario)) throw new Error('Confira o Instagram: o @ do perfil, como @seu.usuario.');
  return usuario;
}

/** O canal do YouTube, como vai no endereço: "@canal", "channel/UC…" ou "c/nome". */
function youtube(texto) {
  const caminho = tirarEndereco(texto, 'youtube\\.com').replace(/[?#].*$/, '').replace(/\/+$/, '').replace(/\/(videos|featured|shorts|streams|playlists|community|about)$/, '');
  const certo = /^@[\w.-]{3,30}$/.test(caminho) || /^channel\/UC[\w-]{22}$/.test(caminho) || /^(c|user)\/[\w.-]{1,100}$/.test(caminho);
  if (!certo) throw new Error('Confira o YouTube: o endereço do canal, como youtube.com/@seucanal.');
  return caminho;
}

/** O site, com https:// se não tiver; só http(s), com um domínio de verdade. */
function site(texto) {
  let endereco;
  try {
    endereco = new URL(/^https?:\/\//i.test(texto) ? texto : `https://${texto}`);
  } catch {
    endereco = null;
  }
  if (!endereco || !/^https?:$/.test(endereco.protocol) || !endereco.hostname.includes('.') || endereco.username || endereco.href.length > 200) {
    throw new Error('Confira o site: o endereço, como https://seusite.com.br.');
  }
  return endereco.href;
}

const FORMAS = { instagram, youtube, site };

/** As redes na forma guardada ({ instagram, youtube, site }, '' no que ficou vazio); lança o erro do primeiro campo errado. */
export function normalRedes(redes = {}) {
  return Object.fromEntries(
    REDES.map(({ id }) => {
      const texto = String(redes[id] ?? '').trim();
      return [id, texto ? FORMAS[id](texto) : ''];
    }),
  );
}

/** Os links das redes preenchidas: [{ id, label, href }]. */
export function linksDasRedes(redes = {}) {
  const href = {
    instagram: (usuario) => `https://www.instagram.com/${usuario}/`,
    youtube: (caminho) => `https://www.youtube.com/${caminho}`,
    site: (endereco) => endereco,
  };
  return REDES.filter(({ id }) => redes[id]).map(({ id, label }) => ({ id, label, href: href[id](redes[id]) }));
}

/** Como mostrar a rede guardada no campo do Perfil (o Instagram com @). */
export const textoDaRede = (id, valor) => (id === 'instagram' && valor ? `@${valor}` : (valor ?? ''));

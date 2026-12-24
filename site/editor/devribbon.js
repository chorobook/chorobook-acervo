// Fita "DEV" no canto, como a de debug do Flutter (e a da extensão carregada da pasta): o editor
// rodando fora do site publicado (localhost, 127.0.0.1, o arquivo aberto direto...), para não
// confundir a cópia local, de um ramo qualquer, com a versão de produção. O site é publicado só
// da main, em ricardo-kowalski.github.io.

export const PRODUCTION_HOST = 'ricardo-kowalski.github.io';

/** Se o endereço é o do site publicado. */
export const isProduction = (hostname) => hostname === PRODUCTION_HOST;

/** Fora do site publicado: a fita no canto e "DEV ·" no título da aba. */
export function markDevelopment(doc = document) {
  if (isProduction(doc.location.hostname)) return;
  const corner = doc.createElement('div');
  corner.className = 'dev-ribbon';
  corner.setAttribute('aria-hidden', 'true');
  const ribbon = doc.createElement('span');
  ribbon.className = 'dev-ribbon__band';
  ribbon.textContent = 'DEV';
  corner.append(ribbon);
  doc.body.append(corner);
  doc.title = `DEV · ${doc.title}`;
}

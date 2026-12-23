// Endereços de vídeo e tempos em m:ss. Sem DOM, para ter testes.

/** Id do vídeo a partir de um endereço do YouTube (watch, youtu.be, embed, shorts) ou do próprio id. */
export function parseVideoId(text) {
  const value = String(text ?? '').trim();
  if (/^[\w-]{11}$/.test(value)) return value;
  let url;
  try {
    url = new URL(value.includes('://') ? value : `https://${value}`);
  } catch {
    return null;
  }
  const host = url.hostname.replace(/^(www\.|m\.|music\.)/, '');
  let id = null;
  if (host === 'youtu.be') id = url.pathname.slice(1);
  else if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
    if (url.pathname === '/watch') id = url.searchParams.get('v');
    else id = /^\/(?:embed|shorts|live)\/([^/]+)/.exec(url.pathname)?.[1] ?? null;
  }
  return id && /^[\w-]{11}$/.test(id) ? id : null;
}

/** "1:23", "1:23,5", "83" ou "1:02:03" em segundos; null se não der para ler. */
export function parseClock(text) {
  const value = String(text ?? '').trim().replace(',', '.');
  if (!/^\d+(:\d{1,2}){0,2}(\.\d+)?$/.test(value)) return null;
  const parts = value.split(':').map(Number);
  if (parts.slice(1).some((n) => n >= 60)) return null;
  return parts.reduce((total, n) => total * 60 + n, 0);
}

/** Segundos em m:ss (com décimos se pedir). */
export function formatClock(seconds, decimals = 0) {
  // Arredonda antes de separar os minutos: 59,6 s é 1:00, não 0:60.
  const scale = 10 ** decimals;
  const total = Math.round(Math.max(0, seconds) * scale) / scale;
  const minutes = Math.floor(total / 60);
  const rest = total - minutes * 60;
  const width = decimals > 0 ? 3 + decimals : 2;
  const text = rest.toFixed(decimals).padStart(width, '0').replace('.', ',');
  return `${minutes}:${text}`;
}

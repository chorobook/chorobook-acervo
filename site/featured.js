// Destaques do acervo: escolhidos à mão em destaques.json (uma música, um álbum, uma série de
// shows), com as transcrições tiradas do índice. Sem DOM, para ter testes.

import { namesText, songName } from './search.js';

export const FEATURED_KINDS = { song: 'Música', album: 'Álbum', show: 'Show', series: 'Série de shows' };

/**
 * Cada destaque com as transcrições dos seus vídeos que estão no índice; um destaque sem nenhuma
 * fica de fora (o vídeo saiu do acervo ou ainda não entrou). Uma música sem título escrito leva o
 * nome e os compositores da transcrição.
 * @returns {{ kind: string, label: string, title: string, text: string, charts: object[] }[]}
 */
export function buildFeatured(charts, featured) {
  return featured.flatMap((item) => {
    if (!(item.kind in FEATURED_KINDS) || !Array.isArray(item.videos)) return [];
    const found = item.videos.flatMap((id) => charts.filter((chart) => chart.videoId === id));
    if (found.length === 0) return [];
    const first = found[0];
    const title = item.title || songName(first.title);
    const text = item.text || (item.kind === 'song' ? namesText(first.composers) : '');
    return [{ kind: item.kind, label: FEATURED_KINDS[item.kind], title, text, charts: found }];
  });
}

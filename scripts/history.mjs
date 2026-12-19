// Revisão e data de cada transcrição, contadas no histórico do git.
import { execFileSync } from 'node:child_process';

/**
 * Cada chegada à main (commit direto ou pull request aceito) que mexe no arquivo é uma revisão.
 * Por isso só o primeiro pai conta: os commits de dentro de um pull request não são publicações.
 * @returns {Map<string, { revision: number, updatedAt: string }>} por nome de arquivo
 */
export function publications(root) {
  const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 1 << 28 });
  if (git('rev-parse', '--is-shallow-repository').trim() === 'true') {
    throw new Error('O histórico do git está incompleto (clone raso): as revisões sairiam erradas.');
  }
  const log = git('log', '--first-parent', '-m', '--no-renames', '--format=%x00%cI', '--name-only', '--', 'charts');
  const result = new Map();
  for (const commit of log.split('\0').slice(1)) {
    const [date, ...files] = commit.split('\n').filter(Boolean);
    for (const file of files) {
      const name = file.slice('charts/'.length);
      const known = result.get(name);
      // O log vem do mais novo para o mais antigo.
      if (known) known.revision++;
      else result.set(name, { revision: 1, updatedAt: new Date(date).toISOString() });
    }
  }
  return result;
}

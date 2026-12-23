// A lista de compositores (compositores.json): lê e confere. Usada pelo validador e pelo build.
import { readFileSync } from 'node:fs';
import { catalogErrors } from '../site/editor/composers.js';

export const COMPOSERS_FILE = 'compositores.json';

/** A lista, ou null depois de mostrar os problemas dela. */
export function readComposers(path = COMPOSERS_FILE) {
  let data;
  try {
    data = JSON.parse(readFileSync(path, 'utf8'));
  } catch (error) {
    console.error(`${path}: ${error.message}`);
    return null;
  }
  const errors = catalogErrors(data);
  for (const error of errors) console.error(`${path}: ${error}`);
  return errors.length ? null : data;
}

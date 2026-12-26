import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MeasureSelect } from '../site/editor/measureselect.js';
import { selectionKey } from '../site/editor/selectionkeys.js';

// Uma linha de compassos sem DOM: os eventos levam o compasso no alvo (dataset) e o x.
function fakeRow() {
  const listeners = {};
  return {
    listeners,
    addEventListener: (name, fn) => (listeners[name] = fn),
    setPointerCapture() {},
    fire: (name, event) => listeners[name]?.({ button: 0, shiftKey: false, preventDefault() {}, stopPropagation() {}, target: { closest: () => null }, ...event }),
  };
}

function make(extra = {}) {
  const row = fakeRow();
  const calls = { selected: [], picked: [], menu: 0 };
  const picker = new MeasureSelect(row, {
    indexOf: (event) => event.index ?? null,
    indexAt: (event) => Math.floor(event.clientX / 10),
    onSelect: (from, to) => {
      calls.selected.push([from, to]);
      picker.select(from === null ? null : { from, to });
    },
    onPick: (index) => calls.picked.push(index),
    onMenu: () => calls.menu++,
    ...extra,
  });
  return { row, picker, calls };
}

test('seleção de compassos: clique escolhe, Shift+clique e arrastar estendem a partir da âncora', () => {
  const { row, calls } = make();
  row.fire('pointerdown', { index: 3 });
  row.fire('pointerup', {});
  assert.deepEqual(calls.selected.at(-1), [3, 3]);
  assert.deepEqual(calls.picked, [3], 'escolher um leva a agulha (quem usa decide)');
  row.fire('pointerdown', { index: 6, shiftKey: true });
  row.fire('pointerup', {});
  assert.deepEqual(calls.selected.at(-1), [3, 6]);
  row.fire('pointerdown', { index: 8 });
  row.fire('pointermove', { clientX: 45 });
  row.fire('pointerup', {});
  assert.deepEqual(calls.selected.at(-1), [4, 8], 'arrastando de 8 para trás');
});

test('seleção de compassos: clique direito fora da seleção escolhe e abre o menu; dentro, mantém', () => {
  const { row, picker, calls } = make();
  picker.select({ from: 2, to: 5 });
  row.fire('contextmenu', { index: 4 });
  assert.equal(calls.selected.length, 0, 'dentro: a seleção fica');
  row.fire('contextmenu', { index: 9 });
  assert.deepEqual(calls.selected.at(-1), [9, 9]);
  assert.equal(calls.menu, 2);
});

test('seleção de compassos: as setas andam com o cursor e, com Shift, estendem da âncora', () => {
  const { picker, calls } = make({ count: () => 10 });
  picker.pick(4);
  picker.step(1, false);
  assert.deepEqual(calls.selected.at(-1), [5, 5], '→ anda um');
  picker.step(1, true);
  picker.step(1, true);
  assert.deepEqual(calls.selected.at(-1), [5, 7], 'Shift+→ estende');
  picker.step(-1, true);
  assert.deepEqual(calls.selected.at(-1), [5, 6], 'Shift+← volta a ponta que anda');
  picker.moveTo(9, false);
  picker.step(1, false);
  assert.deepEqual(calls.selected.at(-1), [9, 9], 'para no último');
  assert.equal(calls.picked.at(-1), 9, 'escolher pelo teclado também leva a agulha');
});

test('teclas da seleção: digitar escreve, F2 abre, as setas andam (só as que a etapa tem)', () => {
  const done = [];
  const key = (k, extra = {}) => ({ key: k, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, preventDefault() {}, ...extra });
  const tempo = {
    selection: { from: 3, to: 3 },
    edit: (i) => done.push(`edit ${i}`),
    typeable: (k) => /^\d$/.test(k),
    type: (i, k) => done.push(`type ${i} ${k}`),
    moveX: (d, extend) => done.push(`x ${d} ${extend}`),
  };
  assert.equal(selectionKey(key('9'), tempo), true);
  assert.equal(selectionKey(key('a'), tempo), false, 'no Tempo, só números');
  assert.equal(selectionKey(key('F2'), tempo), true);
  assert.equal(selectionKey(key('ArrowRight', { shiftKey: true }), tempo), true);
  assert.equal(selectionKey(key('ArrowUp'), tempo), false, 'sem moveY, ↑ fica com a página');
  assert.equal(selectionKey(key('9'), { ...tempo, selection: { from: 3, to: 5 } }), false, 'com vários, digitar não escreve');
  assert.deepEqual(done, ['type 3 9', 'edit 3', 'x 1 true']);
});

test('teclas da seleção: cada etapa com as ações dela, e as que faltam não valem', () => {
  const done = [];
  const key = (k, extra = {}) => ({ key: k, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, preventDefault() {}, ...extra });
  const tempo = { selection: { from: 0, to: 0 }, clear: () => done.push('clear'), remove: () => done.push('remove'), edit: (i) => done.push(`edit ${i}`), lock: () => done.push('lock') };
  assert.equal(selectionKey(key('Delete'), tempo), true);
  assert.equal(selectionKey(key('Enter'), tempo), true);
  assert.equal(selectionKey(key('l'), tempo), true);
  assert.equal(selectionKey(key('c', { ctrlKey: true }), tempo), false, 'no Tempo não há copiar');
  assert.equal(selectionKey(key('Escape'), tempo), true);
  assert.deepEqual(done, ['remove', 'edit 0', 'lock', 'clear']);
  done.length = 0;
  const cifras = { selection: { from: 2, to: 4 }, copy: () => done.push('copy'), paste: () => done.push('paste'), edit: () => done.push('edit') };
  assert.equal(selectionKey(key('c', { ctrlKey: true }), cifras), true);
  assert.equal(selectionKey(key('v', { metaKey: true }), cifras), true);
  assert.equal(selectionKey(key('Enter'), cifras), false, 'Enter só com um compasso');
  assert.deepEqual(done, ['copy', 'paste']);
  assert.equal(selectionKey(key('Delete'), { selection: null, remove: () => done.push('x') }), false, 'sem seleção, nada');
  assert.equal(selectionKey(key('Escape'), { selection: null, clearable: true, clear: () => done.push('esc') }), true, 'Esc com algo para tirar (a parte)');
});

test('teclas: sem compassos selecionados, o Delete só vale com removable (a parte escolhida das Cifras)', () => {
  const key = (k) => ({ key: k, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, preventDefault() {} });
  let removed = 0;
  const remove = () => removed++;
  assert.equal(selectionKey(key('Delete'), { selection: null, remove }), false);
  assert.equal(selectionKey(key('Delete'), { selection: null, removable: true, remove }), true);
  assert.equal(selectionKey(key('Enter'), { selection: null, removable: true, remove, edit: remove }), false, 'só o Delete');
  assert.equal(removed, 1);
});

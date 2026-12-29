// Saves in this browser only. Two separate budgets are kept: the sample and the visitor's own.
import { isValid } from './budget.js';
import { makeSample } from './sample.js';

const key = which => `budget-tracker:${which}`;
export const problems = { storage: false, damaged: false };
const memory = {};

function get(which) {
  try { return localStorage.getItem(key(which)); } catch { problems.storage = true; return memory[which] ?? null; }
}
function put(which, text) {
  memory[which] = text;
  try { text === null ? localStorage.removeItem(key(which)) : localStorage.setItem(key(which), text); problems.storage = false; }
  catch { problems.storage = true; }
}
function read(which) {
  const text = get(which);
  if (text === null) return null;
  try { const s = JSON.parse(text.replaceAll('"colour":"white"', '"colour":"grey"')); // renamed in the minimal theme
    if (isValid(s)) return s; } catch { /* handled below */ }
  problems.damaged = true;
  put(`${which}-damaged`, text); // keep a copy instead of throwing it away
  put(which, null);
  return null;
}

export const hasOwn = () => get('own') !== null;
export const activeName = () => (get('active') === 'own' && hasOwn() ? 'own' : 'sample');
export const setActive = which => put('active', which);
export const save = (which, state) => put(which, JSON.stringify(state));
export const eraseOwn = () => { put('own', null); put('active', 'sample'); };

export function resetSample(now) {
  const s = makeSample(now);
  save('sample', s);
  return s;
}
export function load(now) {
  if (activeName() === 'own') { const own = read('own'); if (own) return { which: 'own', state: own }; }
  let s = read('sample');
  // An untouched sample is rebuilt each day so it always runs up to today.
  if (!s || !s.touched) s = makeSample(now);
  return { which: 'sample', state: s };
}

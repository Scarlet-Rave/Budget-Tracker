// All budget rules. Nothing here touches the page or the browser's storage.
// The rule that keeps everything honest, for every month:
//   balance at month end = money left in every envelope + money not planned yet
import { rm } from './money.js';
import { monthOf, isStamp } from './dates.js';

export const COLOURS = {
  forest: ['#213629', '#f3fbe6'], blue: ['#2451c9', '#ffffff'], white: ['#ffffff', '#1b2e22'],
  yellow: ['#f6d63a', '#1b2e22'], pink: ['#c81e64', '#ffffff'], purple: ['#6a35c4', '#ffffff'],
  teal: ['#0c6e52', '#ffffff'], sky: ['#8ed1f7', '#1b2e22'], lilac: ['#dcbcf7', '#1b2e22'], wine: ['#7a1f33', '#ffffff'],
};
export const FREE = 'free';
export const MIN_START = 10_000;
export const MAX_ENVELOPES = 15;

export class BudgetError extends Error {
  constructor(message, field) { super(message); this.field = field; }
}
const fail = (message, field) => { throw new BudgetError(message, field); };
const copy = s => structuredClone(s);
const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

export const envelope = (s, id) => s.envelopes.find(e => e.id === id);
export const signed = t => (t.type === 'in' ? t.sen : -t.sen);
export const balance = s => s.tx.reduce((sum, t) => sum + signed(t), s.opening);
export const sortTx = tx => [...tx].sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : a.seq - b.seq));

export function summary(s, month) {
  let carry = s.opening, income = 0;
  const spent = {};
  for (const t of s.tx) {
    const m = monthOf(t.at);
    if (m < month) carry += signed(t);
    else if (m === month) {
      if (t.type === 'in') income += t.sen;
      else spent[t.env] = (spent[t.env] ?? 0) + t.sen;
    }
  }
  const plans = s.plans[month];
  const envelopes = s.envelopes.map(e => {
    const plan = plans?.[e.id] ?? 0, used = spent[e.id] ?? 0;
    return { ...e, plan, spent: used, left: plan - used };
  });
  const sum = (list, key) => list.reduce((n, e) => n + e[key], 0);
  const spending = envelopes.filter(e => !e.saving);
  return {
    month, carry, income, envelopes, hasPlan: Boolean(plans),
    free: carry + income - sum(envelopes, 'plan'),
    planned: sum(spending, 'plan'), spent: sum(spending, 'spent'), left: sum(spending, 'left'),
    saved: sum(envelopes.filter(e => e.saving), 'spent'),
    end: carry + income - sum(envelopes, 'spent'),
  };
}

// How much can be taken out of an envelope, or out of the money not planned yet.
export function available(sum, id) {
  const left = id === FREE ? sum.free : sum.envelopes.find(e => e.id === id)?.left ?? 0;
  return Math.max(0, left);
}

// The amount a drag moves: enough to cover an overspent envelope, otherwise RM10.
export function dragAmount(sum, from, to) {
  const target = sum.envelopes.find(e => e.id === to);
  const want = target && !target.saving && target.left < 0 ? -target.left
    : to === FREE && sum.free < 0 ? -sum.free : 1000;
  return Math.min(want, available(sum, from));
}

function checkTx(s, t, now) {
  if (!Number.isInteger(t.sen) || t.sen <= 0) fail('Enter an amount above zero, such as 12.50.', 'amount');
  if (!isStamp(t.at)) fail('Choose a date and time.', 'at');
  if (t.at.slice(0, 10) > now.slice(0, 10)) fail('That date is in the future. Choose today or earlier.', 'at');
  if (monthOf(t.at) < s.start) fail('That is before this budget started. Choose a later date.', 'at');
  if (t.type === 'out' && !envelope(s, t.env)) fail('Choose an envelope.', 'from');
}
function checkBalance(s, message) {
  if (balance(s) < 0) fail(message, 'amount');
}
const tidy = (what, fallback) => String(what ?? '').replace(/\s+/g, ' ').trim().slice(0, 60) || fallback;

export function addTx(state, { type, env, what, sen, at }, now) {
  const s = copy(state);
  const t = { id: newId(), seq: s.seq++, type, env: type === 'out' ? env : null, sen, at };
  checkTx(s, t, now);
  t.what = tidy(what, type === 'in' ? 'Money in' : envelope(s, env).name);
  s.tx.push(t);
  checkBalance(s, `You only have ${rm(balance(state))} in total. Enter a smaller amount, or add money in first.`);
  return s;
}

export function editTx(state, id, { env, what, sen, at }, now) {
  const s = copy(state), t = s.tx.find(x => x.id === id);
  if (!t) fail('This entry no longer exists.');
  Object.assign(t, { sen, at, env: t.type === 'out' ? env : null });
  checkTx(s, t, now);
  t.what = tidy(what, t.type === 'in' ? 'Money in' : envelope(s, env).name);
  checkBalance(s, 'That change would take your balance below zero.');
  return s;
}

export function deleteTx(state, id) {
  const s = copy(state);
  s.tx = s.tx.filter(t => t.id !== id);
  checkBalance(s, 'You have already spent this money, so deleting it would take your balance below zero.');
  return s;
}

export function moveMoney(state, month, from, to, sen) {
  if (!Number.isInteger(sen) || sen <= 0) fail('Enter an amount above zero, such as 10.00.', 'amount');
  if (from === to) fail('Choose two different envelopes.', 'to');
  const has = available(summary(state, month), from);
  const name = from === FREE ? 'Not planned yet' : envelope(state, from)?.name ?? fail('Choose an envelope.', 'from');
  if (to !== FREE && !envelope(state, to)) fail('Choose an envelope.', 'to');
  if (sen > has) fail(has ? `${name} only has ${rm(has)} to move.` : `${name} has nothing to move.`, 'amount');
  const s = copy(state), plan = (s.plans[month] ??= {});
  if (from !== FREE) plan[from] = (plan[from] ?? 0) - sen;
  if (to !== FREE) plan[to] = (plan[to] ?? 0) + sen;
  return s;
}

export function setPlans(state, month, amounts) {
  const s = copy(state), plan = {};
  for (const e of s.envelopes) {
    const sen = amounts[e.id] === undefined ? 0 : amounts[e.id];
    if (!Number.isInteger(sen) || sen < 0) fail(`Enter an amount for ${e.name}, such as 50.00.`, e.id);
    plan[e.id] = sen;
  }
  s.plans[month] = plan;
  return s;
}

function checkName(s, name, id) {
  const clean = String(name ?? '').replace(/\s+/g, ' ').trim();
  if (!clean) fail('Give the envelope a name.', 'name');
  if (clean.length > 18) fail('Use 18 letters or fewer.', 'name');
  if (s.envelopes.some(e => e.id !== id && e.name.toLowerCase() === clean.toLowerCase())) fail('You already have an envelope with that name.', 'name');
  return clean;
}

export function saveEnvelope(state, month, { id, name, colour, saving, plan }) {
  const s = copy(state);
  if (!Number.isInteger(plan) || plan < 0) fail('Enter an amount, such as 50.00. It can be 0.', 'plan');
  if (!COLOURS[colour]) fail('Choose a colour.', 'colour');
  const clean = checkName(s, name, id);
  let e = envelope(s, id);
  if (e) Object.assign(e, { name: clean, colour });
  else {
    if (s.envelopes.length >= MAX_ENVELOPES) fail(`You can have up to ${MAX_ENVELOPES} envelopes.`);
    e = { id: newId(), name: clean, colour, saving: Boolean(saving) };
    s.envelopes.push(e);
  }
  (s.plans[month] ??= {})[e.id] = plan;
  return s;
}

export const entriesIn = (s, id) => s.tx.filter(t => t.env === id).length;
export const mergeTargets = (s, id) => s.envelopes.filter(e => e.id !== id && e.saving === envelope(s, id).saving);

// An envelope with entries is merged into another one, so no spending ever disappears.
export function removeEnvelope(state, id, into) {
  const s = copy(state), e = envelope(s, id);
  if (!e) fail('This envelope no longer exists.');
  if (!e.saving && s.envelopes.filter(x => !x.saving).length === 1) fail('Keep at least one envelope to spend from.');
  const count = entriesIn(s, id);
  if (count && !mergeTargets(s, id).some(x => x.id === into)) fail('Choose an envelope for its entries.', 'into');
  for (const t of s.tx) if (t.env === id) t.env = into;
  for (const plan of Object.values(s.plans)) {
    if (count) plan[into] = (plan[into] ?? 0) + (plan[id] ?? 0);
    delete plan[id];
  }
  s.envelopes = s.envelopes.filter(x => x.id !== id);
  return s;
}

function checkOwner(name, opening) {
  const clean = String(name ?? '').replace(/\s+/g, ' ').trim().slice(0, 30);
  if (!clean) fail('Enter a name. A nickname is fine.', 'name');
  if (!Number.isInteger(opening) || opening < MIN_START) fail(`Start with at least ${rm(MIN_START)}.`, 'opening');
  return clean;
}

export const STARTERS = [
  ['food', 'Food', 'forest'], ['transport', 'Transport', 'blue'], ['study', 'Study', 'white'], ['phone', 'Phone', 'yellow'],
  ['fun', 'Fun', 'pink'], ['shopping', 'Shopping', 'purple'], ['savings', 'Savings', 'teal', true],
].map(([id, name, colour, saving = false]) => ({ id, name, colour, saving }));

export function createBudget(name, opening, now) {
  const clean = checkOwner(name, opening);
  return { version: 1, name: clean, opening, start: monthOf(now), seq: 1, envelopes: copy(STARTERS), plans: {}, tx: [] };
}
export function editOwner(state, name, opening) {
  const s = copy(state);
  s.name = checkOwner(name, opening);
  s.opening = opening;
  if (balance(s) < 0) fail('You have already spent more than that. Enter a larger starting amount.', 'opening');
  return s;
}

// Used when reading saved data, so a damaged save can't break the app.
export function isValid(s) {
  const whole = n => Number.isInteger(n);
  try {
    if (s.version !== 1 || typeof s.name !== 'string' || !whole(s.opening) || !whole(s.seq) || !/^\d{4}-\d{2}$/.test(s.start)) return false;
    const ids = new Set(s.envelopes.map(e => e.id));
    return ids.size === s.envelopes.length && ids.size > 0
      && s.envelopes.every(e => /^[\w-]+$/.test(e.id) && e.id !== FREE && typeof e.name === 'string' && COLOURS[e.colour])
      && Object.values(s.plans).every(p => Object.values(p).every(whole))
      && s.tx.every(t => /^[\w-]+$/.test(t.id) && whole(t.sen) && t.sen > 0 && isStamp(t.at) && typeof t.what === 'string'
        && (t.type === 'in' || (t.type === 'out' && ids.has(t.env))));
  } catch { return false; }
}

export function filterTx(s, { text = '', env = 'all', month = 'all' } = {}) {
  const words = text.toLowerCase().split(/\s+/).filter(Boolean);
  return sortTx(s.tx).reverse().filter(t => {
    if (month !== 'all' && monthOf(t.at) !== month) return false;
    if (env === 'in' ? t.type !== 'in' : env !== 'all' && t.env !== env) return false;
    const hay = `${t.what} ${t.type === 'in' ? 'money in' : envelope(s, t.env).name}`.toLowerCase();
    return words.every(w => hay.includes(w));
  });
}

export function toCsv(s, tx) {
  const cell = v => {
    let t = String(v);
    if (/^[=+\-@\t\r]/.test(t)) t = "'" + t; // stops spreadsheets running text as a formula
    return /[",\n\r]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
  };
  const money = n => `${Math.floor(n / 100)}.${String(n % 100).padStart(2, '0')}`;
  const rows = tx.map(t => [t.at.slice(0, 10), t.at.slice(11), t.what, t.type === 'in' ? '' : envelope(s, t.env).name,
    t.type === 'in' ? money(t.sen) : '', t.type === 'out' ? money(t.sen) : '']);
  return [['Date', 'Time', 'Description', 'Envelope', 'Money in (RM)', 'Money out (RM)'], ...rows].map(r => r.map(cell).join(',')).join('\r\n') + '\r\n';
}

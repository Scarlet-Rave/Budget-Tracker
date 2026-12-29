import test from 'node:test';
import assert from 'node:assert/strict';
import { parseMoney, rm, plain } from '../js/money.js';
import * as B from '../js/budget.js';
import { makeSample } from '../js/sample.js';
import { daysIn, shiftMonth, isStamp } from '../js/dates.js';

const NOW = '2026-12-18T12:00', M = '2026-12';
const start = () => B.createBudget('Aina', 50000, NOW);
const out = (env, sen, at = NOW, what = '') => ({ type: 'out', env, sen, at, what });
const holds = (s, m) => { const x = B.summary(s, m); assert.equal(x.envelopes.reduce((n, e) => n + e.left, 0) + x.free, x.end); return x; };

test('money is read exactly and wrong input is refused', () => {
  for (const [t, v] of [['12.50', 1250], ['RM 1,200', 120000], ['0.1', 10], ['0', 0], ['19.99', 1999], ['1234.5', 123450]]) assert.equal(parseMoney(t), v, t);
  for (const t of ['', 'abc', '-5', '1.234', '1,2', '1e3', '.', '9999999999', null, 'NaN', '5.']) assert.equal(parseMoney(t), null, String(t));
  assert.equal(rm(123456789), 'RM1,234,567.89'); assert.equal(rm(-290), '−RM2.90'); assert.equal(plain(5), '0.05');
});
test('dates handle month ends and year changes', () => {
  assert.equal(daysIn('2028-02'), 29); assert.equal(shiftMonth('2027-01', -2), '2026-11'); assert.equal(shiftMonth('2026-12', 1), '2027-01');
  assert.ok(!isStamp('2026-02-30T10:00')); assert.ok(!isStamp(''));
});
test('a budget needs a name and at least RM100', () => {
  assert.throws(() => B.createBudget(' ', 50000, NOW), /name/); assert.throws(() => B.createBudget('A', 9999, NOW), /RM100/); assert.throws(() => B.createBudget('A', null, NOW), /RM100/);
  assert.equal(B.createBudget('A', 10000, NOW).opening, 10000);
});
test('spending lowers the envelope and the balance by the same amount', () => {
  let s = B.moveMoney(start(), M, 'free', 'food', 20000);
  s = B.addTx(s, out('food', 1250), NOW);
  const x = holds(s, M);
  assert.equal(B.balance(s), 48750); assert.equal(x.envelopes.find(e => e.id === 'food').left, 18750); assert.equal(x.free, 30000);
});
test('negative, zero, unaffordable and future spending is refused', () => {
  const s = start();
  for (const v of [-500, 0, 1.5, NaN, null]) assert.throws(() => B.addTx(s, out('food', v), NOW), B.BudgetError);
  assert.throws(() => B.addTx(s, out('food', 50001), NOW), /only have RM500\.00/);
  assert.throws(() => B.addTx(s, out('food', 100, '2026-12-19T00:00'), NOW), /future/);
  assert.throws(() => B.addTx(s, out('food', 100, '2026-11-30T23:59'), NOW), /before/);
  assert.throws(() => B.addTx(s, out('nope', 100), NOW), /envelope/);
  assert.equal(s.tx.length, 0);
});
test('spending the whole balance is allowed', () => assert.equal(B.balance(B.addTx(start(), out('fun', 50000), NOW)), 0));
test('moving money never changes the balance and cannot take more than is there', () => {
  const s = B.moveMoney(start(), M, 'free', 'food', 1000), t = B.moveMoney(s, M, 'food', 'fun', 400);
  assert.equal(B.balance(t), 50000); holds(t, M);
  assert.throws(() => B.moveMoney(t, M, 'food', 'fun', 601), /only has RM6\.00/);
  assert.throws(() => B.moveMoney(t, M, 'food', 'food', 1), /different/); assert.throws(() => B.moveMoney(t, M, 'food', 'fun', -1), /above zero/);
});
test('a drag covers overspending, otherwise moves RM10 or what is left', () => {
  let s = B.moveMoney(start(), M, 'free', 'food', 700);
  s = B.addTx(s, out('fun', 290), NOW);
  const x = B.summary(s, M);
  assert.equal(B.dragAmount(x, 'food', 'fun'), 290); assert.equal(B.dragAmount(x, 'food', 'study'), 700); assert.equal(B.dragAmount(x, 'free', 'study'), 1000); assert.equal(B.dragAmount(x, 'fun', 'study'), 0);
});
test('money left at month end carries into the next month as not planned', () => {
  let s = B.addTx(B.setPlans(start(), M, { food: 20000 }), out('food', 5000), NOW);
  const jan = holds(s, '2027-01');
  assert.equal(jan.carry, 45000); assert.equal(jan.free, 45000); assert.equal(jan.hasPlan, false);
});
test('entries can be edited and deleted without breaking the balance', () => {
  let s = B.addTx(start(), out('food', 1000), NOW); const id = s.tx[0].id;
  s = B.editTx(s, id, { env: 'fun', sen: 2500, at: NOW, what: 'Tickets' }, NOW);
  assert.equal(B.balance(s), 47500); assert.equal(s.tx[0].env, 'fun');
  assert.throws(() => B.editTx(s, id, { env: 'fun', sen: 60000, at: NOW }, NOW), /below zero/);
  assert.equal(B.balance(B.deleteTx(s, id)), 50000);
  s = B.addTx(start(), { type: 'in', sen: 10000, at: NOW, what: 'Gift' }, NOW); const gift = s.tx[0].id;
  s = B.addTx(s, out('food', 55000), NOW);
  assert.throws(() => B.deleteTx(s, gift), /below zero/);
});
test('deleting an envelope keeps its entries and totals', () => {
  let s = B.setPlans(start(), M, { food: 10000, fun: 5000, phone: 700 });
  s = B.addTx(s, out('fun', 1200), NOW);
  assert.throws(() => B.removeEnvelope(s, 'fun'), /Choose/); assert.throws(() => B.removeEnvelope(s, 'fun', 'savings'), /Choose/);
  const before = B.summary(s, M), t = B.removeEnvelope(s, 'fun', 'food'), x = holds(t, M);
  assert.equal(x.spent, before.spent); assert.equal(x.planned, before.planned); assert.equal(B.balance(t), B.balance(s));
  assert.equal(B.summary(B.removeEnvelope(s, 'phone'), M).free, before.free + 700);
});
test('envelope names must be present, short and different', () => {
  const add = name => B.saveEnvelope(start(), M, { name, colour: 'sky', plan: 0 });
  for (const n of ['', '  ', 'food', 'x'.repeat(19)]) assert.throws(() => add(n), B.BudgetError);
  assert.equal(add('Pets').envelopes.length, 8);
});
test('search, filters and CSV', () => {
  let s = B.addTx(start(), out('food', 1250, NOW, '=SUM(A1), "tea"'), NOW);
  s = B.addTx(s, { type: 'in', sen: 5, at: NOW, what: 'Coin' }, NOW);
  assert.equal(B.filterTx(s, { text: 'FOOD tea' }).length, 1); assert.equal(B.filterTx(s, { env: 'in' }).length, 1); assert.equal(B.filterTx(s, { month: '2026-11' }).length, 0);
  const csv = B.toCsv(s, B.filterTx(s));
  assert.ok(csv.includes(`2026-12-18,12:00,"'=SUM(A1), ""tea""",Food,,12.50`)); assert.ok(csv.includes('Coin,,0.05,'));
});
test('damaged saves are recognised', () => {
  assert.ok(B.isValid(start()));
  for (const bad of [null, {}, { ...start(), tx: [{}] }, { ...start(), opening: 1.5 }, { ...start(), envelopes: [] }]) assert.equal(B.isValid(bad), false);
});
test('the sample works on every day of a year, always adds up and never goes below zero', () => {
  for (let d = new Date(2027, 0, 1); d.getFullYear() < 2029; d.setDate(d.getDate() + 1)) {
    const now = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}T07:05`;
    const s = makeSample(now); assert.ok(B.isValid(s), now); assert.ok(s.tx.every(t => t.at <= now));
    let run = s.opening; for (const t of B.sortTx(s.tx)) { run += B.signed(t); assert.ok(run >= 0, now + t.what); }
    for (const m of Object.keys(s.plans)) assert.ok(holds(s, m).free >= 0, `${now} ${m}`);
  }
});
test('a plan with text instead of an amount is refused, not read as zero', () => {
  assert.throws(() => B.setPlans(start(), M, { food: null }), /Food/); assert.throws(() => B.setPlans(start(), M, { food: -1 }), /Food/);
});

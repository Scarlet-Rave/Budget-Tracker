import * as B from './budget.js';
import { rm, plain, parseMoney } from './money.js';
import * as D from './dates.js';
import * as store from './store.js';
import { dailyTotals, lineChart } from './charts.js';

const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const now = () => D.stamp(new Date());
const wide = matchMedia('(min-width: 1080px)');
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const { FREE } = B;

let { which, state } = store.load(now());
let month = D.monthOf(now());
let desk = { mode: 'spend', from: 'food', to: 'fun' };
let atEdited = false;
let before = null; // the budget as it was before the last change, for Undo
let toastTimer;

const thisMonth = () => D.monthOf(now());
const isNow = () => month === thisMonth();
const nameOf = id => (id === FREE ? 'Not planned yet' : B.envelope(state, id)?.name ?? '');
const swatch = id => `<i class="sw" style="--c:${id === null ? '#9cc765' : B.COLOURS[B.envelope(state, id).colour][0]}"></i>`;
const colourOf = id => (id === FREE ? ['#9cc765', '#1b2e22'] : B.COLOURS[B.envelope(state, id).colour]);
const options = (list, value) => list.map(([v, t]) => `<option value="${esc(v)}"${v === value ? ' selected' : ''}>${esc(t)}</option>`).join('');
const list = names => names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
const plural = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`;

/* ---------- changing the budget ---------- */
function commit(next, text) {
  before = { which, state };
  state = which === 'sample' ? { ...next, touched: true } : next;
  store.save(which, state);
  render();
  toast(text, true);
}
// Runs a change. If a rule refuses it, the message is shown next to the field that needs fixing.
function attempt(form, msg, change) {
  clearErrors(form, msg);
  try { change(); return true; } catch (e) {
    if (!(e instanceof B.BudgetError)) throw e;
    msg.textContent = e.message;
    const field = e.field && form?.elements[e.field];
    if (field?.focus) { field.setAttribute('aria-invalid', 'true'); field.focus(); }
    return false;
  }
}
function clearErrors(form, msg) {
  msg.textContent = '';
  form?.querySelectorAll('[aria-invalid]').forEach(f => f.removeAttribute('aria-invalid'));
}
function toast(text, undo = false) {
  clearTimeout(toastTimer);
  $('toastText').textContent = text;
  $('undo').hidden = !undo;
  $('toast').classList.add('on');
  toastTimer = setTimeout(hideToast, undo ? 9000 : 5000);
}
const hideToast = () => { if ($('toast').matches(':hover, :focus-within')) toastTimer = setTimeout(hideToast, 2000); else $('toast').classList.remove('on'); };
$('undo').onclick = () => {
  if (!before) return;
  ({ which, state } = before);
  before = null;
  store.save(which, state); store.setActive(which);
  render();
  toast('Undone.');
  $('main').focus({ preventScroll: true });
};

/* ---------- pages ---------- */
const routes = { '': 'home', history: 'history', months: 'months', settings: 'settings' };
const route = () => routes[location.hash.replace(/^#\/?/, '')] ?? 'home';
const titles = { home: 'Budget Tracker', history: 'History · Budget Tracker', months: 'Months · Budget Tracker', settings: 'My budget · Budget Tracker' };

function render() {
  const page = route();
  if (month > thisMonth() || month < state.start) month = thisMonth();
  document.title = titles[page];
  for (const p of Object.values(routes)) $(`v-${p}`).hidden = p !== page;
  document.querySelectorAll('[data-nav]').forEach(a => a.dataset.nav === page ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
  $('balance').textContent = rm(B.balance(state));
  const strip = $('strip');
  strip.hidden = false;
  if (store.problems.storage) strip.textContent = 'Your browser is blocking storage, so changes will be lost when you close this page.';
  else if (store.problems.damaged) strip.textContent = 'Your saved budget could not be read, so the sample is shown instead. A copy of the old file was kept in this browser.';
  else if (which === 'sample' && page !== 'settings') strip.innerHTML = 'Sample data. Change anything you like. <a href="#/settings">Start my own budget</a>';
  else strip.hidden = true;
  document.querySelectorAll('[data-month]').forEach(drawMonth);
  ({ home: drawHome, history: drawHistory, months: drawMonths, settings: drawSettings })[page]();
}
window.addEventListener('hashchange', () => { closeAll(); render(); scrollTo(0, 0); $('main').focus({ preventScroll: true }); });
// Another tab changed the same budget.
window.addEventListener('storage', e => { if (e.key === null || e.key.startsWith('budget-tracker:')) { ({ which, state } = store.load(now())); before = null; closeAll(); render(); } });

const arrow = d => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
function drawMonth(box) {
  const focused = box.contains(document.activeElement) ? document.activeElement.dataset.by : null;
  box.innerHTML = `<button type="button" data-by="-1" aria-label="Earlier month"${month <= state.start ? ' disabled' : ''}>${arrow('M15 5l-7 7 7 7')}</button><span aria-live="polite">${D.monthTitle(month)}</span><button type="button" data-by="1" aria-label="Later month"${isNow() ? ' disabled' : ''}>${arrow('M9 5l7 7-7 7')}</button>`;
  if (focused) (box.querySelector(`[data-by="${focused}"]:not(:disabled)`) ?? box.querySelector('button:not(:disabled)'))?.focus();
}
document.addEventListener('click', e => {
  const by = e.target.closest('[data-by]');
  if (by) { month = D.shiftMonth(month, Number(by.dataset.by)); atEdited = false; clearErrors($('deskForm'), $('deskMsg')); render(); }
});

/* ---------- envelopes ---------- */
const pencil = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20l1-4.500L16.500 4 20 7.500 8.500 19z"/></svg>'.replace(/\.500/g, '.5');

function drawHome() {
  const sum = B.summary(state, month), over = sum.envelopes.filter(e => !e.saving && e.left < 0);
  const usable = sum.envelopes.filter(e => isNow() || e.plan || e.spent);
  const end = `${D.daysIn(month)} ${D.monthName(month)}`, days = D.daysIn(month) - D.dayOf(now());
  let head, lead;
  if (!isNow()) {
    head = `${rm(sum.spent)} spent in ${D.monthName(month)}`;
    lead = !sum.planned ? 'Nothing was planned for this month.' : sum.left >= 0 ? `${esc(rm(sum.left))} less than you planned${sum.saved ? `, and ${rm(sum.saved)} put away` : ''}.` : `${rm(-sum.left)} more than you planned.`;
  } else if (!sum.hasPlan || (!sum.planned && !sum.spent)) {
    head = `${rm(Math.max(0, sum.free))} to put into envelopes`;
    lead = `Decide what your money is for in ${D.monthName(month)}. <button type="button" class="link" data-plan>Fill the envelopes</button>`;
  } else {
    head = sum.left >= 0 ? `${rm(sum.left)} left in your envelopes` : `${rm(-sum.left)} over your envelopes`;
    if (over.length) {
      const total = over.reduce((n, e) => n - e.left, 0);
      lead = `${esc(list(over.map(e => e.name)))} ${over.length > 1 ? 'are' : 'is'} over by ${rm(total)}. <button type="button" class="link" data-cover="${over[0].id}">Cover ${over.length > 1 ? esc(over[0].name) : 'it'}</button>`;
    } else if (sum.free < 0) lead = `Your envelopes hold ${rm(-sum.free)} more than you have. <button type="button" class="link" data-plan>Change the plan</button>`;
    else if (days > 0 && sum.left > 0) lead = `That is ${rm(Math.floor(sum.left / days))} a day from tomorrow until ${end}.`;
    else lead = days ? 'Every envelope is empty until next month.' : 'Today is the last day of the month.';
  }
  $('headline').textContent = head;
  $('lead').innerHTML = lead;

  if (desk.from !== FREE && !B.envelope(state, desk.from)) desk.from = state.envelopes[0].id;
  if (desk.to !== FREE && !B.envelope(state, desk.to)) desk.to = FREE;

  // Envelopes are updated in place, so the notes slide instead of being redrawn.
  const grid = $('grid'), items = [...usable.map(e => e.id), FREE], old = new Map([...grid.children].map(n => [n.dataset.id, n]));
  const nodes = items.map(id => old.get(id) ?? makeEnvelope(id));
  if (isNow()) nodes.push(old.get('add') ?? makeAdd());
  if (nodes.length !== grid.children.length || nodes.some((n, i) => n !== grid.children[i])) {
    const focus = document.activeElement; grid.replaceChildren(...nodes); if (grid.contains(focus)) focus.focus();
  }
  for (const id of items) fillEnvelope(grid.querySelector(`[data-id="${id}"]`), id, sum);
  drawDesk(sum);
}

function makeEnvelope(id) {
  const n = document.createElement('div');
  n.className = 'env'; n.dataset.id = id;
  n.innerHTML = `<span class="back"></span><span class="note"></span><span class="note"></span><span class="note"></span><button type="button" class="front"><b></b><strong></strong><small></small></button><button type="button" class="pen" data-edit="${id}">${pencil}</button>`;
  return n;
}
function makeAdd() {
  const n = document.createElement('div');
  n.className = 'env add'; n.dataset.id = 'add';
  n.innerHTML = '<button type="button" data-add><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>New envelope</button><button type="button" data-plan>Plan the whole month</button>';
  return n;
}
function fillEnvelope(n, id, sum) {
  const free = id === FREE, e = free ? { left: sum.free, plan: 0, spent: 0 } : sum.envelopes.find(x => x.id === id), [c, t] = colourOf(id);
  n.style.setProperty('--c', c); n.style.setProperty('--t', t);
  n.classList.toggle('pale', c === '#ffffff');
  let big, small, ratio;
  if (free) {
    big = rm(Math.abs(e.left)); small = e.left < 0 ? 'more planned than you have' : e.left ? 'ready to use' : 'every ringgit has a job';
    ratio = e.left / Math.max(20000, sum.carry + sum.income) * 2;
  } else if (e.saving) {
    big = rm(e.spent); ratio = e.plan ? e.spent / e.plan : e.spent ? 1 : 0;
    small = e.plan && e.spent >= e.plan ? 'saved, goal reached' : `saved of ${rm(e.plan)}`;
  } else {
    ratio = e.plan ? e.left / e.plan : 0;
    big = e.left < 0 ? `${rm(-e.left)} over` : rm(e.left);
    small = e.left < 0 ? `the plan was ${rm(e.plan)}` : !e.plan ? 'nothing planned' : ratio === 0 ? `all ${rm(e.plan)} used` : ratio <= 0.15 ? `nearly empty, of ${rm(e.plan)}` : `left of ${rm(e.plan)}`;
  }
  ratio = Math.max(0, Math.min(1, ratio));
  const shown = ratio === 0 ? 0 : ratio > 0.6 ? 3 : ratio > 0.25 ? 2 : 1;
  n.querySelectorAll('.note').forEach((p, i) => {
    const lift = i < shown ? 7 + 25 * ratio - i * (2 + 7 * ratio) : -4;
    p.style.top = `${36 - lift}%`; p.style.opacity = i < shown ? 1 : 0;
  });
  n.querySelector('b').textContent = nameOf(id);
  n.querySelector('strong').textContent = big;
  n.querySelector('small').textContent = small;
  n.querySelector('.front').setAttribute('aria-pressed', selected() === id);
  n.classList.toggle('sel', selected() === id);
  const pen = n.querySelector('.pen');
  pen.hidden = free; pen.setAttribute('aria-label', `Edit ${nameOf(id)}`);
}
const selected = () => (desk.mode === 'in' ? FREE : desk.from);

/* ---------- the desk: spend, move, money in ---------- */
const form = $('deskForm');
function defaultAt() { return isNow() ? now() : `${month}-${D.daysIn(month)}T12:00`; }

function drawDesk(sum = B.summary(state, month)) {
  const { mode } = desk, all = [...state.envelopes.map(e => [e.id, e.name]), [FREE, nameOf(FREE)]];
  if (mode === 'spend' && desk.from === FREE) desk.from = state.envelopes[0].id;
  if (desk.to === desk.from) desk.to = all.find(([id]) => id !== desk.from)[0];
  form.querySelectorAll('[data-mode]').forEach(b => b.setAttribute('aria-pressed', b.dataset.mode === mode));
  form.querySelectorAll('[data-for]').forEach(f => { f.hidden = !f.dataset.for.split(' ').includes(mode); });
  const withLeft = ([id, n]) => [id, `${n} (${rm(id === FREE ? sum.free : sum.envelopes.find(e => e.id === id).left)})`];
  form.elements.from.innerHTML = options((mode === 'move' ? all : all.slice(0, -1)).map(withLeft), desk.from);
  form.elements.to.innerHTML = options(all.filter(([id]) => id !== desk.from).map(withLeft), desk.to);
  const at = form.elements.at;
  at.max = `${now().slice(0, 10)}T23:59`; at.min = `${state.start}-01T00:00`;
  if (!atEdited) at.value = defaultAt();
  const saving = mode === 'spend' && B.envelope(state, desk.from).saving;
  form.elements.what.placeholder = mode === 'in' ? 'Allowance' : saving ? 'To savings' : 'Lunch';
  form.elements.amount.placeholder = mode === 'move' ? '10.00' : '12.50';
  $('deskGo').textContent = mode === 'move' ? 'Move money' : mode === 'in' ? 'Add money' : saving ? 'Put it away' : 'Spend';
  const id = selected(), entries = B.filterTx(state, { env: id === FREE ? 'in' : id, month }).slice(0, 4);
  $('latestTitle').textContent = id === FREE ? 'Latest money in' : `Latest from ${nameOf(id)}`;
  $('latest').innerHTML = entries.map(t => `<li><button type="button" data-tx="${t.id}"><span>${esc(t.what)}<small>${D.shortDate(t.at)}</small></span><span>${rm(t.sen)}</span></button></li>`).join('') || `<li class="none">Nothing in ${D.monthName(month)} yet.</li>`;
}

function setDesk(change, open = true) {
  desk = { ...desk, ...change };
  clearErrors(form, $('deskMsg'));
  if (change.sen) form.elements.amount.value = plain(change.sen);
  delete desk.sen;
  drawHome();
  if (!open) return;
  if (!wide.matches) { if (!$('desk').open) $('desk').showModal(); } else if (change.sen) form.elements.amount.focus();
}
// On wide screens the desk sits beside the envelopes. On small ones it is a sheet.
function placeDesk() { const d = $('desk'); if (d.open) d.close(); if (wide.matches) d.setAttribute('open', ''); }
wide.addEventListener('change', placeDesk);

form.addEventListener('click', e => { const m = e.target.closest('[data-mode]'); if (m) setDesk({ mode: m.dataset.mode }, false); });
form.elements.from.onchange = e => setDesk({ from: e.target.value }, false);
form.elements.to.onchange = e => setDesk({ to: e.target.value }, false);
form.elements.at.oninput = () => { atEdited = true; };
form.onsubmit = e => {
  e.preventDefault();
  const { amount, what, at } = form.elements, sen = parseMoney(amount.value), { mode, from, to } = desk;
  const ok = attempt(form, $('deskMsg'), () => {
    if (mode === 'move') { const next = B.moveMoney(state, month, from, to, sen); fly(from, to, sen); commit(next, `${rm(sen)} moved from ${nameOf(from)} to ${nameOf(to)}.`); return; }
    const when = atEdited ? at.value.slice(0, 16) : defaultAt();
    const next = B.addTx(state, { type: mode === 'in' ? 'in' : 'out', env: from, what: what.value || (mode === 'spend' && B.envelope(state, from).saving ? 'To savings' : ''), sen, at: when }, now());
    const left = mode === 'spend' && !B.envelope(state, from).saving ? B.summary(next, D.monthOf(when)).envelopes.find(x => x.id === from).left : 0;
    commit(next, mode === 'in' ? `${rm(sen)} added to Not planned yet.` : left < 0 ? `${rm(sen)} spent. ${nameOf(from)} is now ${rm(-left)} over.` : `${rm(sen)} ${B.envelope(state, from).saving ? 'put into' : 'spent from'} ${nameOf(from)}.`);
  });
  if (!ok) return;
  amount.value = what.value = ''; atEdited = false; drawDesk();
  if (!wide.matches) $('desk').close(); else (mode === 'move' ? amount : what).focus();
};
$('fab').onclick = () => setDesk({ mode: 'spend' });

function cover(id) {
  const sum = B.summary(state, month), need = -sum.envelopes.find(e => e.id === id).left;
  const best = [{ id: FREE, left: sum.free }, ...sum.envelopes.filter(e => e.id !== id && !e.saving)].sort((a, b) => (b.id === FREE && b.left >= need) - (a.id === FREE && a.left >= need) || b.left - a.left)[0];
  setDesk({ mode: 'move', from: best.id, to: id, sen: Math.min(need, Math.max(best.left, 0)) || need });
}
document.addEventListener('click', e => {
  const t = e.target.closest('[data-cover],[data-plan],[data-add],[data-edit],[data-tx],[data-close]');
  if (!t) return;
  if (t.dataset.cover) cover(t.dataset.cover);
  else if ('plan' in t.dataset) openPlan();
  else if ('add' in t.dataset) openEnvelope();
  else if (t.dataset.edit) openEnvelope(t.dataset.edit);
  else if (t.dataset.tx) openTx(t.dataset.tx);
  else t.closest('dialog').close();
});

/* ---------- dragging money ---------- */
let dragged = false;
$('grid').addEventListener('click', e => {
  const front = e.target.closest('.front');
  if (!front || dragged) return;
  const id = front.parentElement.dataset.id;
  setDesk(id === FREE ? { mode: 'move', from: FREE } : { mode: desk.mode === 'in' ? 'spend' : desk.mode, from: id });
});
$('grid').addEventListener('dragstart', e => e.preventDefault());
$('grid').addEventListener('pointerdown', e => {
  const front = e.target.closest('.front');
  dragged = false;
  if (!front || e.pointerType === 'touch' || e.button !== 0) return;
  const from = front.parentElement.dataset.id, x0 = e.clientX, y0 = e.clientY, sum = B.summary(state, month);
  let chip, over = null;
  const move = q => {
    if (!chip) {
      if (Math.hypot(q.clientX - x0, q.clientY - y0) < 8) return;
      dragged = true; chip = document.createElement('div'); chip.className = 'chip'; document.body.append(chip); document.body.classList.add('dragging');
    }
    const at = document.elementFromPoint(q.clientX, q.clientY)?.closest('.env:not(.add)')?.dataset.id ?? null;
    if (at !== over) { document.querySelector('.env.drop')?.classList.remove('drop'); over = at; if (at && at !== from) document.querySelector(`.env[data-id="${at}"]`).classList.add('drop'); }
    const sen = B.dragAmount(sum, from, over && over !== from ? over : null);
    chip.textContent = sen ? rm(sen) : 'Nothing to move';
    chip.style.left = `${q.clientX}px`; chip.style.top = `${q.clientY}px`;
  };
  const stop = q => {
    removeEventListener('pointermove', move); removeEventListener('pointerup', stop); removeEventListener('pointercancel', stop); removeEventListener('keydown', esc_);
    chip?.remove(); document.body.classList.remove('dragging'); document.querySelector('.env.drop')?.classList.remove('drop');
    setTimeout(() => { dragged = false; });
    if (q.type !== 'pointerup' || !chip || !over || over === from) return;
    const sen = B.dragAmount(sum, from, over);
    if (!sen) return toast(`${nameOf(from)} has nothing to move.`);
    desk = { ...desk, mode: desk.mode === 'in' ? 'move' : desk.mode };
    commit(B.moveMoney(state, month, from, over, sen), `${rm(sen)} moved from ${nameOf(from)} to ${nameOf(over)}.`);
  };
  const esc_ = k => { if (k.key === 'Escape') stop(k); };
  addEventListener('pointermove', move); addEventListener('pointerup', stop); addEventListener('pointercancel', stop); addEventListener('keydown', esc_);
});
// When money is moved with the form, a note travels between the two envelopes.
function fly(from, to, sen) {
  const a = document.querySelector(`.env[data-id="${from}"]`)?.getBoundingClientRect(), b = document.querySelector(`.env[data-id="${to}"]`)?.getBoundingClientRect();
  if (calm.matches || !a || !b) return;
  const chip = document.createElement('div'); chip.className = 'chip'; chip.textContent = rm(sen); document.body.append(chip);
  const p = r => ({ left: `${r.left + r.width / 2}px`, top: `${r.top + r.height * 0.4}px` });
  chip.animate([{ ...p(a), opacity: 0 }, { ...p(a), opacity: 1, offset: 0.15 }, { ...p(b), opacity: 1, offset: 0.85 }, { ...p(b), opacity: 0 }], { duration: 750, easing: 'cubic-bezier(.65,0,.25,1)' }).finished.finally(() => chip.remove());
}

/* ---------- plan the month ---------- */
function openPlan() {
  const sum = B.summary(state, month), prev = D.shiftMonth(month, -1), last = state.plans[prev];
  $('planTitle').textContent = `Plan ${D.monthTitle(month)}`;
  $('planRows').innerHTML = sum.envelopes.map(e => `<label class="prow">${swatch(e.id)}<span>${esc(e.name)}</span><input name="${e.id}" inputmode="decimal" autocomplete="off" value="${plain(e.plan)}"></label>`).join('');
  $('planCopy').hidden = !last; $('planCopy').textContent = `Same as ${D.monthName(prev)}`;
  $('planCopy').onclick = () => { for (const e of state.envelopes) $('planForm').elements[e.id].value = plain(Math.max(0, last[e.id] ?? 0)); planRest(); };
  clearErrors($('planForm'), $('planMsg')); planRest();
  $('planBox').showModal();
}
function planRest() {
  const sum = B.summary(state, month), total = state.envelopes.reduce((n, e) => n + (parseMoney($('planForm').elements[e.id].value || '0') ?? 0), 0), rest = sum.carry + sum.income - total;
  $('planRest').textContent = rest < 0 ? `This is ${rm(-rest)} more than you have.` : `${rm(rest)} not planned yet, out of ${rm(sum.carry + sum.income)}.`;
  $('planRest').classList.toggle('bad', rest < 0);
}
$('planForm').oninput = planRest;
$('planForm').onsubmit = e => {
  e.preventDefault();
  const f = $('planForm');
  if (attempt(f, $('planMsg'), () => { const next = B.setPlans(state, month, Object.fromEntries(state.envelopes.map(x => [x.id, parseMoney(f.elements[x.id].value || '0')]))); f.closest('dialog').close(); commit(next, `${D.monthName(month)} is planned.`); })) return;
};

/* ---------- one envelope ---------- */
let editing = null;
function openEnvelope(id = null) {
  editing = id;
  const f = $('envForm'), e = id && B.summary(state, month).envelopes.find(x => x.id === id), used = new Set(state.envelopes.map(x => x.colour));
  const colour = e?.colour ?? Object.keys(B.COLOURS).find(c => !used.has(c)) ?? 'sky';
  $('envTitle').textContent = e ? `Edit ${e.name}` : 'New envelope';
  $('envPlanLabel').textContent = `Plan for ${D.monthName(month)} (RM)`;
  f.elements.name.value = e?.name ?? ''; f.elements.plan.value = e ? plain(e.plan) : '';
  f.elements.plan.placeholder = '50.00';
  $('swatches').innerHTML = Object.entries(B.COLOURS).map(([c, [hex]]) => `<label style="--c:${hex}"><input type="radio" name="colour" value="${c}"${c === colour ? ' checked' : ''}><span class="vh">${c}</span></label>`).join('');
  $('savingRow').hidden = Boolean(e); f.elements.saving.checked = false;
  $('envDanger').hidden = !e;
  if (e) {
    const count = B.entriesIn(state, id), targets = B.mergeTargets(state, id);
    $('intoRow').hidden = !count || !targets.length; $('envDelete').disabled = Boolean(count) && !targets.length;
    $('intoLabel').textContent = `Before deleting, move its ${plural(count, 'entry', 'entries')} to`;
    f.elements.into.innerHTML = options(targets.map(x => [x.id, x.name]));
    $('intoNote').textContent = !count ? 'It has no entries. Its money goes back to Not planned yet.' : targets.length ? '' : `It has ${plural(count, 'entry', 'entries')} and there is no other ${e.saving ? 'saving' : 'spending'} envelope to keep them, so it can’t be deleted.`;
  }
  clearErrors(f, $('envMsg'));
  $('envBox').showModal();
}
$('envForm').onsubmit = e => {
  e.preventDefault();
  const f = $('envForm').elements;
  attempt($('envForm'), $('envMsg'), () => {
    const next = B.saveEnvelope(state, month, { id: editing, name: f.name.value, colour: f.colour.value, saving: f.saving.checked, plan: parseMoney(f.plan.value || '0') });
    $('envBox').close(); commit(next, editing ? 'Envelope saved.' : 'New envelope added.');
  });
};
$('envDelete').onclick = () => attempt($('envForm'), $('envMsg'), () => {
  const name = nameOf(editing), next = B.removeEnvelope(state, editing, $('envForm').elements.into.value);
  $('envBox').close(); commit(next, `${name} deleted.`);
});

/* ---------- history ---------- */
const filters = $('filters');
function drawHistory() {
  const f = filters.elements, env = f.env.value || 'all', m = f.month.value || 'all', months = [];
  for (let x = thisMonth(); x >= state.start; x = D.shiftMonth(x, -1)) months.push([x, D.monthTitle(x)]);
  f.env.innerHTML = options([['all', 'All envelopes'], ['in', 'Money in'], ...state.envelopes.map(e => [e.id, e.name])], env);
  f.month.innerHTML = options([['all', 'All months'], ...months], m);
  drawRows();
}
const found = () => B.filterTx(state, { text: filters.elements.text.value, env: filters.elements.env.value, month: filters.elements.month.value });
function drawRows() {
  const tx = found(), sum = type => tx.filter(t => t.type === type).reduce((n, t) => n + t.sen, 0), active = filters.elements.text.value || filters.elements.env.value !== 'all' || filters.elements.month.value !== 'all';
  $('histSum').textContent = tx.length ? `${plural(tx.length, 'entry', 'entries')}. ${rm(sum('out'))} out, ${rm(sum('in'))} in.` : '';
  $('csv').disabled = !tx.length;
  if (!tx.length) { $('rows').innerHTML = active ? '<div class="empty"><h2>Nothing matches</h2><p>Try a different word, or clear the filters.</p><button type="button" class="btn" id="clear">Clear filters</button></div>' : '<div class="empty"><h2>No entries yet</h2><p>What you spend and earn will be listed here.</p><a class="btn" href="#/">Go to my envelopes</a></div>'; return; }
  const run = new Map(); let b = state.opening;
  for (const t of B.sortTx(state.tx)) run.set(t.id, b += B.signed(t));
  $('rows').innerHTML = `<table class="hist"><thead><tr><th>When</th><th>What</th><th>Envelope</th><th class="n">Amount</th><th class="n run">Balance after</th><th><span class="vh">Change</span></th></tr></thead><tbody>${tx.map(t => `<tr><td class="when">${D.shortDate(t.at)}<small>${t.at.slice(11)}</small></td><td class="what">${esc(t.what)}</td><td class="ev">${swatch(t.env)}${t.type === 'in' ? 'Money in' : esc(nameOf(t.env))}</td><td class="n amt">${t.type === 'in' ? '+' : '−'}${rm(t.sen)}</td><td class="n run">${rm(run.get(t.id))}</td><td class="ed"><button type="button" class="ico" data-tx="${t.id}" aria-label="Edit ${esc(t.what)}, ${D.shortDate(t.at)}">${pencil}</button></td></tr>`).join('')}</tbody></table>`;
}
filters.oninput = drawRows;
$('rows').onclick = e => { if (e.target.id === 'clear') { filters.elements.text.value = ''; filters.elements.env.value = filters.elements.month.value = 'all'; drawRows(); filters.elements.text.focus(); } };
$('csv').onclick = () => {
  const url = URL.createObjectURL(new Blob(['\ufeff', B.toCsv(state, found())], { type: 'text/csv' }));
  Object.assign(document.createElement('a'), { href: url, download: `budget-${now().slice(0, 10)}.csv` }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  toast('CSV file saved to your downloads.');
};

let txId = null;
function openTx(id) {
  const t = state.tx.find(x => x.id === id), f = $('txForm').elements;
  if (!t) return;
  if ($('desk').open && !wide.matches) $('desk').close();
  txId = id;
  $('txTitle').textContent = t.type === 'in' ? 'Edit money in' : 'Edit entry';
  f.what.value = t.what; f.amount.value = plain(t.sen); f.at.value = t.at; f.at.max = `${now().slice(0, 10)}T23:59`; f.at.min = `${state.start}-01T00:00`;
  $('txEnvRow').hidden = t.type === 'in';
  f.env.innerHTML = options(state.envelopes.map(e => [e.id, e.name]), t.env);
  clearErrors($('txForm'), $('txMsg'));
  $('txBox').showModal();
}
$('txForm').onsubmit = e => {
  e.preventDefault();
  const f = $('txForm').elements;
  attempt($('txForm'), $('txMsg'), () => { const next = B.editTx(state, txId, { env: f.env.value, what: f.what.value, sen: parseMoney(f.amount.value), at: f.at.value.slice(0, 16) }, now()); $('txBox').close(); commit(next, 'Entry changed.'); });
};
$('txDelete').onclick = () => attempt($('txForm'), $('txMsg'), () => { const next = B.deleteTx(state, txId); $('txBox').close(); commit(next, 'Entry deleted.'); });

/* ---------- months ---------- */
function drawMonths() {
  const sum = B.summary(state, month), prev = month > state.start ? B.summary(state, D.shiftMonth(month, -1)) : null;
  const last = isNow() ? D.dayOf(now()) : D.daysIn(month), days = dailyTotals(state, month, last);
  $('mTitle').textContent = `${rm(sum.spent)} spent${isNow() ? ' so far' : ''}`;
  const top = [...sum.envelopes].filter(e => !e.saving).sort((a, b) => b.spent - a.spent)[0];
  $('mLead').textContent = !sum.spent ? `Nothing spent in ${D.monthName(month)} yet.` : `Most of it went on ${top.name}: ${rm(top.spent)}, or ${Math.round(top.spent / sum.spent * 100)}%.${prev && !isNow() ? ` You spent ${rm(Math.abs(sum.spent - prev.spent))} ${sum.spent > prev.spent ? 'more' : 'less'} than in ${D.monthName(prev.month)}.` : ''}`;
  const even = Math.round(sum.planned * last / D.daysIn(month));
  $('lineSub').textContent = !sum.planned ? 'Plan this month to compare it with your spending.' : isNow() ? (sum.spent <= even ? `You have used ${Math.round(sum.spent / sum.planned * 100)}% of the plan, and ${Math.round(last / D.daysIn(month) * 100)}% of the month has passed.` : `You are spending faster than the month: ${Math.round(sum.spent / sum.planned * 100)}% of the plan is used, and ${Math.round(last / D.daysIn(month) * 100)}% of the month has passed.`) : `The month ended ${rm(Math.abs(sum.left))} ${sum.left >= 0 ? 'under' : 'over'} the plan.`;
  lineChart($('line'), days, sum.planned, month);
  $('lineTable').innerHTML = `<table><thead><tr><th>Day</th><th class="n">Spent</th><th class="n">So far</th></tr></thead><tbody>${days.map(d => `<tr><td>${d.day}</td><td class="n">${rm(d.sen)}</td><td class="n">${rm(d.total)}</td></tr>`).join('')}</tbody></table>`;
  const max = Math.max(1, ...sum.envelopes.map(e => Math.max(e.plan, e.spent)));
  $('bars').innerHTML = sum.envelopes.filter(e => e.plan || e.spent).map(e => `<div class="barrow"><span>${esc(e.name)}</span><b>${rm(e.spent)}</b><div class="track"><i style="width:${e.spent / max * 100}%;--c:${B.COLOURS[e.colour][0]}" class="${e.colour === 'white' ? 'pale' : ''}"></i>${e.plan ? `<u style="left:${e.plan / max * 100}%"></u>` : ''}</div><small>${e.saving ? (e.left > 0 ? `${rm(e.left)} to go` : 'Goal reached') : e.left < 0 ? `${rm(-e.left)} over the plan` : `${rm(e.left)} left of ${rm(e.plan)}`}</small></div>`).join('') || '<p>No envelopes were used this month.</p>';
  const list = [];
  for (let m = thisMonth(); m >= state.start && list.length < 12; m = D.shiftMonth(m, -1)) list.push(B.summary(state, m));
  const mm = Math.max(1, ...list.map(s => s.spent));
  $('months').innerHTML = list.map(s => `<button type="button" class="mrow" data-go="${s.month}" aria-pressed="${s.month === month}"><span>${D.monthTitle(s.month)}</span><b>${rm(s.spent)}</b><i style="width:${s.spent / mm * 100}%"></i></button>`).join('');
}
$('months').onclick = e => { const b = e.target.closest('[data-go]'); if (b) { month = b.dataset.go; render(); document.querySelector(`[data-go="${month}"]`).focus({ preventScroll: true }); } };
new ResizeObserver(() => { if (route() === 'months') { const s = B.summary(state, month); lineChart($('line'), dailyTotals(state, month, isNow() ? D.dayOf(now()) : D.daysIn(month)), s.planned, month); } }).observe($('line'));

/* ---------- my budget ---------- */
function drawSettings() {
  const own = store.hasOwn(), mine = which === 'own';
  $('setLead').textContent = mine ? `This is ${state.name}’s budget. It is saved only in this browser.` : 'You are using the sample budget.';
  const startForm = `<form class="panel" id="ownForm" novalidate><h2>Start my own budget</h2><p class="sub">No account or password. Everything stays in this browser, on this device.</p>
    <label class="f"><span>Your name</span><input name="name" maxlength="30" autocomplete="off"></label><label class="f"><span>Money you have now (RM, at least 100)</span><input name="opening" inputmode="decimal" autocomplete="off" placeholder="500.00"></label>
    <p class="msg" id="ownMsg" role="alert"></p><button class="go">Start</button></form>`;
  const mineForm = `<form class="panel" id="ownForm" novalidate><h2>Name and starting amount</h2>
    <label class="f"><span>Your name</span><input name="name" maxlength="30" autocomplete="off" value="${esc(state.name)}"></label><label class="f"><span>Money you started with (RM)</span><input name="opening" inputmode="decimal" autocomplete="off" value="${plain(state.opening)}"></label>
    <p class="msg" id="ownMsg" role="alert"></p><button class="go">Save</button></form>`;
  $('settings').innerHTML = `${mine ? mineForm : own ? '<section class="panel"><h2>Your own budget</h2><p class="sub">It is still saved in this browser.</p><button type="button" class="go" data-do="own">Open my budget</button></section>' : startForm}
    <section class="panel"><h2>Sample budget</h2><p class="sub">An invented student’s money, ready to try.${mine ? ' Opening it does not change yours.' : ''}</p>
      <div class="acts">${mine ? '<button type="button" class="btn" data-do="sample">Open the sample</button>' : ''}<button type="button" class="btn" data-do="reset">Reset sample data</button></div>
      ${own ? '<h2 class="gap">Erase my budget</h2><p class="sub">Removes your envelopes and entries from this browser for good.</p><button type="button" class="btn red" data-do="erase">Erase my budget</button>' : ''}</section>
    <section class="panel wide about"><h2>About this project</h2>
      <p>Improved version, built in 2026. The original was a university group project.</p>
      <p>The original was a Java program that ran in a text window. You could register, sign in, see your balance, withdraw money and read a dated history. It had no way to record income, say what the money was for, or set a budget.</p>
      <p>This version keeps the balance, the dated history and the RM100 minimum start. It adds envelopes, monthly plans, search, charts and a CSV file. Amounts are checked, so nothing can be negative. Nothing is sent anywhere, and no real money moves.</p></section>`;
}
$('settings').addEventListener('submit', e => {
  e.preventDefault();
  const f = e.target.elements;
  attempt(e.target, $('ownMsg'), () => {
    const opening = parseMoney(f.opening.value);
    if (which === 'own') return commit(B.editOwner(state, f.name.value, opening), 'Saved.');
    const next = B.createBudget(f.name.value, opening, now());
    use('own', next); store.save('own', next); location.hash = '#/'; toast(`Welcome, ${next.name}. Your envelopes are ready to fill.`);
  });
});
function use(name, next) {
  before = null; which = name; state = next; month = thisMonth(); store.setActive(name);
  filters.reset(); filters.elements.env.value = filters.elements.month.value = 'all';
  desk = { mode: 'spend', from: next.envelopes[0].id, to: FREE };
}
$('settings').addEventListener('click', e => {
  const what = e.target.closest('[data-do]')?.dataset.do;
  if (what === 'own') { store.setActive('own'); const l = store.load(now()); use(l.which, l.state); location.hash = '#/'; }
  if (what === 'sample') { store.setActive('sample'); const l = store.load(now()); use('sample', l.state); location.hash = '#/'; }
  if (what === 'reset') ask('Reset the sample data?', 'Your changes to the sample will be replaced. Your own budget is not affected.', 'Reset sample data', () => {
    const s = store.resetSample(now()); if (which === 'sample') use('sample', s); render(); toast('The sample is back to how it started.');
  });
  if (what === 'erase') ask('Erase your budget?', 'All your envelopes and entries will be removed from this browser. This can’t be undone.', 'Erase my budget', () => {
    store.eraseOwn(); const l = store.load(now()); use('sample', l.state); render(); toast('Your budget was erased.');
  });
});
function ask(title, text, yes, done) {
  $('askTitle').textContent = title; $('askText').textContent = text; $('askYes').textContent = yes;
  $('askYes').onclick = () => { $('askBox').close(); done(); };
  $('askBox').showModal();
}

/* ---------- windows ---------- */
function closeAll() { document.querySelectorAll('dialog[open]').forEach(d => { if (d.id !== 'desk' || !wide.matches) d.close(); }); }
document.querySelectorAll('dialog').forEach(d => {
  // A press that starts and ends on the dark area outside the window closes it.
  let outside = false;
  const hit = e => { const r = d.getBoundingClientRect(); return e.target === d && (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom); };
  d.addEventListener('pointerdown', e => { outside = hit(e); });
  d.addEventListener('click', e => { if (outside && hit(e) && d.matches(':modal')) d.close(); outside = false; });
});
// Keeps the date right when the page is left open overnight.
let day = now().slice(0, 10);
document.addEventListener('visibilitychange', () => { const d = now().slice(0, 10); if (!document.hidden && d !== day) { if (month === day.slice(0, 7)) month = d.slice(0, 7); day = d; if (which === 'sample') ({ which, state } = store.load(now())); render(); } });

placeDesk();
render();

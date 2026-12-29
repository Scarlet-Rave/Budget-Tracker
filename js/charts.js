import { rm } from './money.js';
import { dayOf, daysIn, monthOf, monthName } from './dates.js';

const nice = v => { const p = 10 ** Math.floor(Math.log10(v)); return [1, 2, 2.5, 5, 10].map(k => k * p).find(k => k >= v); };

// Money spent so far, one value per day, for spending envelopes only.
export function dailyTotals(state, month, lastDay) {
  const saving = new Set(state.envelopes.filter(e => e.saving).map(e => e.id));
  const days = Array(lastDay).fill(0);
  for (const t of state.tx) if (t.type === 'out' && monthOf(t.at) === month && !saving.has(t.env)) days[dayOf(t.at) - 1] += t.sen;
  let run = 0;
  return days.map((sen, i) => ({ day: i + 1, sen, total: (run += sen) }));
}

export function lineChart(box, days, planned, month) {
  const n = daysIn(month), W = box.clientWidth, H = W < 560 ? 250 : 300;
  if (!W) return;
  const spent = days.at(-1)?.total ?? 0, top = Math.max(planned, spent, 1000);
  const step = nice(top / 3), max = Math.ceil(top / step) * step;
  const L = 52, R = 14, T = 26, B = 30;
  const X = d => L + (W - L - R) * d / n, Y = v => T + (H - T - B) * (1 - v / max);
  let grid = '';
  for (let v = 0; v <= max; v += step) grid += `<line x1="${L}" x2="${W - R}" y1="${Y(v)}" y2="${Y(v)}" class="gl"/><text x="${L - 8}" y="${Y(v) + 5}" text-anchor="end">${(v / 100).toLocaleString('en-MY')}</text>`;
  const marks = [1, 5, 10, 15, 20, 25, n].map(d => `<text x="${X(d)}" y="${H - 6}" text-anchor="middle">${d}</text>`).join('');
  const path = `M${X(0)} ${Y(0)}` + days.map(d => `L${X(d.day)} ${Y(d.total)}`).join('');
  const last = days.at(-1);
  box.innerHTML = `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${monthName(month)}: ${rm(spent)} spent by day ${last.day}, with ${rm(planned)} planned for the month.">
    ${grid}${marks}<path d="${path}L${X(last.day)} ${Y(0)}Z" class="area"/>
    ${planned ? `<line x1="${L}" x2="${W - R}" y1="${Y(planned)}" y2="${Y(planned)}" class="plan"/><text x="${L + 6}" y="${Y(planned) - 8}" class="pl">Planned ${rm(planned)}</text>` : ''}
    <path d="${path}" class="ln"/><g id="cursor"><line class="cur" y1="${T}" y2="${Y(0)}"/><circle r="5.5" class="dot"/></g></svg><div class="tip" hidden></div>`;
  const cur = box.querySelector('#cursor'), tip = box.querySelector('.tip');
  const show = (d, on) => {
    cur.querySelector('line').setAttribute('x1', X(d.day)); cur.querySelector('line').setAttribute('x2', X(d.day));
    cur.querySelector('line').style.opacity = on ? 1 : 0;
    cur.querySelector('circle').setAttribute('cx', X(d.day)); cur.querySelector('circle').setAttribute('cy', Y(d.total));
    tip.hidden = !on;
    if (on) {
      tip.innerHTML = `<b>${d.day} ${monthName(month)}</b><br>${rm(d.sen)} that day<br>${rm(d.total)} so far`;
      tip.style.left = Math.max(0, Math.min(W - tip.offsetWidth, X(d.day) + (X(d.day) > W / 2 ? -tip.offsetWidth - 12 : 12))) + 'px';
    }
  };
  show(last, false);
  box.onpointermove = box.onpointerdown = e => {
    const d = Math.round((e.clientX - box.getBoundingClientRect().left - L) / (W - L - R) * n);
    show(days[Math.max(1, Math.min(days.length, d)) - 1], true);
  };
  box.onpointerleave = () => show(last, false);
}

// Dates are local-time strings: "2026-12-18T09:30", days "2026-12-18", months "2026-12".
const LONG = ['January','February','March','April','May','June','July','August','September','October','November','December'];
const two = n => String(n).padStart(2, '0');

export const stamp = d => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}T${two(d.getHours())}:${two(d.getMinutes())}`;
export const monthOf = at => at.slice(0, 7);
export const dayOf = at => Number(at.slice(8, 10));
export const daysIn = m => new Date(Number(m.slice(0, 4)), Number(m.slice(5, 7)), 0).getDate();
export const shiftMonth = (m, by) => stamp(new Date(Number(m.slice(0, 4)), Number(m.slice(5, 7)) - 1 + by, 1)).slice(0, 7);
export const monthName = m => LONG[Number(m.slice(5, 7)) - 1];
export const monthTitle = m => `${monthName(m)} ${m.slice(0, 4)}`;
export const shortDate = at => `${dayOf(at)} ${monthName(at).slice(0, 3)}`;
export function isStamp(at) {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(at)) return false;
  const d = new Date(at);
  return !Number.isNaN(d.getTime()) && stamp(d) === at;
}

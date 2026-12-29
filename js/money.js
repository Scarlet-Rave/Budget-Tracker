// Money is always a whole number of sen, so sums are exact.
export const MAX_SEN = 99_999_999;

export function parseMoney(text) {
  const t = String(text ?? '').trim().replace(/^rm\s*/i, '');
  if (!/^(\d+|\d{1,3}(,\d{3})+)(\.\d{1,2})?$/.test(t)) return null;
  const [ringgit, sen = ''] = t.replace(/,/g, '').split('.');
  const total = Number(ringgit) * 100 + Number(sen.padEnd(2, '0'));
  return total <= MAX_SEN ? total : null;
}

export const plain = sen => (sen < 0 ? '-' : '') + Math.floor(Math.abs(sen) / 100) + '.' + String(Math.abs(sen) % 100).padStart(2, '0');

export function rm(sen) {
  const [a, b] = plain(Math.abs(sen)).split('.');
  return (sen < 0 ? '−' : '') + 'RM' + a.replace(/\B(?=(\d{3})+$)/g, ',') + '.' + b;
}

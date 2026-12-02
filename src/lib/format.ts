/** Pesos and dates for display. Amounts are stored in centavos; dates as local 'YYYY-MM-DD HH:mm'. */

const peso = new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP', minimumFractionDigits: 2 });
export const money = (centavos: number) => peso.format(centavos / 100);

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const LONG_MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

const pad = (n: number) => String(n).padStart(2, '0');

export const thisMonth = () => {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
};

export const SHORT_MONTHS = MONTHS;
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** Today as 'YYYY-MM-DD' (the phone's time zone). */
export const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

/** 'YYYY-MM' moved by `delta` months. */
export function shiftMonth(ym: string, delta: number) {
  const [y, m] = ym.split('-').map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
}

/** '2026-10-06' → 'Tue, 6 Oct' (with the year when it isn't this year). */
export function formatWeekday(day: string) {
  const [y, m, d] = day.slice(0, 10).split('-').map(Number);
  const year = y === new Date().getFullYear() ? '' : ` ${y}`;
  return `${WEEKDAYS[new Date(y, m - 1, d).getDay()]}, ${d} ${MONTHS[m - 1]}${year}`;
}

/** '2026-10-06 13:26' → '1:26 PM'. */
export function formatTime(stamp: string) {
  const [hh, mm] = stamp.slice(11, 16).split(':').map(Number);
  if (Number.isNaN(hh)) return '';
  return `${hh % 12 || 12}:${pad(mm)} ${hh < 12 ? 'AM' : 'PM'}`;
}

/** '2026-11' → 'November 2026'. */
export const formatMonth = (ym: string) => `${LONG_MONTHS[Number(ym.slice(5, 7)) - 1]} ${ym.slice(0, 4)}`;

/** '2026-12-01 14:45' → '1 Dec, 2:45 PM' (with the year when it isn't this year). */
export function formatWhen(stamp: string, withTime = true) {
  const [y, m, d] = stamp.slice(0, 10).split('-').map(Number);
  const [hh, mm] = stamp.slice(11, 16).split(':').map(Number);
  const year = y === new Date().getFullYear() ? '' : ` ${y}`;
  const day = `${d} ${MONTHS[m - 1]}${year}`;
  if (!withTime || Number.isNaN(hh)) return day;
  const h12 = hh % 12 || 12;
  return `${day}, ${h12}:${pad(mm)} ${hh < 12 ? 'AM' : 'PM'}`;
}

/** '9012345678901' → '9012 345 678901' (GCash prints it that way); other refs in groups of four. */
export function formatRef(ref: string) {
  if (/^\d{13}$/.test(ref)) return `${ref.slice(0, 4)} ${ref.slice(4, 7)} ${ref.slice(7)}`;
  return ref.replace(/(.{4})(?=.)/g, '$1 ');
}

/** '1,500.00' / '1500' / '₱1,500' → centavos, or null. */
export function parsePesos(input: string): number | null {
  const s = input.replace(/[₱,\s]|PHP/gi, '');
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return null;
  return Math.round(Number(s) * 100);
}

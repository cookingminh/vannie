import { parseISODate, toISODate } from './format';

const DOW = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];
const DOW_LONG = ['Chủ Nhật', 'Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy'];

export const todayISO = () => toISODate(new Date());

/** 'T6', 'CN'... */
export function dow(iso: string): string {
  return DOW[parseISODate(iso).getDay()];
}

/** 'Thứ Sáu, 18/12' */
export function dayLabel(iso: string): string {
  const d = parseISODate(iso);
  return `${DOW_LONG[d.getDay()]}, ${d.getDate()}/${d.getMonth() + 1}`;
}

/** '18/12' */
export function dayShort(iso: string): string {
  const d = parseISODate(iso);
  return `${d.getDate()}/${d.getMonth() + 1}`;
}

export function addDays(iso: string, n: number): string {
  const d = parseISODate(iso);
  d.setDate(d.getDate() + n);
  return toISODate(d);
}

/** Every day from start to end (inclusive). */
export function daysBetween(start: string, end: string): string[] {
  const out: string[] = [];
  for (let d = start; d <= end && out.length < 120; d = addDays(d, 1)) out.push(d);
  return out;
}

/** 'HH:MM:SS' | 'HH:MM' -> minutes since midnight. */
export function toMin(t: string | null | undefined): number | null {
  if (!t) return null;
  const [h, m] = t.split(':').map(Number);
  if (Number.isNaN(h)) return null;
  return h * 60 + (m || 0);
}

export function fromMin(m: number): string {
  const c = Math.max(0, Math.min(m, 23 * 60 + 59));
  return `${String(Math.floor(c / 60)).padStart(2, '0')}:${String(c % 60).padStart(2, '0')}`;
}

/** 'HH:MM:SS' -> 'HH:MM' */
export function hhmm(t: string | null | undefined): string {
  return t ? t.slice(0, 5) : '';
}

/** Accepts '7', '730', '7:30', '07.30' -> '07:30', or null. */
export function normalizeTime(s: string): string | null {
  const t = s.trim();
  if (!t) return null;
  let h: number;
  let m: number;
  const sep = t.match(/^(\d{1,2})[:.h ]?(\d{2})?$/);
  if (sep) {
    h = Number(sep[1]);
    m = sep[2] ? Number(sep[2]) : 0;
  } else {
    const digits = t.replace(/\D/g, '');
    if (digits.length === 3 || digits.length === 4) {
      h = Number(digits.slice(0, digits.length - 2));
      m = Number(digits.slice(-2));
    } else return null;
  }
  if (h > 23 || m > 59) return null;
  return fromMin(h * 60 + m);
}

export function nowMinutes(): number {
  const d = new Date();
  return d.getHours() * 60 + d.getMinutes();
}

/** Vietnamese month heading: 'Tháng 12, 2026'. */
export function monthLabel(year: number, month0: number): string {
  return `Tháng ${month0 + 1}, ${year}`;
}

/** "18/12 lúc 15:10" from an ISO timestamp. */
export function whenLabel(ts: string): string {
  const d = new Date(ts);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getDate()}/${d.getMonth() + 1} lúc ${p(d.getHours())}:${p(d.getMinutes())}`;
}

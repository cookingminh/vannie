import { avatarColors } from './theme';

/** 'YYYY-MM-DD' -> Date in local time (no timezone shift). */
export function parseISODate(s: string): Date {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function toISODate(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** 'DD/MM/YYYY' -> 'YYYY-MM-DD', or null if invalid. */
export function viDateToISO(s: string): string | null {
  const m = s.trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (!m) return null;
  const d = new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1]));
  if (d.getDate() !== Number(m[1]) || d.getMonth() !== Number(m[2]) - 1) return null;
  return toISODate(d);
}

export function isoToViDate(s: string | null): string {
  if (!s) return '';
  const d = parseISODate(s);
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
}

/** "18 – 21/12", "28/12 – 02/01/2027"... */
export function formatDateRange(start: string | null, end: string | null): string {
  if (!start && !end) return 'Chưa chọn ngày';
  const fmt = (d: Date, withYear: boolean) =>
    `${d.getDate()}/${d.getMonth() + 1}${withYear ? `/${d.getFullYear()}` : ''}`;
  const thisYear = new Date().getFullYear();
  if (start && !end) return `Từ ${fmt(parseISODate(start), parseISODate(start).getFullYear() !== thisYear)}`;
  if (!start && end) return `Đến ${fmt(parseISODate(end), parseISODate(end).getFullYear() !== thisYear)}`;
  const a = parseISODate(start!);
  const b = parseISODate(end!);
  const showYear = a.getFullYear() !== thisYear || b.getFullYear() !== thisYear;
  if (a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth()) {
    return `${a.getDate()} – ${fmt(b, showYear)}`;
  }
  return `${fmt(a, showYear && a.getFullYear() !== b.getFullYear())} – ${fmt(b, showYear)}`;
}

export function tripDays(start: string | null, end: string | null): number | null {
  if (!start || !end) return null;
  return Math.round((parseISODate(end).getTime() - parseISODate(start).getTime()) / 86400000) + 1;
}

export type TripPhase = 'planning' | 'ongoing' | 'done';

export function tripPhase(start: string | null, end: string | null, today = new Date()): TripPhase {
  const t = toISODate(today);
  if (start && t < start) return 'planning';
  if (end && t > end) return 'done';
  if (start && t >= start) return 'ongoing';
  return 'planning';
}

export const phaseLabel: Record<TripPhase, string> = {
  planning: 'đang lên kế hoạch',
  ongoing: 'đang đi',
  done: 'đã xong',
};

export function formatMoney(amount: number | null, currency = 'VND'): string {
  if (amount == null) return '—';
  if (currency === 'VND') return `${amount.toLocaleString('vi-VN')}đ`;
  return `${amount.toLocaleString('vi-VN')} ${currency}`;
}

/** Keep digits only: "21.700.000" -> 21700000 */
export function parseMoney(s: string): number | null {
  const digits = s.replace(/\D/g, '');
  return digits ? Number(digits) : null;
}

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  // Vietnamese names: use the given name (last word).
  return parts[parts.length - 1][0].toUpperCase();
}

export function colorFor(id: string): string {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  return avatarColors[h % avatarColors.length];
}

export const roleLabel = {
  owner: 'Trưởng nhóm',
  editor: 'Thành viên',
  viewer: 'Chỉ xem',
} as const;

export function isValidEmail(s: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s.trim());
}

/** Map Supabase errors to friendly Vietnamese messages. */
export function friendlyError(err: unknown): string {
  const msg = (err as { message?: string })?.message ?? String(err);
  if (/Invalid login credentials/i.test(msg)) return 'Email hoặc mật khẩu không đúng.';
  if (/User already registered/i.test(msg)) return 'Email này đã có tài khoản. Hãy đăng nhập.';
  if (/Password should be at least/i.test(msg)) return 'Mật khẩu cần ít nhất 6 ký tự.';
  if (/Email not confirmed/i.test(msg)) return 'Bạn cần xác nhận email trước (kiểm tra hộp thư).';
  if (/trip_invites_one_pending|duplicate key/i.test(msg)) return 'Người này đã được mời rồi.';
  if (/Failed to fetch|Network request failed/i.test(msg))
    return 'Không kết nối được máy chủ. Kiểm tra mạng hoặc cấu hình Supabase.';
  return msg;
}

/** Days from today to an ISO date (negative if in the past). */
export function daysFromToday(iso: string, today = new Date()): number {
  const t = parseISODate(toISODate(today));
  return Math.round((parseISODate(iso).getTime() - t.getTime()) / 86400000);
}

/** Short status line: "Còn 12 ngày" (12 days to go), "Ngày 2/4" (day 2 of 4), "Đã xong" (done). */
export function tripStatusLine(start: string | null, end: string | null): string {
  const phase = tripPhase(start, end);
  if (phase === 'ongoing' && start) {
    const day = -daysFromToday(start) + 1;
    const total = tripDays(start, end);
    return total ? `Ngày ${day}/${total}` : `Ngày ${day}`;
  }
  if (phase === 'done') return 'Đã xong';
  if (!start) return 'Chưa chọn ngày';
  const d = daysFromToday(start);
  if (d === 0) return 'Hôm nay khởi hành';
  if (d === 1) return 'Ngày mai khởi hành';
  return `Còn ${d} ngày`;
}

export function greeting(now = new Date()): string {
  const h = now.getHours();
  if (h < 11) return 'Chào buổi sáng';
  if (h < 14) return 'Chào buổi trưa';
  if (h < 18) return 'Chào buổi chiều';
  return 'Chào buổi tối';
}

/** Compact amount for tight spaces: 21.700.000 -> "21,7 tr", 500.000 -> "500k". */
export function formatMoneyShort(amount: number | null, currency = 'VND'): string {
  if (amount == null) return '—';
  if (currency !== 'VND') return formatMoney(amount, currency);
  const trim = (n: number) => n.toFixed(1).replace(/\.0$/, '').replace('.', ',');
  if (amount >= 1e9) return `${trim(amount / 1e9)} tỷ`;
  if (amount >= 1e6) return `${trim(amount / 1e6)} tr`;
  if (amount >= 1e3) return `${Math.round(amount / 1e3)}k`;
  return `${amount}đ`;
}

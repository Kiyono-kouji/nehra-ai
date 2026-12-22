import type { DayOfWeek, Locale } from '@/lib/types/domain';

export const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
export const TIME_24H_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;

export const DAYS_ID: DayOfWeek[] = [
  'Senin',
  'Selasa',
  'Rabu',
  'Kamis',
  'Jumat',
  'Sabtu',
  'Minggu',
];

const DAY_LABELS_EN: Record<DayOfWeek, string> = {
  Senin: 'Monday',
  Selasa: 'Tuesday',
  Rabu: 'Wednesday',
  Kamis: 'Thursday',
  Jumat: 'Friday',
  Sabtu: 'Saturday',
  Minggu: 'Sunday',
};

const MONTHS_ID = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember',
];
const MONTHS_ID_SHORT = [
  'Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun',
  'Jul', 'Agt', 'Sep', 'Okt', 'Nov', 'Des',
];
const MONTHS_EN = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];
const MONTHS_EN_SHORT = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
];

const WEEKDAY_FROM_JS_DAY: DayOfWeek[] = [
  'Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu',
];

export function dayLabel(day: DayOfWeek, locale: Locale): string {
  return locale === 'en' ? DAY_LABELS_EN[day] : day;
}

export function normalizeDayOfWeek(raw: string): DayOfWeek {
  const s = String(raw || '').trim().toLowerCase();
  if (/^(sen|mon)/.test(s)) return 'Senin';
  if (/^(sel|tue)/.test(s)) return 'Selasa';
  if (/^(rab|wed)/.test(s)) return 'Rabu';
  if (/^(kam|thu)/.test(s)) return 'Kamis';
  if (/^(jum|fri)/.test(s)) return 'Jumat';
  if (/^(sab|sat)/.test(s)) return 'Sabtu';
  if (/^(min|ahad|sun)/.test(s)) return 'Minggu';
  return 'Senin';
}

export function dayOffsetFromMonday(day: DayOfWeek): number {
  const idx = DAYS_ID.indexOf(day);
  return idx >= 0 ? idx : 0;
}

export function getWeekDates(weekStartIso: string, includeWeekend = false): { day: DayOfWeek; date: string }[] {
  const base = ISO_DATE_RE.test(weekStartIso) ? weekStartIso : '2026-11-23';
  const count = includeWeekend ? 7 : 5;
  return Array.from({ length: count }, (_, i) => ({
    day: DAYS_ID[i],
    date: addDaysIso(base, i),
  }));
}

export function normalizeTime24(raw: string): string | null {
  const s = String(raw || '').trim().toUpperCase().replace(/\./g, ':');
  const ampm = s.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/);
  if (ampm) {
    let h = Number(ampm[1]);
    const m = Number(ampm[2]);
    if (h < 1 || h > 12 || m > 59) return null;
    if (ampm[3] === 'AM') {
      if (h === 12) h = 0;
    } else if (h !== 12) {
      h += 12;
    }
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  }
  const simple = s.match(/^(\d{1,2}):(\d{1,2})$/);
  if (!simple) {
    const hourOnly = s.match(/^(\d{1,2})$/);
    if (!hourOnly) return null;
    const h = Number(hourOnly[1]);
    if (h < 0 || h > 23) return null;
    return `${String(h).padStart(2, '0')}:00`;
  }
  const h = Number(simple[1]);
  const m = Number(simple[2]);
  if (h < 0 || h > 23 || m < 0 || m > 59) return null;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function timeToMinutes(tStr: string): number | null {
  if (!tStr) return null;
  const trimmed = String(tStr).trim();
  if (!TIME_24H_RE.test(trimmed)) return null;
  const [h, m] = trimmed.split(':').map(Number);
  return h * 60 + m;
}

export function minutesToTime(totalMin: number): string {
  const clamped = Math.max(0, Math.min(23 * 60 + 59, Math.round(totalMin)));
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function addDaysIso(isoDate: string, deltaDays: number): string {
  const safe = ISO_DATE_RE.test(isoDate) ? isoDate : '2026-11-24';
  const [y, m, d] = safe.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return dt.toISOString().slice(0, 10);
}

export function getMondayOfIso(isoDate: string): string {
  const safe = ISO_DATE_RE.test(isoDate) ? isoDate : '2026-11-23';
  const [y, m, d] = safe.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  const offset = (dt.getUTCDay() + 6) % 7;
  return addDaysIso(safe, -offset);
}

export function rangesOverlap(s1: number | null, e1: number | null, s2: number | null, e2: number | null): boolean {
  if (s1 === null || e1 === null || s2 === null || e2 === null) return false;
  return s1 < e2 && s2 < e1;
}

export function formatDisplayDate(isoDate: string, locale: Locale = 'id', short = false): string {
  if (!ISO_DATE_RE.test(String(isoDate || ''))) return String(isoDate || '-');
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  const weekday = WEEKDAY_FROM_JS_DAY[dt.getUTCDay()];
  const monthNames = locale === 'en' ? (short ? MONTHS_EN_SHORT : MONTHS_EN) : (short ? MONTHS_ID_SHORT : MONTHS_ID);
  const month = monthNames[m - 1] || String(m);
  if (short) {
    return `${d} ${month} ${y}`;
  }
  return `${dayLabel(weekday, locale)}, ${d} ${month} ${y}`;
}

export function formatTimeRange(start: string, end: string): string {
  return `${start} - ${end}`;
}

export function daysBetweenIso(fromIso: string, toIso: string): number {
  const [y1, m1, d1] = (ISO_DATE_RE.test(fromIso) ? fromIso : '2026-11-24').split('-').map(Number);
  const [y2, m2, d2] = (ISO_DATE_RE.test(toIso) ? toIso : '2026-11-24').split('-').map(Number);
  const a = Date.UTC(y1, m1 - 1, d1);
  const b = Date.UTC(y2, m2 - 1, d2);
  return Math.round((b - a) / 86400000);
}

export function deriveShortCourseCode(rawCode: string | undefined, rawName: string, idx = 1): string {
  const cleanCode = String(rawCode || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 8);
  if (cleanCode.length >= 2) return cleanCode;
  const words = String(rawName || '')
    .toUpperCase()
    .replace(/[^A-Z0-9\s]/g, '')
    .split(/\s+/)
    .filter((w) => w && !['DAN', 'OF', 'THE', 'AND', 'DI', 'KE'].includes(w));
  if (words.length >= 2) {
    return words.map((w) => w[0]).join('').slice(0, 6);
  }
  if (words.length === 1) return words[0].slice(0, 6);
  return `MK${String(idx).padStart(2, '0')}`;
}

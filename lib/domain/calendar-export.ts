import { addDaysIso, ISO_DATE_RE, TIME_24H_RE } from '@/lib/domain/time';
import type {
  AcademicHoliday,
  ClassScheduleItem,
  DayOfWeek,
  DeadlineItem,
  SemesterProfile,
  StudySessionItem,
} from '@/lib/types/domain';

export const DEFAULT_CALENDAR_TZ = 'Asia/Jakarta';
export const GOOGLE_CALENDAR_IMPORT_URL = 'https://calendar.google.com/calendar/u/0/r/settings/export';

const DAY_TO_UTC_WEEKDAY: Record<DayOfWeek, number> = {
  Minggu: 0,
  Senin: 1,
  Selasa: 2,
  Rabu: 3,
  Kamis: 4,
  Jumat: 5,
  Sabtu: 6,
};

function compactDate(isoDate: string): string {
  return isoDate.replace(/-/g, '');
}

function compactTime(hhmm: string): string {
  const safe = TIME_24H_RE.test(hhmm) ? hhmm : '08:00';
  return `${safe.replace(':', '')}00`;
}

function formatGcalDateTime(isoDate: string, hhmm: string): string {
  return `${compactDate(isoDate)}T${compactTime(hhmm)}`;
}

function getUtcDayOfWeek(isoDate: string): number {
  const [y, m, d] = isoDate.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

export function getFirstClassOccurrenceDate(
  day: DayOfWeek,
  startDateIso: string,
  fallbackDateIso: string
): string {
  const targetWeekday = DAY_TO_UTC_WEEKDAY[day] ?? 1;
  if (ISO_DATE_RE.test(startDateIso)) {
    const startWeekday = getUtcDayOfWeek(startDateIso);
    const offset = (targetWeekday - startWeekday + 7) % 7;
    return addDaysIso(startDateIso, offset);
  }
  return ISO_DATE_RE.test(fallbackDateIso) ? fallbackDateIso : '2026-11-23';
}

export function resolveUntilDate(firstDateIso: string, semesterEndDateIso: string): string {
  if (ISO_DATE_RE.test(semesterEndDateIso) && semesterEndDateIso >= firstDateIso) {
    return semesterEndDateIso;
  }
  return addDaysIso(firstDateIso, 112);
}

export function buildGoogleCalendarClassUrl(
  cls: ClassScheduleItem,
  semester: Pick<SemesterProfile, 'name' | 'startDate' | 'endDate'>,
  timeZone = DEFAULT_CALENDAR_TZ
): string {
  const firstDate = getFirstClassOccurrenceDate(cls.day, semester.startDate, cls.date);
  const untilDate = resolveUntilDate(firstDate, semester.endDate);
  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: `[${cls.course_code}] ${cls.course_name}`,
    dates: `${formatGcalDateTime(firstDate, cls.start_time)}/${formatGcalDateTime(firstDate, cls.end_time)}`,
    recur: `RRULE:FREQ=WEEKLY;UNTIL=${compactDate(untilDate)}T235959Z`,
    ctz: timeZone,
    location: cls.room || '',
    details: `${cls.course_code} - ${cls.course_name} (${cls.sks} SKS)\nSemester: ${semester.name}\nNehra AI`,
  });
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

export function buildGoogleCalendarSessionUrl(
  session: StudySessionItem,
  timeZone = DEFAULT_CALENDAR_TZ
): string {
  const safeDate = ISO_DATE_RE.test(session.date) ? session.date : '2026-11-24';
  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: `[${session.course_code}] ${session.topic}`,
    dates: `${formatGcalDateTime(safeDate, session.start_time)}/${formatGcalDateTime(safeDate, session.end_time)}`,
    ctz: timeZone,
    location: session.location || '',
    details: `${session.session_id} (${session.planned_min} min)\nNehra AI`,
  });
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

function escapeIcsText(value: string): string {
  return String(value || '')
    .replace(/\\/g, '\\\\')
    .replace(/\r?\n/g, '\\n')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,');
}

function foldIcsLine(line: string): string {
  if (line.length <= 75) return line;
  const parts: string[] = [];
  let cursor = 0;
  while (cursor < line.length) {
    const chunkSize = cursor === 0 ? 75 : 74;
    const chunk = line.slice(cursor, cursor + chunkSize);
    parts.push(cursor === 0 ? chunk : ` ${chunk}`);
    cursor += chunkSize;
  }
  return parts.join('\r\n');
}

function formatUtcStamp(date = new Date()): string {
  const y = date.getUTCFullYear();
  const mo = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  const h = String(date.getUTCHours()).padStart(2, '0');
  const mi = String(date.getUTCMinutes()).padStart(2, '0');
  const s = String(date.getUTCSeconds()).padStart(2, '0');
  return `${y}${mo}${d}T${h}${mi}${s}Z`;
}

function collectHolidayDatesForWeekday(
  holidays: AcademicHoliday[],
  day: DayOfWeek,
  firstDate: string,
  untilDate: string
): string[] {
  const targetWeekday = DAY_TO_UTC_WEEKDAY[day] ?? 1;
  const matched = new Set<string>();
  for (const h of holidays) {
    if (h.kind !== 'holiday' || !ISO_DATE_RE.test(h.date)) continue;
    const rangeEnd = h.endDate && ISO_DATE_RE.test(h.endDate) && h.endDate >= h.date ? h.endDate : h.date;
    let cursor = h.date;
    let steps = 0;
    while (cursor <= rangeEnd && steps < 60) {
      if (cursor >= firstDate && cursor <= untilDate && getUtcDayOfWeek(cursor) === targetWeekday) {
        matched.add(cursor);
      }
      cursor = addDaysIso(cursor, 1);
      steps += 1;
    }
  }
  return Array.from(matched).sort();
}

function sanitizeUidToken(raw: string): string {
  return String(raw || 'item')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'item';
}

export function buildIcsFilename(semesterName: string): string {
  const slug = sanitizeUidToken(semesterName);
  return `nehra-schedule-${slug}.ics`;
}

export interface SemesterIcsOptions {
  includeClasses?: boolean;
  includeStudySessions?: boolean;
  includeDeadlines?: boolean;
  timeZone?: string;
}

export function buildSemesterIcs(
  semester: SemesterProfile,
  options: SemesterIcsOptions = {}
): string {
  const {
    includeClasses = true,
    includeStudySessions = false,
    includeDeadlines = false,
    timeZone = DEFAULT_CALENDAR_TZ,
  } = options;

  const dtStamp = formatUtcStamp();
  const semToken = sanitizeUidToken(semester.id || semester.name);
  const holidays = semester.data.calendar?.holidays || [];
  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Nehra AI//Academic Schedule//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${escapeIcsText(`Nehra AI - ${semester.name}`)}`,
    `X-WR-TIMEZONE:${timeZone}`,
  ];

  if (timeZone === DEFAULT_CALENDAR_TZ) {
    lines.push(
      'BEGIN:VTIMEZONE',
      'TZID:Asia/Jakarta',
      'BEGIN:STANDARD',
      'DTSTART:19700101T000000',
      'TZOFFSETFROM:+0700',
      'TZOFFSETTO:+0700',
      'TZNAME:WIB',
      'END:STANDARD',
      'END:VTIMEZONE'
    );
  }

  if (includeClasses) {
    semester.data.schedule.forEach((cls: ClassScheduleItem, idx: number) => {
      const firstDate = getFirstClassOccurrenceDate(cls.day, semester.startDate, cls.date);
      const untilDate = resolveUntilDate(firstDate, semester.endDate);
      const exDates = collectHolidayDatesForWeekday(holidays, cls.day, firstDate, untilDate);
      lines.push(
        'BEGIN:VEVENT',
        `UID:${semToken}-cls-${sanitizeUidToken(cls.id)}-${idx}@nehra.ai`,
        `DTSTAMP:${dtStamp}`,
        `DTSTART;TZID=${timeZone}:${formatGcalDateTime(firstDate, cls.start_time)}`,
        `DTEND;TZID=${timeZone}:${formatGcalDateTime(firstDate, cls.end_time)}`,
        `RRULE:FREQ=WEEKLY;UNTIL=${compactDate(untilDate)}T235959Z`
      );
      if (exDates.length > 0) {
        lines.push(
          `EXDATE;TZID=${timeZone}:${exDates.map((d) => formatGcalDateTime(d, cls.start_time)).join(',')}`
        );
      }
      lines.push(
        `SUMMARY:${escapeIcsText(`[${cls.course_code}] ${cls.course_name}`)}`,
        `LOCATION:${escapeIcsText(cls.room || '')}`,
        `DESCRIPTION:${escapeIcsText(`${cls.course_code} - ${cls.course_name} (${cls.sks} SKS)\nSemester: ${semester.name}\nNehra AI`)}`,
        'END:VEVENT'
      );
    });
  }

  if (includeStudySessions) {
    semester.data.studyPlan.forEach((session: StudySessionItem, idx: number) => {
      const safeDate = ISO_DATE_RE.test(session.date) ? session.date : semester.today;
      lines.push(
        'BEGIN:VEVENT',
        `UID:${semToken}-study-${sanitizeUidToken(session._uid || session.session_id)}-${idx}@nehra.ai`,
        `DTSTAMP:${dtStamp}`,
        `DTSTART;TZID=${timeZone}:${formatGcalDateTime(safeDate, session.start_time)}`,
        `DTEND;TZID=${timeZone}:${formatGcalDateTime(safeDate, session.end_time)}`,
        `SUMMARY:${escapeIcsText(`[${session.course_code}] ${session.topic}`)}`,
        `LOCATION:${escapeIcsText(session.location || '')}`,
        `DESCRIPTION:${escapeIcsText(`${session.session_id} (${session.planned_min} min)\nSemester: ${semester.name}\nNehra AI`)}`,
        'END:VEVENT'
      );
    });
  }

  if (includeDeadlines) {
    semester.data.deadlines.forEach((dl: DeadlineItem, idx: number) => {
      if (!ISO_DATE_RE.test(dl.due_date)) return;
      const nextDate = addDaysIso(dl.due_date, 1);
      lines.push(
        'BEGIN:VEVENT',
        `UID:${semToken}-dl-${sanitizeUidToken(dl.id)}-${idx}@nehra.ai`,
        `DTSTAMP:${dtStamp}`,
        `DTSTART;VALUE=DATE:${compactDate(dl.due_date)}`,
        `DTEND;VALUE=DATE:${compactDate(nextDate)}`,
        `SUMMARY:${escapeIcsText(`[${dl.course_code}] ${dl.title}`)}`,
        `DESCRIPTION:${escapeIcsText(`${dl.type} (${dl.priority})\nSemester: ${semester.name}\nNehra AI`)}`,
        'END:VEVENT'
      );
    });
  }

  lines.push('END:VCALENDAR');
  return `${lines.map(foldIcsLine).join('\r\n')}\r\n`;
}

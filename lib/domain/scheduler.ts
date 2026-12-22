import type {
  AcademicCalendarData,
  ClassScheduleItem,
  LearnedRule,
  SemesterData,
  StudySessionItem,
} from '@/lib/types/domain';
import { addDaysIso, ISO_DATE_RE, minutesToTime, normalizeDayOfWeek, rangesOverlap, timeToMinutes } from './time';

export interface FreeSlot {
  date: string;
  start_time: string;
  end_time: string;
  duration_min: number;
}

export function isHolidayDate(isoDate: string, calendar: AcademicCalendarData | null): boolean {
  if (!calendar?.holidays?.length) return false;
  return calendar.holidays.some((h) => {
    if (h.kind !== 'holiday') return false;
    if (h.endDate) return isoDate >= h.date && isoDate <= h.endDate;
    return isoDate === h.date;
  });
}

function getBlockedRuleWindow(isoDate: string, activeRules: LearnedRule[]): {
  skipDay: boolean;
  minStart: number;
  maxEnd: number;
} {
  let skipDay = false;
  let minStart = 420; // 07:00
  let maxEnd = 1260; // 21:00

  const combined = activeRules
    .filter((r) => r.enabled)
    .map((r) => r.text.toLowerCase())
    .join(' | ');

  if (/hindari\s+pagi|no\s+morning|avoid\s+morning/.test(combined)) {
    minStart = Math.max(minStart, 780); // 13:00
  }
  if (/hindari\s+malam|no\s+night|avoid\s+night|no\s+evening/.test(combined)) {
    maxEnd = Math.min(maxEnd, 1080); // 18:00
  }
  if (/sore|afternoon|malam|evening/.test(combined) && /lebih\s+suka|prefer/.test(combined)) {
    minStart = Math.max(minStart, 840); // 14:00
  }

  const [y, m, d] = (ISO_DATE_RE.test(isoDate) ? isoDate : '2026-11-24').split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  const dayNames = ['minggu', 'senin', 'selasa', 'rabu', 'kamis', 'jumat', 'sabtu'];
  const currentDay = dayNames[dt.getUTCDay()];
  if (
    new RegExp(`(hindari|jangan|avoid|skip)\\s+(hari\\s+)?${currentDay}`).test(combined)
  ) {
    skipDay = true;
  }

  return { skipDay, minStart, maxEnd };
}

export function findSlotOnDate(
  data: SemesterData,
  durationMin: number,
  targetDate: string,
  preferredStartTime?: string,
  activeRules: LearnedRule[] = []
): { slot: FreeSlot | null; reason?: 'holiday' | 'daily_cap' | 'time_conflict' | 'no_slot' } {
  if (!ISO_DATE_RE.test(targetDate)) return { slot: null, reason: 'no_slot' };
  if (isHolidayDate(targetDate, data.calendar)) return { slot: null, reason: 'holiday' };

  const safeDur = Math.max(10, Math.min(Math.round(durationMin), 120));
  const occupied: { s: number; e: number }[] = [];
  let dayPlanned = 0;

  data.schedule.forEach((c) => {
    if (c.date !== targetDate) return;
    const s = timeToMinutes(c.start_time);
    const e = timeToMinutes(c.end_time);
    if (s !== null && e !== null) occupied.push({ s, e });
  });

  data.studyPlan.forEach((sp) => {
    if (sp.date !== targetDate) return;
    const s = timeToMinutes(sp.start_time);
    const e = timeToMinutes(sp.end_time);
    if (s !== null && e !== null) occupied.push({ s, e });
    dayPlanned += Number(sp.planned_min) || 0;
  });

  if (dayPlanned + safeDur > 240) {
    return { slot: null, reason: 'daily_cap' };
  }

  if (preferredStartTime) {
    const prefStart = timeToMinutes(preferredStartTime);
    if (prefStart === null || prefStart < 420 || prefStart + safeDur > 1260) {
      return { slot: null, reason: 'time_conflict' };
    }
    const clash = occupied.some((b) => rangesOverlap(prefStart, prefStart + safeDur, b.s, b.e));
    if (clash) {
      return { slot: null, reason: 'time_conflict' };
    }
    return {
      slot: {
        date: targetDate,
        start_time: minutesToTime(prefStart),
        end_time: minutesToTime(prefStart + safeDur),
        duration_min: safeDur,
      },
    };
  }

  for (const enforceRules of [true, false]) {
    const ruleWin = enforceRules
      ? getBlockedRuleWindow(targetDate, activeRules)
      : { skipDay: false, minStart: 420, maxEnd: 1260 };
    if (ruleWin.skipDay) continue;

    for (let t = ruleWin.minStart; t + safeDur <= ruleWin.maxEnd; t += 30) {
      const clash = occupied.some((b) => rangesOverlap(t, t + safeDur, b.s, b.e));
      if (!clash) {
        return {
          slot: {
            date: targetDate,
            start_time: minutesToTime(t),
            end_time: minutesToTime(t + safeDur),
            duration_min: safeDur,
          },
        };
      }
    }
  }

  return { slot: null, reason: 'no_slot' };
}

export function findNextFreeSlot(
  data: SemesterData,
  durationMin: number,
  startFromDate = '2026-11-24',
  activeRules: LearnedRule[] = []
): FreeSlot | null {
  const safeDur = Math.max(10, Math.min(Math.round(durationMin), 120));
  const occupied: Record<string, { s: number; e: number }[]> = {};
  const dailyTotal: Record<string, number> = {};

  data.schedule.forEach((c) => {
    const s = timeToMinutes(c.start_time);
    const e = timeToMinutes(c.end_time);
    if (s === null || e === null) return;
    if (!occupied[c.date]) occupied[c.date] = [];
    occupied[c.date].push({ s, e });
  });

  data.studyPlan.forEach((sp) => {
    const s = timeToMinutes(sp.start_time);
    const e = timeToMinutes(sp.end_time);
    if (s === null || e === null) return;
    if (!occupied[sp.date]) occupied[sp.date] = [];
    occupied[sp.date].push({ s, e });
    dailyTotal[sp.date] = (dailyTotal[sp.date] || 0) + (Number(sp.planned_min) || 0);
  });

  const baseDate = ISO_DATE_RE.test(startFromDate) ? startFromDate : '2026-11-24';

  // First pass: respect learned rules & holidays
  for (const enforceRules of [true, false]) {
    for (let offset = 1; offset <= 21; offset++) {
      const candDate = addDaysIso(baseDate, offset);
      if (isHolidayDate(candDate, data.calendar)) continue;
      if ((dailyTotal[candDate] || 0) + safeDur > 240) continue;

      const ruleWin = enforceRules
        ? getBlockedRuleWindow(candDate, activeRules)
        : { skipDay: false, minStart: 420, maxEnd: 1260 };
      if (ruleWin.skipDay) continue;

      for (let t = ruleWin.minStart; t + safeDur <= ruleWin.maxEnd; t += 30) {
        const clash = (occupied[candDate] || []).some((b) =>
          rangesOverlap(t, t + safeDur, b.s, b.e)
        );
        if (!clash) {
          return {
            date: candDate,
            start_time: minutesToTime(t),
            end_time: minutesToTime(t + safeDur),
            duration_min: safeDur,
          };
        }
      }
    }
  }
  return null;
}

export function getNextSessionId(studyPlan: StudySessionItem[]): string {
  let maxNum = 0;
  studyPlan.forEach((s) => {
    const m = String(s.session_code || s.session_id || '').match(/^S(\d+)$/i);
    if (m) maxNum = Math.max(maxNum, Number(m[1]));
  });
  return `S${String(maxNum + 1).padStart(3, '0')}`;
}

export function buildReplacementSession(
  data: SemesterData,
  original: StudySessionItem,
  minutesToReschedule: number,
  activeRules: LearnedRule[] = []
): { updatedOriginal: StudySessionItem; replacement: StudySessionItem } | null {
  const slot = findNextFreeSlot(data, minutesToReschedule, original.date, activeRules);
  if (!slot) return null;

  const newId = getNextSessionId(data.studyPlan);
  const newUid = `rep_${Date.now()}_${newId}`;
  const cleanTopic = original.topic.replace(/^Sesi Pengganti\s+/i, '');

  const replacement: StudySessionItem = {
    _uid: newUid,
    session_id: newId,
    course_code: original.course_code,
    topic: `Sesi Pengganti ${cleanTopic}`,
    date: slot.date,
    start_time: slot.start_time,
    end_time: slot.end_time,
    planned_min: slot.duration_min,
    actual_min: 0,
    remaining_min: slot.duration_min,
    status: 'pending',
    change: 'rescheduled',
    location: original.location,
    origin_session_id: original.session_id,
    rescheduled_to: null,
  };

  const updatedOriginal: StudySessionItem = {
    ...original,
    rescheduled_to: {
      session_id: newId,
      uid: newUid,
      date: slot.date,
      start_time: slot.start_time,
      end_time: slot.end_time,
      duration_min: slot.duration_min,
    },
  };

  return { updatedOriginal, replacement };
}

export function detectScheduleConflicts(classes: ClassScheduleItem[]): string[] {
  const conflicts: string[] = [];
  for (let i = 0; i < classes.length; i++) {
    for (let j = i + 1; j < classes.length; j++) {
      const a = classes[i];
      const b = classes[j];
      const sameDay = a.date === b.date || normalizeDayOfWeek(a.day) === normalizeDayOfWeek(b.day);
      if (!sameDay) continue;
      const sa = timeToMinutes(a.start_time);
      const ea = timeToMinutes(a.end_time);
      const sb = timeToMinutes(b.start_time);
      const eb = timeToMinutes(b.end_time);
      if (rangesOverlap(sa, ea, sb, eb)) {
        conflicts.push(
          `${a.course_code} (${a.day} ${a.start_time}-${a.end_time}) vs ${b.course_code} (${b.start_time}-${b.end_time})`
        );
      }
    }
  }
  return conflicts;
}

export function generateWeeklySessionsFromCourses(
  data: SemesterData,
  weekStart: string,
  activeRules: LearnedRule[] = []
): StudySessionItem[] {
  const working: SemesterData = {
    ...data,
    studyPlan: [...data.studyPlan],
  };
  const created: StudySessionItem[] = [];
  const startBase = addDaysIso(weekStart, -1);

  data.courses.forEach((course) => {
    const duration = course.sks >= 3 ? 90 : 60;
    const topicTitle = course.rps_topics?.[0]?.topic
      ? `Tinjauan ${course.rps_topics[0].topic}`
      : `Pendalaman ${course.course_name}`;
    const slot = findNextFreeSlot(working, duration, startBase, activeRules);
    if (!slot) return;

    const id = getNextSessionId(working.studyPlan);
    const session: StudySessionItem = {
      _uid: `gen_${Date.now()}_${id}_${Math.random().toString(36).slice(2, 5)}`,
      session_id: id,
      course_code: course.course_code,
      topic: topicTitle,
      date: slot.date,
      start_time: slot.start_time,
      end_time: slot.end_time,
      planned_min: slot.duration_min,
      actual_min: 0,
      remaining_min: slot.duration_min,
      status: 'pending',
      change: 'added',
      location: 'Rumah',
    };
    working.studyPlan.push(session);
    created.push(session);
  });

  return created;
}

// Helper type alias so accidental references work
declare module '@/lib/types/domain' {
  interface StudySessionItem {
    session_code?: string;
  }
}

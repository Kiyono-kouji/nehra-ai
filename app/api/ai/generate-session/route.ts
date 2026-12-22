import { NextResponse } from 'next/server';
import { z } from 'zod';
import { findNextFreeSlot, findSlotOnDate, getNextSessionId } from '@/lib/domain/scheduler';
import { requireApiAuth } from '@/lib/supabase/repository';
import type { LearnedRule, SemesterData, StudySessionItem } from '@/lib/types/domain';

const GenerateSessionSchema = z.object({
  data: z.any(),
  today: z.string().optional().default('2026-11-24'),
  activeLocation: z.string().optional().default('Rumah'),
  learnedRules: z.array(z.any()).optional().default([]),
  courseCode: z.string().trim().max(24).optional(),
  durationMin: z.number().int().min(30).max(120).optional(),
  preferredDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  preferredStartTime: z.string().regex(/^\d{2}:\d{2}$/).optional(),
  topic: z.string().trim().max(180).optional(),
});

export async function POST(request: Request) {
  const auth = await requireApiAuth();
  if (!auth) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  try {
    const body = await request.json().catch(() => null);
    const parsed = GenerateSessionSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: 'Invalid session generator payload.' }, { status: 400 });
    }

    const data = parsed.data.data as SemesterData;
    const learnedRules = parsed.data.learnedRules as LearnedRule[];

    const availableMap = new Map<string, { course_code: string; course_name: string; sks: number; rps_topics?: { week: number; topic: string }[] }>();
    for (const c of data?.courses || []) {
      availableMap.set(c.course_code.toUpperCase(), c);
    }
    for (const s of data?.schedule || []) {
      const code = s.course_code.toUpperCase();
      if (!availableMap.has(code)) {
        availableMap.set(code, {
          course_code: s.course_code,
          course_name: s.course_name || s.course_code,
          sks: s.sks || 2,
        });
      }
    }
    const availableCourses = Array.from(availableMap.values());

    if (!availableCourses.length) {
      return NextResponse.json(
        { error: 'Add at least one course in Semester Setup first.' },
        { status: 400 }
      );
    }

    const requestedCode = parsed.data.courseCode?.toUpperCase();
    const isManualCourse = Boolean(requestedCode && requestedCode !== 'AUTO');

    const nearestDl = [...(data.deadlines || [])]
      .filter((d) => !d.completed && (!isManualCourse || d.course_code.toUpperCase() === requestedCode))
      .sort((a, b) => a.due_date.localeCompare(b.due_date))[0];

    const targetCourse =
      (isManualCourse ? availableMap.get(requestedCode!) : undefined) ||
      (nearestDl && availableMap.get(nearestDl.course_code.toUpperCase())) ||
      [...availableCourses].sort((a, b) => b.sks - a.sks)[0];

    const duration = parsed.data.durationMin ?? (targetCourse.sks >= 3 ? 90 : 60);
    let slot = null;
    if (parsed.data.preferredDate) {
      const exact = findSlotOnDate(
        data,
        duration,
        parsed.data.preferredDate,
        parsed.data.preferredStartTime,
        learnedRules
      );
      if (!exact.slot) {
        const errorMap: Record<string, string> = {
          holiday: 'Tanggal yang dipilih adalah hari libur akademik.',
          daily_cap: 'Batas maksimal 240 menit belajar per hari sudah tercapai pada tanggal tersebut.',
          time_conflict: 'Jam yang dipilih bentrok dengan kelas atau sesi lain (atau di luar 07:00-21:00).',
          no_slot: 'Tidak ada slot kosong pada tanggal tersebut.',
        };
        return NextResponse.json(
          { error: errorMap[exact.reason || 'no_slot'] },
          { status: 409 }
        );
      }
      slot = exact.slot;
    } else {
      slot = findNextFreeSlot(data, duration, parsed.data.today, learnedRules);
      if (!slot) {
        return NextResponse.json(
          { error: 'No conflict-free slot found in the next 21 days.' },
          { status: 409 }
        );
      }
    }

    const firstTopic = targetCourse.rps_topics?.[0]?.topic;
    const sessionTopic =
      parsed.data.topic?.trim() ||
      (nearestDl
        ? `Persiapan ${nearestDl.title}`
        : firstTopic
          ? `${firstTopic}`
          : `Pendalaman ${targetCourse.course_name}`);

    const sessionId = getNextSessionId(data.studyPlan || []);
    const session: StudySessionItem = {
      _uid: `gen_${Date.now()}_${sessionId}`,
      session_id: sessionId,
      course_code: targetCourse.course_code,
      topic: sessionTopic,
      date: slot.date,
      start_time: slot.start_time,
      end_time: slot.end_time,
      planned_min: slot.duration_min,
      actual_min: 0,
      remaining_min: slot.duration_min,
      status: 'pending',
      change: 'added',
      location: parsed.data.activeLocation || 'Rumah',
    };

    return NextResponse.json({ session });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to generate study session.' },
      { status: 500 }
    );
  }
}

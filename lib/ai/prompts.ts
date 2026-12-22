import 'server-only';
import type { LearnedRule, Locale, MemoryNote, SemesterData } from '@/lib/types/domain';
import { sanitizeForAi } from '@/lib/domain/privacy';

export function buildSemesterContextJson(
  data: SemesterData,
  today: string,
  aliasId: string
): string {
  const payload = {
    today,
    user: { user_id: aliasId, privacy_protected: true },
    courses: data.courses.map((c) => ({
      code: c.course_code,
      name: c.course_name,
      sks: c.sks,
      exam_date: c.exam_date || null,
      topics_count: c.rps_topics?.length || 0,
    })),
    calendar: data.calendar
      ? {
          semester: data.calendar.semesterName,
          start: data.calendar.startDate,
          end: data.calendar.endDate,
          uts: data.calendar.utsRange || null,
          uas: data.calendar.uasRange || null,
          holidays: data.calendar.holidays,
        }
      : null,
    schedule: data.schedule.map((s) => ({
      code: s.course_code,
      day: s.day,
      date: s.date,
      start: s.start_time,
      end: s.end_time,
      room: s.room,
    })),
    study_plan: data.studyPlan.map((sp) => ({
      id: sp.session_id,
      code: sp.course_code,
      topic: sp.topic,
      date: sp.date,
      start: sp.start_time,
      end: sp.end_time,
      planned_min: sp.planned_min,
      actual_min: sp.actual_min,
      remaining_min: sp.remaining_min,
      status: sp.status,
      location: sp.location,
    })),
    deadlines: data.deadlines.map((d) => ({
      code: d.course_code,
      type: d.type,
      title: d.title,
      due_date: d.due_date,
      priority: d.priority,
      completed: Boolean(d.completed),
    })),
    materials: data.materials.map((m) => ({
      code: m.course_code,
      filename: m.filename,
      format: m.format,
      sections: m.sections,
    })),
  };

  return sanitizeForAi(JSON.stringify(payload), aliasId).sanitized;
}

export function buildAssistantSystemPrompt(params: {
  locale: Locale;
  memories: MemoryNote[];
  learnedRules: LearnedRule[];
  pastSummary: string;
}): string {
  const langRule =
    params.locale === 'en'
      ? 'Respond clearly in concise natural English.'
      : 'Jawab dengan jelas dalam Bahasa Indonesia alami yang ringkas.';

  const memBlock = params.memories.length
    ? params.memories.map((m) => `- ${m.text}`).join('\n')
    : '- (none)';

  const rulesBlock = params.learnedRules.filter((r) => r.enabled).length
    ? params.learnedRules
        .filter((r) => r.enabled)
        .map((r) => `- [${r.category}] ${r.text}`)
        .join('\n')
    : '- (none)';

  return [
    'You are Nehra AI, a focused university study scheduling assistant.',
    langRule,
    'Never use em dash characters (use comma, colon, or period). Never use decorative emoji.',
    'Respect scheduling constraints: study hours 07:00 to 21:00, session duration 45 to 120 minutes, max 240 minutes per day, no overlaps with classes or existing sessions, and avoid academic calendar holidays.',
    'Active student memory notes:',
    memBlock,
    'Active adaptive learned rules from prior student feedback:',
    rulesBlock,
    params.pastSummary ? `Relevant past conversation highlights:\n${params.pastSummary}` : '',
    'Always return valid JSON matching the schema: { reply, offTopic, proposedActions, memoryNote, feedbackEval }. Only set memoryNote when the student states a new concrete study preference to remember; otherwise set memoryNote to null (never write "none" or "no preferences").',
  ]
    .filter(Boolean)
    .join('\n\n');
}

export const OFF_TOPIC_RE =
  /\b(resep|masak|gosip|selebriti|bola|sepak\s*bola|fifa|mlbb|valorant|genshin|film|bioskop|drama|saham|crypto|bitcoin|judi|pacar|curhat\s+cinta|zodiak|ramalan|weather|cuaca|recipe|celebrity|football|movie|stock\s+tip|lottery)\b/i;

export const STUDY_TOPIC_RE =
  /\b(kuliah|belajar|jadwal|sesi|ujian|uts|uas|tugas|tenggat|deadline|rps|silabus|kalender|sks|materi|ringkas|rangkum|kelas|kampus|dosen|proyek|fokus|prioritas|memori|ingat|aturan|feedback|masukan|study|schedule|exam|class|course|syllabus|calendar|summary|session|plan|reschedule|deadline|campus|memory|recall|rule|slot|libur|holiday|ruang|room)\b/i;

export const FEEDBACK_CUE_RE =
  /(masukan|feedback|perbaik\w*|koreksi|kurang\s+(tepat|jelas|singkat|lengkap)|terlalu\s+(panjang|singkat|rumit)|harusnya|seharusnya|lain\s+kali|lebih\s+baik|jangan\s+(kasih|jadwalkan|pakai|buat)|ringkas\s+aja|avoid\s+morning|no\s+morning|prefer\s+evening|too\s+long|next\s+time|better\s+if)/i;

export const YES_CONFIRM_RE =
  /^\s*(iya+|ya+|yes|boleh|oke?|ok|sip|setuju|gas|lanjut(kan)?|buat(kan)?|confirm|apply)(\s+(dong|deh|ya|aja|saja|buatkan|buat|lanjut|boleh|please))?[\s.!]*$/i;

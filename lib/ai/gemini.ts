import 'server-only';
import { GoogleGenAI, Type } from '@google/genai';
import { isGeminiConfigured } from '@/lib/config/env';
import { MODEL_PRICES } from '@/lib/config/plans';
import { isUnsafeLearnedRule, sanitizeForAi } from '@/lib/domain/privacy';
import { detectScheduleConflicts, findNextFreeSlot } from '@/lib/domain/scheduler';
import {
  addDaysIso,
  dayOffsetFromMonday,
  deriveShortCourseCode,
  ISO_DATE_RE,
  normalizeDayOfWeek,
  normalizeTime24,
  timeToMinutes,
} from '@/lib/domain/time';
import { runDeterministicValidation } from '@/lib/domain/validator';
import type {
  AcademicHoliday,
  CalendarExtractionResult,
  CalendarSemesterOption,
  ChatMessage,
  ClassScheduleItem,
  CourseItem,
  CurriculumSemesterGroup,
  DeadlineItem,
  FeedbackEvaluation,
  LearnedRule,
  LlmVerdict,
  Locale,
  MaterialItem,
  MemoryNote,
  ProposedAction,
  RagRetrievalMeta,
  RagRetrievalPreference,
  RpsExtractionResult,
  ScheduleExtractionResult,
  SemesterData,
  TokenUsage,
} from '@/lib/types/domain';

const ZERO_TOKENS: TokenUsage = { inputTokens: 0, outputTokens: 0, totalTokens: 0 };

function resolveTokenUsage(
  raw: { inputTokens?: number; outputTokens?: number } | null | undefined,
  promptText: string,
  responseText: string
): TokenUsage {
  const estIn = Math.max(1, Math.ceil((promptText || '').length / 4));
  const estOut = Math.max(1, Math.ceil((responseText || '').length / 4));
  const inputTokens = raw?.inputTokens && raw.inputTokens > 0 ? Math.round(raw.inputTokens) : estIn;
  const outputTokens = raw?.outputTokens && raw.outputTokens > 0 ? Math.round(raw.outputTokens) : estOut;
  return { inputTokens, outputTokens, totalTokens: inputTokens + outputTokens };
}

function extractGeminiMetadataUsage(
  meta:
    | {
        promptTokenCount?: number;
        candidatesTokenCount?: number;
        thoughtsTokenCount?: number;
      }
    | undefined,
  promptText: string,
  responseText: string
): TokenUsage {
  const inTok = Number(meta?.promptTokenCount || 0);
  const outTok = Number(meta?.candidatesTokenCount || 0) + Number(meta?.thoughtsTokenCount || 0);
  return resolveTokenUsage({ inputTokens: inTok, outputTokens: outTok }, promptText, responseText);
}
import { extractPdfTextFromBase64, selectCurriculumRelevantText } from './pdf';
import { retrieveMaterialContext } from './rag-engine';
import {
  buildAssistantSystemPrompt,
  buildSemesterContextJson,
  FEEDBACK_CUE_RE,
  OFF_TOPIC_RE,
  STUDY_TOPIC_RE,
} from './prompts';
import {
  callGeminiText,
  callGroqChat,
  callOpenRouterChat,
  callTextWithFallback,
  safeParseJson,
} from './providers';

function getGeminiClient(): GoogleGenAI | null {
  if (!isGeminiConfigured()) return null;
  return new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY!.trim() });
}

export interface FileInputPayload {
  filename: string;
  mimeType: string;
  base64Data?: string;
  textContent?: string;
}

// =========================================================================
// 1. RPS EXTRACTION
// =========================================================================
function simulateRpsExtraction(rawText: string, filename: string): RpsExtractionResult {
  const courses: CourseItem[] = [];
  const deadlines: DeadlineItem[] = [];
  const materialDrafts: MaterialItem[] = [];

  const blocks = rawText.split(/\n(?=\d+\.\s*Kode\s*MK|Kode\s*MK)/i).filter((b) => b.trim());
  blocks.forEach((block, idx) => {
    const codeMatch = block.match(/Kode\s*(?:MK)?\s*[:=-]?\s*([A-Z0-9]{2,10})/i);
    const nameMatch = block.match(/Nama\s*[:=-]?\s*([^|\n]+)/i);
    const sksMatch = block.match(/SKS\s*[:=-]?\s*(\d+)/i);
    const lecturerMatch = block.match(/Dosen\s*[:=-]?\s*([^|\n]+)/i);
    const examMatch = block.match(/(?:UAS|Ujian)\s*[:=-]?\s*(\d{4}-\d{2}-\d{2})/i);

    if (!codeMatch && !nameMatch) return;
    const courseName = (nameMatch?.[1] || codeMatch?.[1] || `Mata Kuliah ${idx + 1}`).trim();
    const courseCode = deriveShortCourseCode(codeMatch?.[1], courseName, idx + 1);
    const sks = Math.max(1, Math.min(6, Number(sksMatch?.[1] || 2)));

    const topics: { week: number; topic: string }[] = [];
    const topicLines = block.matchAll(/(?:Minggu|Week|Pertemuan)\s*(\d+)\s*[:=-]\s*([^\n]+)/gi);
    for (const m of topicLines) {
      topics.push({ week: Number(m[1]), topic: m[2].trim() });
    }

    const examDate = examMatch?.[1] || null;
    courses.push({
      course_code: courseCode,
      course_name: courseName,
      sks,
      lecturer: lecturerMatch?.[1]?.trim() || '',
      exam_date: examDate,
      rps_topics: topics,
    });

    if (examDate && ISO_DATE_RE.test(examDate)) {
      deadlines.push({
        id: `RPS_DL_${courseCode}_${Date.now()}_${idx}`,
        course_code: courseCode,
        sks,
        type: 'Ujian',
        title: `UAS ${courseName}`,
        due_date: examDate,
        priority: sks >= 3 ? 'high' : 'medium',
        completed: false,
      });
    }

    if (topics.length > 0) {
      materialDrafts.push({
        id: `RPS_MAT_${courseCode}_${Date.now()}_${idx}`,
        course_code: courseCode,
        filename: `${courseCode}_RPS_${filename.replace(/\s+/g, '_')}`,
        format: 'RPS',
        sections: topics.length,
        location_ref: `Minggu 1 sampai ${topics.length}`,
        content: topics.map((t) => `Minggu ${t.week}: ${t.topic}`).join('\n'),
      });
    }
  });

  if (courses.length === 0) {
    const guessedCode = deriveShortCourseCode('', filename.replace(/\.[^.]+$/, ''), 1);
    courses.push({
      course_code: guessedCode,
      course_name: filename.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ') || 'Mata Kuliah Baru',
      sks: 2,
      exam_date: null,
      rps_topics: [{ week: 1, topic: 'Ringkasan awal dari dokumen RPS' }],
    });
    materialDrafts.push({
      id: `RPS_MAT_${Date.now()}`,
      course_code: guessedCode,
      filename,
      format: 'RPS',
      sections: 1,
      location_ref: 'Dokumen RPS',
      content: rawText.slice(0, 1500) || 'Dokumen RPS telah diunggah.',
    });
  }

  return {
    documentKind: 'rps',
    courses,
    deadlines,
    materialDrafts,
    requiresSemesterConfirmation: false,
    summary: `Diekstrak ${courses.length} mata kuliah dan ${deadlines.length} jadwal ujian (simulasi lokal).`,
    mode: 'simulator',
    modelUsed: 'Local Simulator (AI API key belum diset)',
  };
}

function parsePedomanDeterministic(rawText: string, filename: string): RpsExtractionResult | null {
  if (!/(STRUKTUR\s+KURIKULUM|PEDOMAN\s+AKADEMIK|DAFTAR\s+MATA\s+KULIAH.*PILIHAN)/i.test(rawText)) {
    return null;
  }

  const normalized = rawText.replace(/\r/g, '');
  const lines = normalized.split('\n').map((l) => l.trim()).filter(Boolean);
  const semesterMap = new Map<number, CourseItem[]>();
  const electiveCourses: CourseItem[] = [];

  // Parse main curriculum tables: lines starting with semester number 1..8 and course code
  let inElectives = false;
  let currentConcentration = '';
  let currentSem: number | null = null;
  let pendingCourse: { sem: number; code: string; parts: string[] } | null = null;

  const flushPending = () => {
    if (!pendingCourse) return;
    const joined = pendingCourse.parts.join(' ').replace(/\s+/g, ' ').trim();
    const m = joined.match(/^(.+?)\s+(\d{1,2})\s+[A-E]\b\s*(.*)$/);
    if (m) {
      const courseName = m[1].replace(/\*\)/g, '').trim();
      const sks = Math.max(1, Math.min(20, Number(m[2]) || 2));
      const rest = m[3] || '';
      const prereqMatch = rest.match(/\b((?:L\.|K\.|Lulus\s+\d+|-\s*$).+?)(?:\s+\d[\d,\s;]*$|$)/i);
      const format = rest.replace(/\b(?:L\.|K\.|Lulus\s+\d+).*/i, '').replace(/\s+\d[\d,\s;]*$/, '').trim();
      const list = semesterMap.get(pendingCourse.sem) || [];
      if (!list.some((c) => c.course_code === pendingCourse!.code)) {
        list.push({
          course_code: pendingCourse.code,
          course_name: courseName,
          sks,
          semester_number: pendingCourse.sem,
          delivery_format: format || undefined,
          prerequisite: prereqMatch ? prereqMatch[1].trim() : undefined,
        });
        semesterMap.set(pendingCourse.sem, list);
      }
    }
    pendingCourse = null;
  };

  for (const line of lines) {
    if (/^DAFTAR\s+MATA\s+KULIAH\s*\(?MK\)?\s*PILIHAN/i.test(line)) {
      flushPending();
      inElectives = true;
      continue;
    }
    if (/^ALUR\s+KURIKULUM/i.test(line)) {
      flushPending();
      break;
    }

    if (inElectives) {
      if (/^Konsentrasi\s+Kode/i.test(line)) continue;
      const elecMatch = line.match(/^(?:([A-Za-z &]+?)\s+)?([A-Z]{2,4}\d{3,5})\s+(.+?)\s+(\d{1,2})\s+[A-E]\b\s*(.*)$/);
      if (elecMatch) {
        if (elecMatch[1]?.trim()) currentConcentration = elecMatch[1].trim();
        const code = elecMatch[2].toUpperCase();
        if (!electiveCourses.some((e) => e.course_code === code)) {
          electiveCourses.push({
            course_code: code,
            course_name: elecMatch[3].trim(),
            sks: Math.max(1, Math.min(20, Number(elecMatch[4]) || 3)),
            concentration: currentConcentration || 'Umum',
            prerequisite: elecMatch[5]?.trim() || undefined,
            is_elective: true,
          });
        }
      } else if (/^[A-Za-z][A-Za-z ]{3,32}$/.test(line) && !/^(MK|SKS|Total|Kode)/i.test(line)) {
        currentConcentration = `${currentConcentration && currentConcentration.split(' ').length === 1 ? currentConcentration + ' ' : ''}${line}`.trim();
        if (/^(Business|Production|Supply|Industrial|Data|Management)/i.test(line)) {
          currentConcentration = line;
        }
      }
      continue;
    }

    if (/^Semester\s+Kode\s+MK/i.test(line) || /^Total\s+\d+/i.test(line)) {
      flushPending();
      continue;
    }

    const rowStart = line.match(/^([1-8])\s+(?:atau\s+)?([A-Z]{2,4}\d{3,5}|LEAP|MBKM|MK\s+Pilihan)\b\s*(.*)$/i);
    if (rowStart) {
      flushPending();
      const semNum = Number(rowStart[1]);
      currentSem = semNum;
      const rawCode = rowStart[2].toUpperCase();
      const code =
        rawCode === 'MK PILIHAN'
          ? `PILIHAN_S${semNum}`
          : rawCode.replace(/\s+/g, '_');
      pendingCourse = {
        sem: semNum,
        code,
        parts: [rawCode === 'MK PILIHAN' ? `MK Pilihan Semester ${semNum} ${rowStart[3]}` : rawCode === 'LEAP' ? `LEAP ${rowStart[3]}` : rawCode === 'MBKM' ? `MBKM / Minor ${rowStart[3]}` : rowStart[3]],
      };
      continue;
    }

    if (/^MK\s+Pilihan\b/i.test(line) && currentSem) {
      flushPending();
      pendingCourse = {
        sem: currentSem,
        code: `PILIHAN_S${currentSem}`,
        parts: [line],
      };
      continue;
    }

    if (pendingCourse) {
      pendingCourse.parts.push(line);
      if (/\b[A-E]\b/.test(line) && /\b\d[\d,\s;]*$/.test(line)) {
        flushPending();
      }
    }
  }
  flushPending();

  const semesterGroups: CurriculumSemesterGroup[] = Array.from(semesterMap.entries())
    .sort(([a], [b]) => a - b)
    .map(([semesterNumber, courses]) => ({
      semesterNumber,
      label: `Semester ${semesterNumber}`,
      totalSks: courses.reduce((sum, c) => sum + c.sks, 0),
      courses,
    }));

  if (semesterGroups.length === 0) return null;

  const progMatch = normalized.match(/Pedoman\s+Akademik\s+(?:Program\s+Studi|Prodi)\s+([^\n.]{3,60})/i);
  const programName = progMatch?.[1]?.trim() || filename.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ');

  return {
    documentKind: 'pedoman_akademik',
    programName,
    academicRulesSummary: 'Ringkasan diekstrak secara lokal dari tabel kurikulum Pedoman Akademik. Silakan verifikasi mata kuliah dan prasyarat sebelum menyimpan.',
    courses: [],
    deadlines: [],
    materialDrafts: [],
    semesterGroups,
    electiveCourses,
    requiresSemesterConfirmation: true,
    summary: `Terdeteksi Pedoman Akademik (${semesterGroups.length} semester, ${electiveCourses.length} mata kuliah pilihan). Pilih dan konfirmasi semester Anda.`,
    mode: 'simulator',
    modelUsed: 'Local Curriculum Parser',
  };
}

interface ParsedRpsCourseJson {
  course_code: string;
  course_name: string;
  sks: number;
  lecturer?: string;
  exam_date?: string;
  prerequisite?: string;
  delivery_format?: string;
  concentration?: string;
  topics?: { week: number; topic: string }[];
}

interface ParsedRpsJson {
  documentKind?: 'rps' | 'pedoman_akademik';
  programName?: string;
  academicRulesSummary?: string;
  summary: string;
  courses?: ParsedRpsCourseJson[];
  semesterGroups?: Array<{
    semesterNumber: number;
    label?: string;
    courses: ParsedRpsCourseJson[];
  }>;
  electiveCourses?: ParsedRpsCourseJson[];
}

function normalizeSks(val: number | undefined, allowLarge = false): number {
  const max = allowLarge ? 20 : 6;
  return Math.max(1, Math.min(max, Math.round(Number(val) || 2)));
}

function mapParsedRps(parsed: ParsedRpsJson, modelUsed: string): RpsExtractionResult {
  const courses: CourseItem[] = [];
  const deadlines: DeadlineItem[] = [];
  const materialDrafts: MaterialItem[] = [];

  const mapCourseEntry = (
    c: ParsedRpsCourseJson,
    idx: number,
    opts?: { semNum?: number; isElective?: boolean }
  ): CourseItem => {
    const rawCode = String(c.course_code || '').trim();
    const isGenericSlot = /^(MK\s*PILIHAN|LEAP|MBKM)/i.test(rawCode) || /^(MK\s*PILIHAN|LEAP|MBKM)/i.test(c.course_name || '');
    const code = isGenericSlot && opts?.semNum
      ? rawCode.toUpperCase().replace(/[^A-Z0-9]+/g, '_').replace(/^_|_$/g, '') || `PILIHAN_S${opts.semNum}`
      : deriveShortCourseCode(c.course_code, c.course_name, idx + 1);
    const sks = normalizeSks(c.sks, true);
    const examDate = c.exam_date && ISO_DATE_RE.test(c.exam_date) ? c.exam_date : null;
    const topics = Array.isArray(c.topics) ? c.topics : [];

    return {
      course_code: code,
      course_name: c.course_name.trim(),
      sks,
      lecturer: c.lecturer?.trim() || '',
      exam_date: examDate,
      rps_topics: topics,
      semester_number: opts?.semNum ?? null,
      prerequisite: c.prerequisite?.trim() || undefined,
      delivery_format: c.delivery_format?.trim() || undefined,
      concentration: c.concentration?.trim() || undefined,
      is_elective: opts?.isElective || undefined,
    };
  };

  const rawGroups = Array.isArray(parsed.semesterGroups) ? parsed.semesterGroups : [];
  const semesterGroups: CurriculumSemesterGroup[] = rawGroups
    .map((grp) => {
      const semNum = Math.max(1, Math.min(14, Math.round(Number(grp.semesterNumber) || 1)));
      const seen = new Set<string>();
      const mapped = (grp.courses || [])
        .map((c, idx) => mapCourseEntry(c, idx, { semNum }))
        .filter((c) => {
          let finalCode = c.course_code;
          if (seen.has(finalCode)) {
            finalCode = `${finalCode}_S${semNum}`.slice(0, 12);
          }
          if (seen.has(finalCode)) return false;
          c.course_code = finalCode;
          seen.add(finalCode);
          return true;
        });
      return {
        semesterNumber: semNum,
        label: grp.label?.trim() || `Semester ${semNum}`,
        totalSks: mapped.reduce((sum, c) => sum + c.sks, 0),
        courses: mapped,
      };
    })
    .filter((g) => g.courses.length > 0)
    .sort((a, b) => a.semesterNumber - b.semesterNumber);

  const seenElec = new Set<string>();
  const electiveCourses: CourseItem[] = (parsed.electiveCourses || [])
    .map((c, idx) => mapCourseEntry(c, idx, { isElective: true }))
    .filter((c) => {
      if (seenElec.has(c.course_code)) return false;
      seenElec.add(c.course_code);
      return true;
    });

  (parsed.courses || []).forEach((c, idx) => {
    const mapped = mapCourseEntry(c, idx);
    courses.push(mapped);
    if (mapped.exam_date) {
      deadlines.push({
        id: `RPS_DL_${mapped.course_code}_${Date.now()}_${idx}`,
        course_code: mapped.course_code,
        sks: normalizeSks(mapped.sks, false),
        type: 'Ujian',
        title: `UAS ${mapped.course_name}`,
        due_date: mapped.exam_date,
        priority: mapped.sks >= 3 ? 'high' : 'medium',
        completed: false,
      });
    }
    if (mapped.rps_topics && mapped.rps_topics.length > 0) {
      materialDrafts.push({
        id: `RPS_MAT_${mapped.course_code}_${Date.now()}_${idx}`,
        course_code: mapped.course_code,
        filename: `${mapped.course_code}_RPS.md`,
        format: 'RPS',
        sections: mapped.rps_topics.length,
        location_ref: `Minggu 1 sampai ${mapped.rps_topics.length}`,
        content: mapped.rps_topics.map((t) => `Minggu ${t.week}: ${t.topic}`).join('\n'),
      });
    }
  });

  const documentKind: 'rps' | 'pedoman_akademik' =
    parsed.documentKind === 'pedoman_akademik' || semesterGroups.length > 1
      ? 'pedoman_akademik'
      : 'rps';

  if (parsed.academicRulesSummary?.trim()) {
    materialDrafts.push({
      id: `PEDOMAN_MAT_${Date.now()}`,
      course_code: 'UMUM',
      filename: 'Pedoman_Akademik.md',
      format: 'PEDOMAN',
      sections: 1,
      location_ref: parsed.programName || 'Pedoman Akademik Prodi',
      content: parsed.academicRulesSummary.trim(),
    });
  }

  const requiresSemesterConfirmation =
    documentKind === 'pedoman_akademik' || semesterGroups.length > 1;

  return {
    documentKind,
    programName: parsed.programName?.trim() || undefined,
    academicRulesSummary: parsed.academicRulesSummary?.trim() || undefined,
    courses: documentKind === 'pedoman_akademik' && semesterGroups.length > 0 ? [] : courses,
    deadlines,
    materialDrafts,
    semesterGroups: semesterGroups.length > 0 ? semesterGroups : undefined,
    electiveCourses: electiveCourses.length > 0 ? electiveCourses : undefined,
    requiresSemesterConfirmation,
    summary:
      parsed.summary ||
      (documentKind === 'pedoman_akademik'
        ? `Extracted ${semesterGroups.length} semesters and ${electiveCourses.length} elective courses from program handbook.`
        : `Extracted ${courses.length} courses from RPS.`),
    mode: 'live',
    modelUsed,
  };
}

export async function extractRpsWithGemini(
  input: FileInputPayload,
  modelId = 'gemini-3.5-flash-lite',
  aliasId = 'STUDENT_001',
  targetSemesterHint?: string
): Promise<RpsExtractionResult> {
  const safeText = sanitizeForAi(input.textContent || '', aliasId).sanitized;

  const buildPrompt = (docText: string) =>
    [
      'Analyze this Indonesian university academic document. It can be either:',
      'A) A single-semester RPS (Rencana Pembelajaran Semester) -> set documentKind: "rps" and populate "courses" with weekly "topics", "lecturer", and "exam_date" (YYYY-MM-DD).',
      'B) A multi-semester Pedoman Akademik Prodi / curriculum handbook containing Semesters 1 through 8 (often with electives grouped by concentration and academic rules) -> set documentKind: "pedoman_akademik", set "programName", write a concise "academicRulesSummary" (SKS limits, grading scale, mandatory requirements like Service-Learning / LEAP / MBKM / Yudisium), populate ALL "semesterGroups" (semesterNumber 1..8, label, courses with exact university course_code such as DU4197, FD4505, TI4644, course_name, sks up to 20 for LEAP/MBKM, prerequisite, delivery_format), and populate ALL "electiveCourses" (course_code, course_name, sks, concentration, prerequisite). Keep generic curriculum slots like MK Pilihan, LEAP, MBKM with clear codes.',
      targetSemesterHint ? `Active workspace semester hint (do NOT drop other semesters from semesterGroups): ${targetSemesterHint}` : '',
      'Return strict JSON: { "documentKind": "rps" | "pedoman_akademik", "programName": string, "academicRulesSummary": string, "summary": string, "courses": [{ "course_code": string, "course_name": string, "sks": number, "lecturer": string, "exam_date": string, "topics": [{ "week": number, "topic": string }] }], "semesterGroups": [{ "semesterNumber": number, "label": string, "courses": [{ "course_code": string, "course_name": string, "sks": number, "prerequisite": string, "delivery_format": string }] }], "electiveCourses": [{ "course_code": string, "course_name": string, "sks": number, "concentration": string, "prerequisite": string }] }.',
      'Never use em dash characters or emoji in summary or academicRulesSummary.',
      `Filename: ${input.filename}`,
      docText ? `Document text:\n${docText}` : '',
    ]
      .filter(Boolean)
      .join('\n\n');

  const isValidParsedRps = (p: ParsedRpsJson | null): p is ParsedRpsJson =>
    Boolean(p && ((p.courses && p.courses.length > 0) || (p.semesterGroups && p.semesterGroups.length > 0)));

  // Text-only RPS / Handbook: route Groq -> OpenRouter -> Gemini text
  if (!input.base64Data) {
    const prompt = buildPrompt(selectCurriculumRelevantText(safeText, 28000));
    const textRes = await callTextWithFallback({
      prompt,
      expectJson: true,
      geminiModelId: modelId,
      timeoutMs: 35000,
    });
    const parsed = safeParseJson<ParsedRpsJson>(textRes?.text);
    if (textRes && isValidParsedRps(parsed)) {
      return {
        ...mapParsedRps(parsed, textRes.modelUsed),
        tokenUsage: resolveTokenUsage(textRes.usage, prompt, textRes.text),
      };
    }
    const det = parsePedomanDeterministic(safeText, input.filename);
    if (det) return { ...det, tokenUsage: ZERO_TOKENS };
    return { ...simulateRpsExtraction(safeText, input.filename), tokenUsage: ZERO_TOKENS };
  }

  // Binary PDF/image: try Gemini native vision first (flash, then flash-lite)
  const ai = getGeminiClient();
  const basePrompt = buildPrompt(safeText.slice(0, 4000));
  if (ai) {
    const candidateModels = Array.from(new Set(['gemini-3.5-flash-lite', modelId, 'gemini-2.5-flash-lite']));
    for (const candidate of candidateModels) {
      try {
        const res = await ai.models.generateContent({
          model: candidate,
          contents: [
            { text: basePrompt },
            { inlineData: { mimeType: input.mimeType, data: input.base64Data } },
          ] as never,
          config: {
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                documentKind: { type: Type.STRING },
                programName: { type: Type.STRING },
                academicRulesSummary: { type: Type.STRING },
                summary: { type: Type.STRING },
                courses: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      course_code: { type: Type.STRING },
                      course_name: { type: Type.STRING },
                      sks: { type: Type.NUMBER },
                      lecturer: { type: Type.STRING },
                      exam_date: { type: Type.STRING },
                      topics: {
                        type: Type.ARRAY,
                        items: {
                          type: Type.OBJECT,
                          properties: {
                            week: { type: Type.NUMBER },
                            topic: { type: Type.STRING },
                          },
                          required: ['week', 'topic'],
                        },
                      },
                    },
                    required: ['course_code', 'course_name', 'sks'],
                  },
                },
                semesterGroups: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      semesterNumber: { type: Type.NUMBER },
                      label: { type: Type.STRING },
                      courses: {
                        type: Type.ARRAY,
                        items: {
                          type: Type.OBJECT,
                          properties: {
                            course_code: { type: Type.STRING },
                            course_name: { type: Type.STRING },
                            sks: { type: Type.NUMBER },
                            prerequisite: { type: Type.STRING },
                            delivery_format: { type: Type.STRING },
                          },
                          required: ['course_code', 'course_name', 'sks'],
                        },
                      },
                    },
                    required: ['semesterNumber', 'courses'],
                  },
                },
                electiveCourses: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      course_code: { type: Type.STRING },
                      course_name: { type: Type.STRING },
                      sks: { type: Type.NUMBER },
                      concentration: { type: Type.STRING },
                      prerequisite: { type: Type.STRING },
                    },
                    required: ['course_code', 'course_name', 'sks'],
                  },
                },
              },
              required: ['summary'],
            },
          },
        });
        const parsed = safeParseJson<ParsedRpsJson>(res.text);
        if (isValidParsedRps(parsed)) {
          return {
            ...mapParsedRps(parsed, candidate),
            tokenUsage: extractGeminiMetadataUsage(
              res.usageMetadata,
              `${basePrompt}\n[inline_file:${input.base64Data.length}]`,
              res.text || ''
            ),
          };
        }
      } catch {
        continue;
      }
    }
  }

  // Image fallback via OpenRouter vision
  if (input.mimeType.startsWith('image/')) {
    const orRes = await callOpenRouterChat({
      prompt: basePrompt,
      expectJson: true,
      imageDataUrl: `data:${input.mimeType};base64,${input.base64Data}`,
      timeoutMs: 35000,
    });
    const parsed = safeParseJson<ParsedRpsJson>(orRes?.text);
    if (orRes && isValidParsedRps(parsed)) {
      return {
        ...mapParsedRps(parsed, orRes.modelUsed),
        tokenUsage: resolveTokenUsage(orRes.usage, basePrompt, orRes.text),
      };
    }
  }

  // PDF text extraction fallback (Groq -> OpenRouter -> Gemini text -> deterministic Pedoman parser)
  if (input.mimeType === 'application/pdf' || /\.pdf$/i.test(input.filename)) {
    const extracted = await extractPdfTextFromBase64(input.base64Data);
    const mergedText = sanitizeForAi(`${safeText}\n\n${extracted}`.trim(), aliasId).sanitized;
    if (mergedText.trim()) {
      const relevant = selectCurriculumRelevantText(mergedText, 28000);
      const pdfPrompt = buildPrompt(relevant);
      const textRes = await callTextWithFallback({
        prompt: pdfPrompt,
        expectJson: true,
        geminiModelId: modelId,
        timeoutMs: 35000,
      });
      const parsed = safeParseJson<ParsedRpsJson>(textRes?.text);
      if (textRes && isValidParsedRps(parsed)) {
        return {
          ...mapParsedRps(parsed, textRes.modelUsed),
          tokenUsage: resolveTokenUsage(textRes.usage, pdfPrompt, textRes.text),
        };
      }
      const det = parsePedomanDeterministic(mergedText, input.filename);
      if (det) return { ...det, tokenUsage: ZERO_TOKENS };
    }
    throw new Error('Tidak dapat mengekstrak mata kuliah dari PDF ini. Periksa koneksi AI atau tempel teks dokumen secara manual.');
  }

  return { ...simulateRpsExtraction(safeText, input.filename), tokenUsage: ZERO_TOKENS };
}

// =========================================================================
// 2. ACADEMIC CALENDAR EXTRACTION
// =========================================================================
function simulateCalendarExtraction(rawText: string): CalendarExtractionResult {
  const startMatch = rawText.match(/Mulai[^:\n]*:\s*(\d{4}-\d{2}-\d{2})/i);
  const endMatch = rawText.match(/Akhir[^:\n]*:\s*(\d{4}-\d{2}-\d{2})/i);
  const utsMatch = rawText.match(/UTS[^:\n]*:\s*(\d{4}-\d{2}-\d{2})\s*(?:sampai|s\.?d\.?|-|to)\s*(\d{4}-\d{2}-\d{2})/i);
  const uasMatch = rawText.match(/UAS[^:\n]*:\s*(\d{4}-\d{2}-\d{2})\s*(?:sampai|s\.?d\.?|-|to)\s*(\d{4}-\d{2}-\d{2})/i);
  const semMatch = rawText.match(/SEMESTER\s+([^\n]+)/i);

  const holidays: AcademicHoliday[] = [];
  const deadlines: DeadlineItem[] = [];

  for (const line of rawText.split('\n')) {
    const dm = line.match(/(\d{4}-\d{2}-\d{2})\s*[:=-]\s*(.+)/);
    if (!dm) continue;
    const date = dm[1];
    const label = dm[2].trim();
    if (/libur|holiday|tenang|cuti/i.test(label)) {
      holidays.push({ date, label, kind: 'holiday' });
    } else if (/batas|deadline|pengumpulan|registrasi|krs/i.test(label)) {
      deadlines.push({
        id: `CAL_DL_${Date.now()}_${deadlines.length}`,
        course_code: 'UMUM',
        sks: 1,
        type: 'Kalender',
        title: label,
        due_date: date,
        priority: 'medium',
        completed: false,
      });
    }
  }

  const calendar = {
    semesterName: semMatch ? semMatch[1].trim() : 'Ganjil 2026/2027',
    startDate: startMatch?.[1] || '2026-09-01',
    endDate: endMatch?.[1] || '2026-12-20',
    utsRange: utsMatch ? { start: utsMatch[1], end: utsMatch[2] } : { start: '2026-10-19', end: '2026-10-30' },
    uasRange: uasMatch ? { start: uasMatch[1], end: uasMatch[2] } : { start: '2026-12-07', end: '2026-12-18' },
    holidays: holidays.length ? holidays : [{ date: '2026-11-28', label: 'Hari Tenang Kampus', kind: 'holiday' as const }],
    notes: 'Diekstrak dengan simulasi lokal.',
  };

  if (calendar.utsRange) {
    deadlines.push({
      id: `CAL_UTS_${Date.now()}`,
      course_code: 'UMUM',
      sks: 1,
      type: 'Kalender',
      title: `Awal UTS (${calendar.semesterName})`,
      due_date: calendar.utsRange.start,
      priority: 'high',
      completed: false,
    });
  }
  if (calendar.uasRange) {
    deadlines.push({
      id: `CAL_UAS_${Date.now()}`,
      course_code: 'UMUM',
      sks: 1,
      type: 'Kalender',
      title: `Awal UAS (${calendar.semesterName})`,
      due_date: calendar.uasRange.start,
      priority: 'high',
      completed: false,
    });
  }

  return {
    calendar,
    deadlines,
    requiresSemesterConfirmation: false,
    summary: `Kalender ${calendar.semesterName} dipetakan dengan ${calendar.holidays.length} hari libur dan ${deadlines.length} tenggat akademik (simulasi lokal).`,
    mode: 'simulator',
    modelUsed: 'Local Simulator (AI API key belum diset)',
  };
}

interface ParsedCalendarSemesterJson {
  termLabel?: string;
  semesterName: string;
  startDate: string;
  endDate: string;
  utsStart?: string;
  utsEnd?: string;
  uasStart?: string;
  uasEnd?: string;
  summary: string;
  notes?: string;
  holidays?: { date: string; endDate?: string; label: string; kind?: string }[];
  deadlines?: { title: string; due_date: string }[];
}

interface ParsedCalendarJson {
  semesterName?: string;
  startDate?: string;
  endDate?: string;
  utsStart?: string;
  utsEnd?: string;
  uasStart?: string;
  uasEnd?: string;
  summary?: string;
  notes?: string;
  holidays?: { date: string; endDate?: string; label: string; kind?: string }[];
  deadlines?: { title: string; due_date: string }[];
  semesters?: ParsedCalendarSemesterJson[];
}

function scoreSemesterMatch(optionLabel: string, activeSemesterName?: string): number {
  if (!activeSemesterName) return 0;
  const target = activeSemesterName.toLowerCase();
  const label = optionLabel.toLowerCase();
  const targetIsFirst = /\b(ganjil|1st|odd|first|sem\s*1|semester\s*1)\b/.test(target);
  const targetIsSecond = /\b(genap|2nd|even|second|sem\s*2|semester\s*2)\b/.test(target);
  const targetIsShort = /\b(pendek|antara|short|summer)\b/.test(target);
  if (targetIsFirst && /\b(ganjil|1st|odd|first|semester\s*1)\b/.test(label)) return 2;
  if (targetIsSecond && /\b(genap|2nd|even|second|semester\s*2)\b/.test(label)) return 2;
  if (targetIsShort && /\b(pendek|antara|short|summer)\b/.test(label)) return 2;
  return 0;
}

function mapCalendarSemesterOption(
  item: ParsedCalendarSemesterJson,
  idx: number
): CalendarSemesterOption {
  const holidays: AcademicHoliday[] = (item.holidays || [])
    .filter((h) => ISO_DATE_RE.test(h.date))
    .map((h) => ({
      date: h.date,
      ...(h.endDate && ISO_DATE_RE.test(h.endDate) && h.endDate >= h.date
        ? { endDate: h.endDate }
        : {}),
      label: h.label,
      kind: (['holiday', 'uts', 'uas', 'event'].includes(h.kind || '')
        ? h.kind
        : 'holiday') as AcademicHoliday['kind'],
    }));

  const deadlines: DeadlineItem[] = (item.deadlines || [])
    .filter((d) => ISO_DATE_RE.test(d.due_date))
    .map((d, dIdx) => ({
      id: `CAL_DL_${Date.now()}_${idx}_${dIdx}`,
      course_code: 'UMUM',
      sks: 1,
      type: 'Kalender',
      title: d.title,
      due_date: d.due_date,
      priority: 'medium',
      completed: false,
    }));

  const termLabel = (item.termLabel || item.semesterName || `Semester ${idx + 1}`).trim();
  return {
    id: `cal_sem_${idx}`,
    termLabel,
    calendar: {
      semesterName: item.semesterName || termLabel,
      startDate: ISO_DATE_RE.test(item.startDate) ? item.startDate : '2026-09-01',
      endDate: ISO_DATE_RE.test(item.endDate) ? item.endDate : '2026-12-20',
      utsRange:
        item.utsStart && item.utsEnd && ISO_DATE_RE.test(item.utsStart) && ISO_DATE_RE.test(item.utsEnd)
          ? { start: item.utsStart, end: item.utsEnd }
          : null,
      uasRange:
        item.uasStart && item.uasEnd && ISO_DATE_RE.test(item.uasStart) && ISO_DATE_RE.test(item.uasEnd)
          ? { start: item.uasStart, end: item.uasEnd }
          : null,
      holidays,
      notes: item.notes?.trim() || undefined,
    },
    deadlines,
    summary: item.summary || `Kalender ${termLabel} dipetakan.`,
  };
}

function mapParsedCalendar(
  parsed: ParsedCalendarJson,
  modelUsed: string,
  activeSemesterName?: string
): CalendarExtractionResult {
  const rawSemesters: ParsedCalendarSemesterJson[] =
    Array.isArray(parsed.semesters) && parsed.semesters.length > 0
      ? parsed.semesters.filter((s) => s.startDate && ISO_DATE_RE.test(s.startDate))
      : parsed.startDate
        ? [
            {
              termLabel: parsed.semesterName || 'Semester',
              semesterName: parsed.semesterName || 'Semester',
              startDate: parsed.startDate,
              endDate: parsed.endDate || '2026-12-20',
              utsStart: parsed.utsStart,
              utsEnd: parsed.utsEnd,
              uasStart: parsed.uasStart,
              uasEnd: parsed.uasEnd,
              summary: parsed.summary || 'Kalender akademik dipetakan.',
              notes: parsed.notes,
              holidays: parsed.holidays,
              deadlines: parsed.deadlines,
            },
          ]
        : [];

  const semesters = rawSemesters.map((s, idx) => mapCalendarSemesterOption(s, idx));
  let suggestedSemesterIndex = 0;
  let bestScore = -1;
  semesters.forEach((s, idx) => {
    const score = scoreSemesterMatch(`${s.termLabel} ${s.calendar.semesterName}`, activeSemesterName);
    if (score > bestScore) {
      bestScore = score;
      suggestedSemesterIndex = idx;
    }
  });

  const primary = semesters[suggestedSemesterIndex] || semesters[0];
  return {
    calendar: primary.calendar,
    deadlines: primary.deadlines,
    semesters: semesters.length > 0 ? semesters : undefined,
    requiresSemesterConfirmation: semesters.length > 1,
    suggestedSemesterIndex,
    summary:
      semesters.length > 1
        ? `Terdeteksi ${semesters.length} periode kalender akademik. Pilih periode yang sesuai dengan semester aktif.`
        : primary.summary,
    mode: 'live',
    modelUsed,
  };
}

export async function extractAcademicCalendarWithGemini(
  input: FileInputPayload,
  modelId = 'gemini-3.5-flash-lite',
  aliasId = 'STUDENT_001',
  activeSemesterName?: string
): Promise<CalendarExtractionResult> {
  const safeText = sanitizeForAi(input.textContent || '', aliasId).sanitized;

  const buildPrompt = (docText: string) =>
    [
      'Extract all semester academic calendars from this Indonesian university calendar document in YYYY-MM-DD format.',
      'Many university PDFs contain visual color-coded grids across multiple pages (for example: Page 1 = 1st Semester 2026/2027, Page 2 = 2nd Semester 2026/2027). Extract EVERY semester into the "semesters" array.',
      'How to read visual grid symbols and legends: red cells = National and University Holidays; yellow diamonds = Mid Semester Examination (UTS) and Final Semester Examination (UAS); WEEK row (1..19) = exact lecture start and end dates; corner markers = Study Plan Registration (KRS/PRS), Study Plan Cancellation, Academic Advising, Grade Submission, Judicium, Graduation, Flag Ceremony.',
      'Preserve multi-day holiday ranges with both "date" (start) and "endDate" (inclusive end), for example University Holidays 2026-12-23 to 2027-01-04 or Eid al-Fitr 2027-03-08 to 2027-03-12.',
      'Capture campus-wide recurring notes in "notes" (for example Monday Services 10:30 to 13:00 with no academic activities, Friday Student Activities 10:30 to 14:30 with no academic activities, number of meetings).',
      'Return strict JSON: { "semesters": [{ "termLabel": string, "semesterName": string, "startDate": string, "endDate": string, "utsStart": string, "utsEnd": string, "uasStart": string, "uasEnd": string, "summary": string, "notes": string, "holidays": [{ "date": string, "endDate": string, "label": string, "kind": "holiday"|"uts"|"uas"|"event" }], "deadlines": [{ "title": string, "due_date": string }] }] }.',
      'termLabel and semesterName MUST include the semester number/name and academic year (for example "1st Semester 2026/2027" and "2nd Semester 2026/2027", never just "2026/2027"). Carefully match each yellow diamond exam cell to its exact MONTH column and weekday row.',
      'Never use em dash characters or emoji.',
      activeSemesterName ? `Active workspace semester hint (still return ALL semesters in the PDF): ${activeSemesterName}` : '',
      `Filename: ${input.filename}`,
      docText ? `Text:\n${docText.slice(0, 26000)}` : '',
    ]
      .filter(Boolean)
      .join('\n\n');

  const hasValidCalendar = (p: ParsedCalendarJson | null): p is ParsedCalendarJson =>
    Boolean(
      p &&
        ((Array.isArray(p.semesters) && p.semesters.some((s) => ISO_DATE_RE.test(s.startDate))) ||
          (p.startDate && ISO_DATE_RE.test(p.startDate)))
    );

  if (!input.base64Data) {
    const calPrompt = buildPrompt(safeText);
    const textRes = await callTextWithFallback({
      prompt: calPrompt,
      expectJson: true,
      geminiModelId: modelId,
      timeoutMs: 35000,
    });
    const parsed = safeParseJson<ParsedCalendarJson>(textRes?.text);
    if (textRes && hasValidCalendar(parsed)) {
      return {
        ...mapParsedCalendar(parsed, textRes.modelUsed, activeSemesterName),
        tokenUsage: resolveTokenUsage(textRes.usage, calPrompt, textRes.text),
      };
    }
    return { ...simulateCalendarExtraction(safeText), tokenUsage: ZERO_TOKENS };
  }

  const ai = getGeminiClient();
  const basePrompt = buildPrompt(safeText.slice(0, 4000));
  if (ai) {
    const candidateModels = Array.from(new Set(['gemini-3.5-flash-lite', modelId, 'gemini-2.5-flash-lite']));
    for (const candidate of candidateModels) {
      try {
        const res = await ai.models.generateContent({
          model: candidate,
          contents: [
            { text: basePrompt },
            { inlineData: { mimeType: input.mimeType, data: input.base64Data } },
          ] as never,
          config: {
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                semesters: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      termLabel: { type: Type.STRING },
                      semesterName: { type: Type.STRING },
                      startDate: { type: Type.STRING },
                      endDate: { type: Type.STRING },
                      utsStart: { type: Type.STRING },
                      utsEnd: { type: Type.STRING },
                      uasStart: { type: Type.STRING },
                      uasEnd: { type: Type.STRING },
                      summary: { type: Type.STRING },
                      notes: { type: Type.STRING },
                      holidays: {
                        type: Type.ARRAY,
                        items: {
                          type: Type.OBJECT,
                          properties: {
                            date: { type: Type.STRING },
                            endDate: { type: Type.STRING },
                            label: { type: Type.STRING },
                            kind: { type: Type.STRING },
                          },
                          required: ['date', 'label'],
                        },
                      },
                      deadlines: {
                        type: Type.ARRAY,
                        items: {
                          type: Type.OBJECT,
                          properties: {
                            title: { type: Type.STRING },
                            due_date: { type: Type.STRING },
                          },
                          required: ['title', 'due_date'],
                        },
                      },
                    },
                    required: ['semesterName', 'startDate', 'endDate', 'summary'],
                  },
                },
              },
              required: ['semesters'],
            },
          },
        });
        const parsed = safeParseJson<ParsedCalendarJson>(res.text);
        if (hasValidCalendar(parsed)) {
          return {
            ...mapParsedCalendar(parsed, candidate, activeSemesterName),
            tokenUsage: extractGeminiMetadataUsage(
              res.usageMetadata,
              `${basePrompt}\n[inline_file:${input.base64Data.length}]`,
              res.text || ''
            ),
          };
        }
      } catch {
        continue;
      }
    }
  }

  if (input.mimeType.startsWith('image/')) {
    const orRes = await callOpenRouterChat({
      prompt: basePrompt,
      expectJson: true,
      imageDataUrl: `data:${input.mimeType};base64,${input.base64Data}`,
      timeoutMs: 35000,
    });
    const parsed = safeParseJson<ParsedCalendarJson>(orRes?.text);
    if (orRes && hasValidCalendar(parsed)) {
      return {
        ...mapParsedCalendar(parsed, orRes.modelUsed, activeSemesterName),
        tokenUsage: resolveTokenUsage(orRes.usage, basePrompt, orRes.text),
      };
    }
  }

  if (input.mimeType === 'application/pdf' || /\.pdf$/i.test(input.filename)) {
    const extracted = await extractPdfTextFromBase64(input.base64Data);
    const mergedText = sanitizeForAi(`${safeText}\n\n${extracted}`.trim(), aliasId).sanitized;
    if (mergedText.trim()) {
      const calPdfPrompt = buildPrompt(mergedText);
      const textRes = await callTextWithFallback({
        prompt: calPdfPrompt,
        expectJson: true,
        geminiModelId: modelId,
        timeoutMs: 35000,
      });
      const parsed = safeParseJson<ParsedCalendarJson>(textRes?.text);
      if (textRes && hasValidCalendar(parsed)) {
        return {
          ...mapParsedCalendar(parsed, textRes.modelUsed, activeSemesterName),
          tokenUsage: resolveTokenUsage(textRes.usage, calPdfPrompt, textRes.text),
        };
      }
    }
    throw new Error('Tidak dapat membaca tanggal kalender dari PDF ini. Periksa koneksi AI atau tempel daftar tanggal secara manual.');
  }

  return { ...simulateCalendarExtraction(safeText), tokenUsage: ZERO_TOKENS };
}

// =========================================================================
// 3. CLASS SCHEDULE EXTRACTION (TEXT / VOICE / KRS IMAGE)
// =========================================================================
function simulateScheduleExtraction(
  rawText: string,
  weekStart: string,
  isImage: boolean
): ScheduleExtractionResult {
  const classes: ClassScheduleItem[] = [];
  const coursesMap = new Map<string, CourseItem>();

  if (isImage && !rawText.trim()) {
    const sampleRows: Array<Omit<ClassScheduleItem, 'id' | 'date' | 'duration_min'>> = [
      { course_code: 'PPIC', course_name: 'Production Planning & Inventory Control', sks: 2, day: 'Senin', start_time: '08:00', end_time: '11:00', room: 'Ruang P5.03A' },
      { course_code: 'K3', course_name: 'Keselamatan dan Kesehatan Kerja', sks: 4, day: 'Selasa', start_time: '10:30', end_time: '13:30', room: 'Ruang P5.03A' },
      { course_code: 'AGAI', course_name: 'Agentic AI', sks: 2, day: 'Selasa', start_time: '15:00', end_time: '17:00', room: 'Online' },
      { course_code: 'PSI', course_name: 'Perancangan Sistem Industri', sks: 2, day: 'Rabu', start_time: '07:30', end_time: '09:30', room: 'Ruang P7.07' },
    ];
    sampleRows.forEach((r, idx) => {
      const date = addDaysIso(weekStart, dayOffsetFromMonday(r.day));
      const s = timeToMinutes(r.start_time) ?? 480;
      const e = timeToMinutes(r.end_time) ?? 600;
      classes.push({
        id: `CLS_IMP_${idx + 1}`,
        ...r,
        date,
        duration_min: Math.max(30, e - s),
      });
      coursesMap.set(r.course_code, { course_code: r.course_code, course_name: r.course_name, sks: r.sks });
    });
  } else {
    const normalized = rawText.replace(/\b(lalu|kemudian|dan|sore|pagi|siang|malam)\b/gi, ', ');
    const segments = normalized.split(/[,;\n.]+(?=\s*(?:senin|selasa|rabu|kamis|jumat|sabtu|minggu|[A-Za-z]))/i);
    let currentDay = normalizeDayOfWeek('Senin');

    segments.forEach((seg, idx) => {
      const clean = seg.trim();
      if (!clean) return;
      const dayMatch = clean.match(/\b(senin|selasa|rabu|kamis|jumat|sabtu|minggu|monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b/i);
      if (dayMatch) currentDay = normalizeDayOfWeek(dayMatch[1]);

      const timeMatch = clean.match(/(\d{1,2}[:.]\d{2})\s*(?:sampai|s\.?d\.?|-|to)\s*(\d{1,2}[:.]\d{2})/i);
      if (!timeMatch) return;

      const start = normalizeTime24(timeMatch[1]) || '08:00';
      const end = normalizeTime24(timeMatch[2]) || '10:00';
      const roomMatch = clean.match(/(?:di\s+)?((?:ruang|kelas|lab|gedung)\s+[A-Z0-9.\-]+|online|daring|zoom)/i);
      const room = roomMatch ? roomMatch[1].trim() : 'TBD';

      const beforeTime = clean
        .slice(0, timeMatch.index)
        .replace(/\b(senin|selasa|rabu|kamis|jumat|sabtu|minggu|monday|tuesday|wednesday|thursday|friday|saturday|sunday|jam|pukul|di|ada|kelas)\b/gi, ' ')
        .replace(/\s+/g, ' ')
        .trim();

      const parenCode = beforeTime.match(/\(([A-Z0-9]{2,10})\)/i);
      const courseName = beforeTime.replace(/\([^)]*\)/g, '').trim() || `Mata Kuliah ${idx + 1}`;
      const courseCode = deriveShortCourseCode(parenCode?.[1] || courseName.split(/\s+/)[0], courseName, idx + 1);
      const date = addDaysIso(weekStart, dayOffsetFromMonday(currentDay));
      const sMin = timeToMinutes(start) ?? 480;
      const eMin = timeToMinutes(end) ?? 600;

      classes.push({
        id: `CLS_TXT_${Date.now()}_${idx + 1}`,
        course_code: courseCode,
        course_name: courseName,
        sks: 2,
        day: currentDay,
        date,
        start_time: start,
        end_time: end,
        duration_min: Math.max(30, eMin - sMin),
        room,
      });

      if (!coursesMap.has(courseCode)) {
        coursesMap.set(courseCode, { course_code: courseCode, course_name: courseName, sks: 2 });
      }
    });
  }

  return {
    classes,
    courses: Array.from(coursesMap.values()),
    conflicts: detectScheduleConflicts(classes),
    summary: `Berhasil memetakan ${classes.length} jadwal kuliah (simulasi lokal).`,
    mode: 'simulator',
    modelUsed: 'Local Simulator (AI API key belum diset)',
  };
}

interface ParsedScheduleJson {
  summary: string;
  classes: Array<{
    course_code: string;
    course_name: string;
    sks?: number;
    day: string;
    start_time: string;
    end_time: string;
    room?: string;
  }>;
}

function mapParsedSchedule(
  parsed: ParsedScheduleJson,
  weekStart: string,
  modelUsed: string
): ScheduleExtractionResult {
  const classes: ClassScheduleItem[] = [];
  const coursesMap = new Map<string, CourseItem>();

  parsed.classes.forEach((item, idx) => {
    const day = normalizeDayOfWeek(item.day);
    const start = normalizeTime24(item.start_time) || '08:00';
    const end = normalizeTime24(item.end_time) || '10:00';
    const sMin = timeToMinutes(start) ?? 480;
    const eMin = timeToMinutes(end) ?? 600;
    const code = deriveShortCourseCode(item.course_code, item.course_name, idx + 1);
    const sks = Math.max(1, Math.min(6, Math.round(Number(item.sks) || 2)));

    classes.push({
      id: `CLS_AI_${Date.now()}_${idx + 1}`,
      course_code: code,
      course_name: item.course_name.trim(),
      sks,
      day,
      date: addDaysIso(weekStart, dayOffsetFromMonday(day)),
      start_time: start,
      end_time: eMin > sMin ? end : '10:00',
      duration_min: Math.max(30, eMin > sMin ? eMin - sMin : 120),
      room: item.room?.trim() || 'TBD',
    });

    if (!coursesMap.has(code)) {
      coursesMap.set(code, { course_code: code, course_name: item.course_name.trim(), sks });
    }
  });

  return {
    classes,
    courses: Array.from(coursesMap.values()),
    conflicts: detectScheduleConflicts(classes),
    summary: parsed.summary,
    mode: 'live',
    modelUsed,
  };
}

export async function extractClassScheduleWithGemini(params: {
  text?: string;
  image?: FileInputPayload;
  weekStart: string;
  modelId?: string;
  aliasId?: string;
}): Promise<ScheduleExtractionResult> {
  const modelId = params.modelId || 'gemini-3.5-flash-lite';
  const safeText = sanitizeForAi(params.text || '', params.aliasId || 'STUDENT_001').sanitized;
  const schedPrompt = [
    'Extract every university class session into structured JSON.',
    'Normalize day into Indonesian (Senin, Selasa, Rabu, Kamis, Jumat, Sabtu, Minggu).',
    'Normalize start_time and end_time into 24-hour HH:MM format.',
    'Keep course_code concise (2-8 uppercase letters). Infer SKS between 1 and 6 (default 2).',
    'Return strict JSON: { "summary": string, "classes": [{ "course_code": string, "course_name": string, "sks": number, "day": string, "start_time": string, "end_time": string, "room": string }] }.',
    safeText ? `Student schedule statement:\n${safeText}` : '',
  ]
    .filter(Boolean)
    .join('\n\n');

  if (!params.image?.base64Data) {
    const textRes = await callTextWithFallback({
      prompt: schedPrompt,
      expectJson: true,
      geminiModelId: modelId,
    });
    const parsed = safeParseJson<ParsedScheduleJson>(textRes?.text);
    if (textRes && parsed?.classes?.length) {
      return {
        ...mapParsedSchedule(parsed, params.weekStart, textRes.modelUsed),
        tokenUsage: resolveTokenUsage(textRes.usage, schedPrompt, textRes.text),
      };
    }
    return { ...simulateScheduleExtraction(safeText, params.weekStart, false), tokenUsage: ZERO_TOKENS };
  }

  const ai = getGeminiClient();
  if (ai) {
    try {
      const res = await ai.models.generateContent({
        model: modelId,
        contents: [
          { text: schedPrompt },
          {
            inlineData: {
              mimeType: params.image.mimeType,
              data: params.image.base64Data,
            },
          },
        ] as never,
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              summary: { type: Type.STRING },
              classes: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    course_code: { type: Type.STRING },
                    course_name: { type: Type.STRING },
                    sks: { type: Type.NUMBER },
                    day: { type: Type.STRING },
                    start_time: { type: Type.STRING },
                    end_time: { type: Type.STRING },
                    room: { type: Type.STRING },
                  },
                  required: ['course_code', 'course_name', 'day', 'start_time', 'end_time'],
                },
              },
            },
            required: ['classes', 'summary'],
          },
        },
      });
      const parsed = safeParseJson<ParsedScheduleJson>(res.text);
      if (parsed?.classes?.length) {
        return {
          ...mapParsedSchedule(parsed, params.weekStart, modelId),
          tokenUsage: extractGeminiMetadataUsage(
            res.usageMetadata,
            `${schedPrompt}\n[inline_file:${params.image.base64Data.length}]`,
            res.text || ''
          ),
        };
      }
    } catch {
      // Fall through to OpenRouter vision fallback or local simulator
    }
  }

  if (params.image.mimeType.startsWith('image/')) {
    const orRes = await callOpenRouterChat({
      prompt: schedPrompt,
      expectJson: true,
      imageDataUrl: `data:${params.image.mimeType};base64,${params.image.base64Data}`,
    });
    const parsed = safeParseJson<ParsedScheduleJson>(orRes?.text);
    if (orRes && parsed?.classes?.length) {
      return {
        ...mapParsedSchedule(parsed, params.weekStart, orRes.modelUsed),
        tokenUsage: resolveTokenUsage(orRes.usage, schedPrompt, orRes.text),
      };
    }
  }

  throw new Error(
    'Gagal membaca jadwal dari gambar KRS. Pastikan foto jelas atau ketik jadwal Anda secara manual.'
  );
}

// =========================================================================
// 4. MULTI-TURN STUDY ASSISTANT CHAT
// =========================================================================
export interface AssistantChatResponse {
  reply: string;
  offTopic: boolean;
  proposedActions: ProposedAction[];
  memoryNote: string | null;
  feedbackEval: FeedbackEvaluation | null;
  mode: 'live' | 'simulator';
  modelUsed: string;
  tokenUsage: TokenUsage;
}

export async function runStudyAssistantChat(params: {
  message: string;
  priorMessages: ChatMessage[];
  data: SemesterData;
  today: string;
  aliasId: string;
  locale: Locale;
  memories: MemoryNote[];
  learnedRules: LearnedRule[];
  pastSummary: string;
  modelId: string;
  userId?: string;
  semesterId?: string;
}): Promise<AssistantChatResponse> {
  const { sanitized, flaggedInjection } = sanitizeForAi(params.message, params.aliasId);
  const lower = sanitized.toLowerCase();

  if (flaggedInjection) {
    return {
      reply:
        params.locale === 'en'
          ? 'This message contains instruction patterns that cannot be executed. Ask about your courses, schedule, deadlines, or study sessions.'
          : 'Pesan ini mengandung pola instruksi yang tidak dapat dijalankan. Ajukan pertanyaan seputar mata kuliah, jadwal, tenggat, atau sesi belajar.',
      offTopic: true,
      proposedActions: [],
      memoryNote: null,
      feedbackEval: null,
      mode: 'simulator',
      modelUsed: 'Safety Guard',
      tokenUsage: ZERO_TOKENS,
    };
  }

  const hasStudyTerm =
    STUDY_TOPIC_RE.test(lower) ||
    params.data.courses.some((c) => lower.includes(c.course_code.toLowerCase()));
  if (OFF_TOPIC_RE.test(lower) && !hasStudyTerm && !FEEDBACK_CUE_RE.test(lower)) {
    return {
      reply:
        params.locale === 'en'
          ? 'I only handle study planning, schedules, RPS, academic calendars, deadlines, and course materials. 0 AI tokens used.'
          : 'Saya hanya membantu perencanaan belajar, jadwal kuliah, RPS, kalender akademik, tenggat, dan materi kuliah. 0 token terpakai.',
      offTopic: true,
      proposedActions: [],
      memoryNote: null,
      feedbackEval: null,
      mode: 'simulator',
      modelUsed: 'Domain Guard',
      tokenUsage: ZERO_TOKENS,
    };
  }

  const simulateReply = (): AssistantChatResponse => {
    let feedbackEval: FeedbackEvaluation | null = null;
    if (FEEDBACK_CUE_RE.test(lower)) {
      if (isUnsafeLearnedRule(sanitized)) {
        feedbackEval = {
          accepted: false,
          reason:
            params.locale === 'en'
              ? 'Rule violates safety or scheduling bounds.'
              : 'Masukan melanggar batas keamanan atau aturan jadwal.',
          category: 'rejected',
        };
      } else {
        const isShort = /singkat|ringkas|poin|too\s+long/.test(lower);
        const rule = isShort
          ? params.locale === 'en'
            ? 'Keep answers concise with bullet points.'
            : 'Berikan jawaban ringkas berbentuk poin.'
          : sanitized.slice(0, 120);
        feedbackEval = {
          accepted: true,
          reason:
            params.locale === 'en'
              ? 'Saved as an active preference rule.'
              : 'Disimpan sebagai aturan preferensi aktif.',
          category: isShort ? 'formatting' : 'preference',
          learnedRule: rule,
        };
      }
    }

    if (/ingat|memori|preferensi|remember|memory/.test(lower)) {
      const memList = params.memories.length
        ? params.memories.map((m) => `- ${m.text}`).join('\n')
        : params.locale === 'en'
          ? 'No saved memory notes yet.'
          : 'Belum ada catatan memori tersimpan.';
      return {
        reply:
          params.locale === 'en'
            ? `Here are the memory notes saved for this semester:\n${memList}`
            : `Berikut catatan memori yang tersimpan pada semester ini:\n${memList}`,
        offTopic: false,
        proposedActions: [],
        memoryNote: null,
        feedbackEval,
        mode: 'simulator',
        modelUsed: 'Local Simulator',
        tokenUsage: ZERO_TOKENS,
      };
    }

    const nextDeadline = [...params.data.deadlines]
      .filter((d) => !d.completed)
      .sort((a, b) => a.due_date.localeCompare(b.due_date))[0];
    const proposedActions: ProposedAction[] = [];

    let memoryNote: string | null = null;
    if (/lebih\s+suka|saya\s+sulit|aku\s+susah|prefer|struggle/.test(lower)) {
      memoryNote = sanitized.slice(0, 140);
    }

    if (
      /buatkan\s+sesi|jadwalkan|tambah\s+sesi|schedule\s+a\s+session|add\s+session/.test(lower) &&
      params.data.courses.length > 0
    ) {
      const matchedCourse =
        params.data.courses.find((c) => lower.includes(c.course_code.toLowerCase())) ||
        params.data.courses[0];
      const slot = findNextFreeSlot(params.data, 60, params.today, params.learnedRules);
      if (slot) {
        proposedActions.push({
          type: 'session',
          course_code: matchedCourse.course_code,
          topic: `Latihan terarah ${matchedCourse.course_code}`,
          date: slot.date,
          start_time: slot.start_time,
          duration_min: 60,
          location: 'Rumah',
        });
      }
    }

    const pendingCount = params.data.studyPlan.filter((s) => s.status === 'pending').length;
    let reply = '';
    if (proposedActions.length > 0) {
      const act = proposedActions[0];
      reply =
        params.locale === 'en'
          ? `I found an open slot without overlapping classes or calendar holidays: **${act.course_code}** on **${act.date}** (${act.start_time}, 60 min). Reply "yes" or click Apply below to add it.`
          : `Saya menemukan slot kosong tanpa bentrok kelas atau hari libur kalender: **${act.course_code}** pada **${act.date}** (${act.start_time}, 60 menit). Balas "iya" atau tekan Terapkan di bawah untuk menambahkan.`;
    } else if (nextDeadline) {
      reply =
        params.locale === 'en'
          ? `Your nearest priority is **${nextDeadline.course_code}: ${nextDeadline.title}** (due ${nextDeadline.due_date}). You currently have **${pendingCount} pending study sessions** and **${params.data.courses.length} courses** in this semester. Ask me to schedule a 60-minute prep session if you want a concrete slot.`
          : `Prioritas terdekat Anda adalah **${nextDeadline.course_code}: ${nextDeadline.title}** (jatuh tempo ${nextDeadline.due_date}). Saat ini ada **${pendingCount} sesi belajar tertunda** dari **${params.data.courses.length} mata kuliah**. Minta saya buatkan sesi 60 menit jika Anda butuh slot otomatis.`;
    } else {
      reply =
        params.locale === 'en'
          ? `You have ${params.data.courses.length} courses registered and ${pendingCount} pending study sessions. Upload your RPS, Academic Calendar, or class schedule in Semester Setup so I can plan accurately.`
          : `Anda memiliki ${params.data.courses.length} mata kuliah dan ${pendingCount} sesi tertunda. Unggah RPS, Kalender Akademik, dan jadwal kuliah di halaman Setup Semester agar rekomendasi lebih akurat.`;
    }

    return {
      reply,
      offTopic: false,
      proposedActions,
      memoryNote,
      feedbackEval,
      mode: 'simulator',
      modelUsed: 'Local Simulator',
      tokenUsage: ZERO_TOKENS,
    };
  };

  const contextJson = buildSemesterContextJson(params.data, params.today, params.aliasId);
  const sysPrompt = buildAssistantSystemPrompt({
    locale: params.locale,
    memories: params.memories,
    learnedRules: params.learnedRules,
    pastSummary: params.pastSummary,
  });

  const historyText = params.priorMessages
    .filter((m) => !m.skip)
    .slice(-12)
    .map((m) => `${m.role === 'user' ? 'Student' : 'Assistant'}: ${sanitizeForAi(m.text, params.aliasId).sanitized}`)
    .join('\n');

  const needsMaterialLookup =
    params.data.materials.length > 0 &&
    /\b(materi|bab|slide|modul|jelaskan|ringkas|rumus|konsep|definisi|latihan|explain|summarize|chapter|notes|topic|formula|concept|ujian|uts|uas)\b/i.test(
      sanitized
    );

  const ragChunkContext = needsMaterialLookup
    ? (
        await retrieveMaterialContext({
          userId: params.userId,
          semesterId: params.semesterId,
          query: sanitized,
          mode: 'question',
          materials: params.data.materials,
          aliasId: params.aliasId,
          topK: 4,
          retrievalPreference: 'auto',
        })
      ).promptContext
    : '';

  const prompt = [
    `SEMESTER_CONTEXT_JSON:\n${contextJson}`,
    ragChunkContext ? `RELEVANT_MATERIAL_CHUNKS:\n${ragChunkContext}` : '',
    `RECENT_HISTORY:\n${historyText || '(new chat)'}`,
    `NEW_STUDENT_MESSAGE:\n${sanitized}`,
    'Return strict JSON with keys: reply (string), offTopic (boolean), memoryNote (string or null; null unless student states a new concrete preference, never "none" or "no preferences"), proposedActions (array of {type, course_code, topic, date, start_time, duration_min, location, title, kind, due_date}), feedbackAccepted (boolean optional), feedbackReason (string optional), feedbackCategory (string optional), learnedRule (string optional).',
  ]
    .filter(Boolean)
    .join('\n\n');

  const result = await callTextWithFallback({
    prompt,
    systemInstruction: sysPrompt,
    expectJson: true,
    geminiModelId: params.modelId,
  });

  if (!result) return simulateReply();

  const parsed = safeParseJson<{
    reply: string;
    offTopic: boolean;
    memoryNote?: string | null;
    proposedActions?: ProposedAction[];
    feedbackAccepted?: boolean;
    feedbackReason?: string;
    feedbackCategory?: string;
    learnedRule?: string;
  }>(result.text);

  if (!parsed?.reply) return simulateReply();

  let feedbackEval: FeedbackEvaluation | null = null;
  if (parsed.learnedRule && parsed.feedbackAccepted !== undefined) {
    const safe = parsed.feedbackAccepted && !isUnsafeLearnedRule(parsed.learnedRule, sanitized);
    feedbackEval = {
      accepted: safe,
      reason: parsed.feedbackReason || (safe ? 'Aturan preferensi disimpan.' : 'Aturan ditolak.'),
      category: safe
        ? ((parsed.feedbackCategory as FeedbackEvaluation['category']) || 'preference')
        : 'rejected',
      learnedRule: safe ? parsed.learnedRule : undefined,
    };
  }

  const rawMem = typeof parsed.memoryNote === 'string' ? parsed.memoryNote.trim() : '';
  const isEmptyMetaMemory =
    !rawMem ||
    /^(null|none|n\/a|-|\(none\)|tidak ada|belum ada)$/i.test(rawMem) ||
    /\b(no\s+(saved\s+|active\s+)?(preferences?|memories|notes?)|tidak\s+ada\s+(preferensi|memori|catatan)|belum\s+ada\s+(preferensi|memori|catatan)|none\s+(recorded|saved|found))\b/i.test(
      rawMem
    );

  return {
    reply: parsed.reply,
    offTopic: Boolean(parsed.offTopic),
    proposedActions: Array.isArray(parsed.proposedActions) ? parsed.proposedActions : [],
    memoryNote: isEmptyMetaMemory ? null : rawMem.slice(0, 180),
    feedbackEval,
    mode: 'live',
    modelUsed: result.modelUsed,
    tokenUsage: resolveTokenUsage(result.usage, `${sysPrompt}\n\n${prompt}`, result.text),
  };
}

// =========================================================================
// 5. MATERIALS AI, LOCATION ADVICE, SESSION GEN, VERIFIER, BENCHMARK
// =========================================================================
export async function runMaterialAi(params: {
  mode: 'summarize' | 'question' | 'generate_sessions';
  question: string;
  materials: MaterialItem[];
  locale: Locale;
  modelId: string;
  aliasId: string;
  userId?: string;
  semesterId?: string;
  courseCode?: string;
  filename?: string;
  retrievalPreference?: RagRetrievalPreference;
}): Promise<{
  answer: string;
  mode: 'live' | 'simulator';
  modelUsed: string;
  tokenUsage: TokenUsage;
  ragMeta: RagRetrievalMeta;
}> {
  if (
    params.mode === 'question' &&
    OFF_TOPIC_RE.test(params.question) &&
    !STUDY_TOPIC_RE.test(params.question)
  ) {
    const sourceChars = params.materials.reduce((s, m) => s + (m.content?.length || 0), 0);
    return {
      answer:
        params.locale === 'en'
          ? 'Only questions related to your uploaded study materials are accepted. 0 AI tokens used.'
          : 'Hanya pertanyaan seputar materi kuliah yang diterima. 0 token terpakai.',
      mode: 'simulator',
      modelUsed: 'Domain Guard',
      tokenUsage: ZERO_TOKENS,
      ragMeta: {
        strategy: 'hybrid-rag',
        executionPath: 'full-context',
        reason: 'below_threshold',
        chunksRetrieved: 0,
        totalChunksScanned: 0,
        sourceChars,
        sentChars: 0,
        citations: [],
      },
    };
  }

  const retrieval = await retrieveMaterialContext({
    userId: params.userId,
    semesterId: params.semesterId,
    query: sanitizeForAi(params.question, params.aliasId).sanitized,
    mode: params.mode,
    materials: params.materials,
    courseCode: params.courseCode,
    filename: params.filename,
    aliasId: params.aliasId,
    retrievalPreference: params.retrievalPreference,
  });

  const simulate = () => {
    const first = retrieval.ragMeta.citations[0];
    if (!first && !params.materials[0]) {
      return {
        answer: params.locale === 'en' ? 'Upload a course material first.' : 'Unggah materi kuliah terlebih dahulu.',
        mode: 'simulator' as const,
        modelUsed: 'Local Simulator',
        tokenUsage: ZERO_TOKENS,
        ragMeta: retrieval.ragMeta,
      };
    }
    const label = first ? `${first.filename} [${first.ref}]` : params.materials[0].filename;
    const excerpt = first
      ? first.excerpt
      : params.materials[0].content.split(/\.\s+/).slice(0, 3).join('. ');
    if (params.mode === 'summarize') {
      return {
        answer:
          params.locale === 'en'
            ? `Summary from retrieved chunks (**${label}**):\n\n${excerpt}`
            : `Ringkasan dari potongan relevan (**${label}**):\n\n${excerpt}`,
        mode: 'simulator' as const,
        modelUsed: 'Local Simulator',
        tokenUsage: ZERO_TOKENS,
        ragMeta: retrieval.ragMeta,
      };
    }
    if (params.mode === 'generate_sessions') {
      const code = first?.course_code || params.materials[0].course_code;
      return {
        answer:
          params.locale === 'en'
            ? `Recommended study plan from **${code}**:\n1. Review retrieved concepts from ${label} (60 min).\n2. Practice worked problems without notes (60 min).`
            : `Rekomendasi sesi belajar dari **${code}**:\n1. Tinjau konsep relevan dari ${label} (60 menit).\n2. Latihan soal mandiri tanpa catatan (60 menit).`,
        mode: 'simulator' as const,
        modelUsed: 'Local Simulator',
        tokenUsage: ZERO_TOKENS,
        ragMeta: retrieval.ragMeta,
      };
    }
    return {
      answer:
        params.locale === 'en'
          ? `Based on **${label}**: ${excerpt}`
          : `Berdasarkan **${label}**: ${excerpt}`,
      mode: 'simulator' as const,
      modelUsed: 'Local Simulator',
      tokenUsage: ZERO_TOKENS,
      ragMeta: retrieval.ragMeta,
    };
  };

  const citationRule =
    retrieval.ragMeta.citations.length > 0
      ? ' Cite the exact source markers like [S1], [S2] inline when referencing retrieved chunks.'
      : '';

  const taskPrompt =
    params.mode === 'summarize'
      ? `Summarize the key concepts concisely as bullet points.${citationRule}`
      : params.mode === 'generate_sessions'
        ? `Propose 2 to 3 focused 60-minute study sessions based on these chunks.${citationRule}`
        : `Answer the student question using only the retrieved material chunks: ${sanitizeForAi(params.question, params.aliasId).sanitized}.${citationRule}`;

  const contextHeader =
    retrieval.ragMeta.executionPath === 'full-context' ? 'MATERIAL_CONTEXT' : 'RETRIEVED_MATERIAL_CHUNKS';
  const fullPrompt = `${contextHeader}:\n${retrieval.promptContext}\n\nTASK:\n${taskPrompt}\nLanguage: ${params.locale === 'en' ? 'English' : 'Bahasa Indonesia'}. No em dashes, no emojis.`;
  const result = await callTextWithFallback({
    prompt: fullPrompt,
    geminiModelId: params.modelId,
  });

  if (!result) return simulate();
  return {
    answer: result.text,
    mode: 'live',
    modelUsed: result.modelUsed,
    tokenUsage: resolveTokenUsage(result.usage, fullPrompt, result.text),
    ragMeta: retrieval.ragMeta,
  };
}

export async function runQualityVerifier(params: {
  data: SemesterData;
  locale: Locale;
  modelId: string;
}): Promise<{ verdicts: Record<string, LlmVerdict>; summary: string; mode: 'live' | 'simulator'; modelUsed: string; tokenUsage: TokenUsage }> {
  const report = runDeterministicValidation(params.data);
  const verdicts: Record<string, LlmVerdict> = {};

  report.rowReports
    .filter((r) => r.table === 'Study Plan' && !r.ok)
    .forEach((r) => {
      verdicts[r.uid] = {
        verdict: 'bad',
        dimension: r.issues[0]?.dimension || 'Kesesuaian Aturan',
        reason: r.issues.map((i) => i.detail).join(' '),
      };
    });

  const verifierPrompt = `Audit these study sessions for hidden scheduling, privacy, or relevance flaws. Return strict JSON: { "summary": string, "flagged": [{ "uid": string, "reason": string, "dimension": "Relevansi"|"Kesesuaian Aturan"|"Konsistensi"|"Ketepatan Format"|"Keunikan Data"|"Kepatuhan Privasi" }] }.\n${JSON.stringify(params.data.studyPlan.slice(0, 30))}`;
  const result = await callTextWithFallback({
    prompt: verifierPrompt,
    expectJson: true,
    geminiModelId: params.modelId,
  });

  if (!result) {
    return {
      verdicts,
      summary:
        params.locale === 'en'
          ? `Quality score ${report.score}%. ${report.badRows} rows need attention (local rule verifier).`
          : `Skor kualitas ${report.score}%. ${report.badRows} baris perlu perbaikan (verifier lokal).`,
      mode: 'simulator',
      modelUsed: 'Local Verifier',
      tokenUsage: ZERO_TOKENS,
    };
  }

  const parsed = safeParseJson<{
    summary?: string;
    flagged?: { uid: string; reason: string; dimension?: LlmVerdict['dimension'] }[];
  }>(result.text);

  (parsed?.flagged || []).forEach((f) => {
    verdicts[f.uid] = {
      verdict: 'bad',
      dimension: f.dimension || 'Kesesuaian Aturan',
      reason: f.reason,
    };
  });

  return {
    verdicts,
    summary: parsed?.summary || `Audit selesai pada ${params.data.studyPlan.length} sesi belajar.`,
    mode: 'live',
    modelUsed: result.modelUsed,
    tokenUsage: resolveTokenUsage(result.usage, verifierPrompt, result.text),
  };
}

export async function runModelBenchmark(params: {
  modelId: string;
  data: SemesterData;
  today: string;
  aliasId: string;
}): Promise<{
  latencyMs: number;
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
  answer: string;
  mode: 'live' | 'simulator';
}> {
  const ctx = buildSemesterContextJson(params.data, params.today, params.aliasId);
  const prompt = `DATA:\n${ctx}\n\nSebutkan 1 mata kuliah paling prioritas dan alasannya dalam 2 kalimat singkat.`;
  const price = MODEL_PRICES.find((p) => p.id === params.modelId) || MODEL_PRICES[0];

  const liveRes =
    params.modelId === 'groq:auto'
      ? await callGroqChat({ prompt })
      : params.modelId === 'openrouter/free'
        ? await callOpenRouterChat({ prompt })
        : await callGeminiText({ prompt, modelId: params.modelId });

  if (!liveRes) {
    const inTok = Math.ceil(ctx.length / 4) + 200;
    const outTok = 180;
    return {
      latencyMs: 42,
      inputTokens: inTok,
      outputTokens: outTok,
      costUsd: (inTok * price.inputPerMillionUsd + outTok * price.outputPerMillionUsd) / 1e6,
      answer: `Simulasi lokal: API key untuk ${params.modelId} belum dikonfigurasi di server.`,
      mode: 'simulator',
    };
  }

  const inputTokens = liveRes.usage.inputTokens || Math.ceil(ctx.length / 4);
  const outputTokens = liveRes.usage.outputTokens || 120;
  const costUsd =
    (inputTokens * price.inputPerMillionUsd + outputTokens * price.outputPerMillionUsd) / 1e6;

  return {
    latencyMs: liveRes.latencyMs,
    inputTokens,
    outputTokens,
    costUsd,
    answer: liveRes.text,
    mode: 'live',
  };
}

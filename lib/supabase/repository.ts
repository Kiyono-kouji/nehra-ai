import 'server-only';
import { cookies } from 'next/headers';
import { isSupabaseConfigured, getServiceStatus } from '@/lib/config/env';
import { getPlanDefinition, isPaidPlanActive, PLAN_DEFINITIONS } from '@/lib/config/plans';
import { computeUnitEconomics, DEFAULT_ECONOMICS_INPUTS } from '@/lib/domain/economics';
import { ISO_DATE_RE, normalizeDayOfWeek } from '@/lib/domain/time';
import type {
  AdminInsightsSnapshot,
  PaymentOrder,
  PlanId,
  SemesterProfile,
  TokenUsage,
  UserProfile,
  UserRole,
} from '@/lib/types/domain';
import { indexSemesterMaterialsForRag } from '@/lib/ai/rag-engine';
import { createSupabaseAdminClient, createSupabaseServerClient } from './server';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const defaultSemesterLocks = new Map<string, Promise<SemesterProfile | null>>();

export type SyncableSectionKey =
  | 'courses'
  | 'schedule'
  | 'studyPlan'
  | 'deadlines'
  | 'materials'
  | 'locations'
  | 'chatSessions'
  | 'memories'
  | 'learnedRules'
  | 'documents';

const ALL_SECTION_KEYS: SyncableSectionKey[] = [
  'courses',
  'schedule',
  'studyPlan',
  'deadlines',
  'materials',
  'locations',
  'chatSessions',
  'memories',
  'learnedRules',
  'documents',
];

function safeIsoDate(val: string | null | undefined, fallback = '2026-11-24'): string {
  return val && ISO_DATE_RE.test(val) ? val : fallback;
}

function clampSks(val: number | undefined): number {
  const n = Math.round(Number(val) || 2);
  return Math.max(1, Math.min(6, n));
}

export interface FastAuthUser {
  id: string;
  email: string;
  user_metadata: Record<string, unknown>;
}

/**
 * Verifies JWT locally via JWKS (getClaims) before falling back to GoTrue network getUser().
 */
export async function getAuthenticatedSupabaseUser(): Promise<FastAuthUser | null> {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return null;

  const claimsRes = await supabase.auth.getClaims();
  if (!claimsRes.error && claimsRes.data?.claims?.sub) {
    const claims = claimsRes.data.claims as Record<string, unknown>;
    return {
      id: String(claims.sub),
      email: typeof claims.email === 'string' ? claims.email : '',
      user_metadata:
        claims.user_metadata && typeof claims.user_metadata === 'object'
          ? (claims.user_metadata as Record<string, unknown>)
          : {},
    };
  }

  // Fallback only when getClaims failed (e.g. expired token requiring refresh)
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) return null;
  return {
    id: data.user.id,
    email: data.user.email || '',
    user_metadata: (data.user.user_metadata as Record<string, unknown>) || {},
  };
}

export interface ApiAuthResult {
  userId: string;
  email: string;
  mode: 'supabase' | 'demo';
}

export async function requireApiAuth(): Promise<ApiAuthResult | null> {
  if (isSupabaseConfigured()) {
    const user = await getAuthenticatedSupabaseUser();
    if (!user) return null;
    return {
      userId: user.id,
      email: user.email || '',
      mode: 'supabase',
    };
  }

  const cookieStore = await cookies();
  const demoPlan = cookieStore.get('nehra_demo_session')?.value;
  if (demoPlan === 'free' || demoPlan === 'pro') {
    return {
      userId: `demo_${demoPlan}`,
      email: demoPlan === 'pro' ? 'mahasiswa@kampus.ac.id' : 'starter@kampus.ac.id',
      mode: 'demo',
    };
  }

  return null;
}

export async function createSemesterInSupabase(
  userId: string,
  params: {
    name: string;
    startDate: string;
    endDate?: string;
    weekStart: string;
    isActive?: boolean;
  }
): Promise<SemesterProfile | null> {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return null;

  const startDate = safeIsoDate(params.startDate, '2026-09-01');
  const endDate = safeIsoDate(params.endDate, '2026-12-20');
  const weekStart = safeIsoDate(params.weekStart, '2026-11-23');

  if (params.isActive) {
    await supabase.from('semesters').update({ is_active: false }).eq('user_id', userId);
  }

  const { data: created, error } = await supabase
    .from('semesters')
    .insert({
      user_id: userId,
      name: params.name.trim() || 'Ganjil 2026/2027',
      start_date: startDate,
      end_date: endDate,
      week_start: weekStart,
      active_date: weekStart,
      academic_calendar_json: {},
      recall_across_chats: true,
      enable_feedback_learning: true,
      is_active: Boolean(params.isActive),
    })
    .select('*')
    .single();

  if (error || !created) return null;

  const [chatRes, profileRes] = await Promise.all([
    supabase
      .from('chat_sessions')
      .insert({
        semester_id: created.id,
        user_id: userId,
        title: 'Obrolan Perdana',
        messages_json: [],
        pending_actions_json: [],
      })
      .select('*')
      .single(),
    supabase.from('profiles').select('alias_id').eq('id', userId).maybeSingle(),
  ]);

  const firstChat = chatRes.data;
  const aliasId = profileRes.data?.alias_id || `STUDENT_${userId.slice(0, 6).toUpperCase()}`;

  return {
    id: created.id,
    name: created.name,
    startDate: created.start_date,
    endDate: created.end_date,
    weekStart: created.week_start,
    today: created.active_date,
    data: {
      user: { user_id: aliasId, privacy_protected: true },
      courses: [],
      schedule: [],
      studyPlan: [],
      deadlines: [],
      materials: [],
      locations: [],
      calendar: null,
      documents: [],
    },
    chatSessions: firstChat
      ? [
          {
            id: firstChat.id,
            title: firstChat.title,
            messages: [],
            pending: [],
            createdAt: firstChat.created_at,
            updatedAt: firstChat.updated_at,
          },
        ]
      : [],
    activeChatId: firstChat?.id || '',
    memories: [],
    recallAcrossChats: true,
    learnedRules: [],
    enableFeedbackLearning: true,
    activeLocation: 'Kampus',
    llmVerdicts: {},
  };
}

function groupBySemesterId<T extends { semester_id: string }>(rows: T[] | null | undefined): Map<string, T[]> {
  const map = new Map<string, T[]>();
  for (const row of rows || []) {
    const list = map.get(row.semester_id);
    if (list) list.push(row);
    else map.set(row.semester_id, [row]);
  }
  return map;
}

/**
 * Fetches full user workspace in 2 parallel RTT waves regardless of semester count.
 */
export async function fetchUserWorkspace(
  userId: string,
  email: string,
  metadata?: { full_name?: string; campus?: string; onboarding_completed?: boolean }
): Promise<{
  user: UserProfile;
  semesters: SemesterProfile[];
  activeSemesterId: string;
  orders: PaymentOrder[];
} | null> {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return null;

  // Wave 1: profiles, semesters, payment_orders in parallel
  const [profileQuery, semestersQuery, ordersQuery] = await Promise.all([
    supabase.from('profiles').select('*').eq('id', userId).maybeSingle(),
    supabase
      .from('semesters')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: true }),
    supabase
      .from('payment_orders')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false }),
  ]);

  let profileRow = profileQuery.data;
  if (!profileRow) {
    const fallbackName = metadata?.full_name || email.split('@')[0] || 'Mahasiswa';
    const aliasId = `STUDENT_${userId.replace(/-/g, '').slice(0, 6).toUpperCase()}`;
    const { data: inserted } = await supabase
      .from('profiles')
      .upsert(
        {
          id: userId,
          full_name: fallbackName,
          campus: metadata?.campus || '',
          alias_id: aliasId,
        },
        { onConflict: 'id' }
      )
      .select('*')
      .single();
    profileRow = inserted;
  }

  const user: UserProfile = {
    id: userId,
    fullName: profileRow?.full_name || metadata?.full_name || email.split('@')[0] || 'Mahasiswa',
    email,
    campus: profileRow?.campus || metadata?.campus || '',
    aliasId: profileRow?.alias_id || `STUDENT_${userId.replace(/-/g, '').slice(0, 6).toUpperCase()}`,
    plan: (profileRow?.plan as PlanId) || 'free',
    planExpiresAt: profileRow?.plan_expires_at || null,
    usage: {
      aiTokens: Number(profileRow?.usage_ai_tokens || 0),
      inputTokens: Number(profileRow?.usage_input_tokens || 0),
      outputTokens: Number(profileRow?.usage_output_tokens || 0),
      aiChats: Number(profileRow?.usage_ai_chats || 0),
      imageScans: Number(profileRow?.usage_image_scans || 0),
      materialQueries: Number(profileRow?.usage_material_queries || 0),
      verifierRuns: Number(profileRow?.usage_verifier_runs || 0),
    },
    preferredLocale: profileRow?.preferred_locale === 'en' ? 'en' : 'id',
    preferredTheme: profileRow?.preferred_theme === 'dark' ? 'dark' : 'light',
    authMode: 'supabase',
    role: profileRow?.role === 'admin' ? 'admin' : 'student',
    onboardingCompleted: Boolean(metadata?.onboarding_completed),
  };

  const semesterRows = semestersQuery.data || [];
  const semesters: SemesterProfile[] = [];
  let activeSemesterId = '';

  if (semesterRows.length === 0) {
    let lock = defaultSemesterLocks.get(userId);
    if (!lock) {
      lock = (async () => {
        const { count } = await supabase
          .from('semesters')
          .select('id', { count: 'exact', head: true })
          .eq('user_id', userId);
        if ((count || 0) > 0) return null;
        return createSemesterInSupabase(userId, {
          name: 'Ganjil 2026/2027',
          startDate: '2026-09-01',
          endDate: '2026-12-20',
          weekStart: '2026-11-23',
          isActive: true,
        });
      })().finally(() => {
        defaultSemesterLocks.delete(userId);
      });
      defaultSemesterLocks.set(userId, lock);
    }
    const created = await lock;
    if (created) {
      semesters.push(created);
      activeSemesterId = created.id;
    } else {
      const retry = await fetchUserWorkspace(userId, email, metadata);
      if (retry) return retry;
    }
  } else {
    const semesterIds = semesterRows.map((s) => s.id);

    // Wave 2: batch-fetch all 10 child tables across all semesterIds in one parallel wave
    const [
      coursesRes,
      schedRes,
      planRes,
      dlRes,
      matRes,
      chatRes,
      memRes,
      ruleRes,
      docRes,
    ] = await Promise.all([
      supabase.from('courses').select('*').in('semester_id', semesterIds),
      supabase.from('class_schedules').select('*').in('semester_id', semesterIds),
      supabase
        .from('study_sessions')
        .select('*')
        .in('semester_id', semesterIds)
        .order('date_iso', { ascending: true }),
      supabase
        .from('deadlines')
        .select('*')
        .in('semester_id', semesterIds)
        .order('due_date', { ascending: true }),
      supabase.from('materials').select('*').in('semester_id', semesterIds),
      supabase
        .from('chat_sessions')
        .select('*')
        .in('semester_id', semesterIds)
        .order('updated_at', { ascending: false }),
      supabase
        .from('memory_notes')
        .select('*')
        .in('semester_id', semesterIds)
        .order('created_at', { ascending: true }),
      supabase
        .from('learned_rules')
        .select('*')
        .in('semester_id', semesterIds)
        .order('created_at', { ascending: true }),
      supabase
        .from('semester_documents')
        .select('*')
        .in('semester_id', semesterIds)
        .order('created_at', { ascending: false }),
    ]);

    const coursesBySem = groupBySemesterId(coursesRes.data);
    const schedBySem = groupBySemesterId(schedRes.data);
    const planBySem = groupBySemesterId(planRes.data);
    const dlBySem = groupBySemesterId(dlRes.data);
    const matBySem = groupBySemesterId(matRes.data);
    const chatBySem = groupBySemesterId(chatRes.data);
    const memBySem = groupBySemesterId(memRes.data);
    const ruleBySem = groupBySemesterId(ruleRes.data);
    const docBySem = groupBySemesterId(docRes.data);

    for (const s of semesterRows) {
      if (s.is_active) activeSemesterId = s.id;
      const chats = (chatBySem.get(s.id) || []).map((c) => ({
        id: c.id,
        title: c.title,
        messages: Array.isArray(c.messages_json) ? c.messages_json : [],
        pending: Array.isArray(c.pending_actions_json) ? c.pending_actions_json : [],
        createdAt: c.created_at,
        updatedAt: c.updated_at,
      }));
      const activeLoc = 'Kampus';

      semesters.push({
        id: s.id,
        name: s.name,
        startDate: s.start_date,
        endDate: s.end_date,
        weekStart: s.week_start || '2026-11-23',
        today: s.active_date || s.week_start || '2026-11-24',
        data: {
          user: { user_id: user.aliasId, privacy_protected: true },
          courses: (coursesBySem.get(s.id) || []).map((c) => ({
            id: c.id,
            course_code: c.course_code,
            course_name: c.course_name,
            sks: Number(c.sks),
            lecturer: c.lecturer || '',
            exam_date: c.exam_date || null,
            rps_topics: Array.isArray(c.rps_topics_json) ? c.rps_topics_json : [],
          })),
          schedule: (schedBySem.get(s.id) || []).map((c) => ({
            id: c.class_code || c.id,
            course_code: c.course_code,
            course_name: c.course_name,
            sks: Number(c.sks),
            day: c.day_of_week,
            date: c.date_iso,
            start_time: c.start_time,
            end_time: c.end_time,
            duration_min: Number(c.duration_min),
            room: c.room,
          })),
          studyPlan: (planBySem.get(s.id) || []).map((sp) => ({
            _uid: sp.id,
            session_id: sp.session_code,
            course_code: sp.course_code,
            topic: sp.topic,
            date: sp.date_iso,
            start_time: sp.start_time,
            end_time: sp.end_time,
            planned_min: Number(sp.planned_min),
            actual_min: Number(sp.actual_min),
            remaining_min: Number(sp.remaining_min),
            status: sp.status,
            change: sp.change_type,
            location: sp.location_label,
            origin_session_id: sp.origin_session_id || null,
            rescheduled_to: sp.rescheduled_to_json || null,
            test_sks: sp.test_sks ?? null,
          })),
          deadlines: (dlBySem.get(s.id) || []).map((d) => ({
            id: d.id,
            course_code: d.course_code,
            sks: Number(d.sks),
            type: d.kind,
            title: d.title,
            due_date: d.due_date,
            priority: d.priority,
            completed: Boolean(d.is_completed),
          })),
          materials: (matBySem.get(s.id) || []).map((m) => ({
            id: m.id,
            course_code: m.course_code,
            filename: m.filename,
            format: m.format,
            sections: Number(m.sections_count),
            location_ref: m.location_ref || '',
            content: m.content || '',
          })),
          locations: [],
          calendar:
            s.academic_calendar_json && Object.keys(s.academic_calendar_json).length > 0
              ? s.academic_calendar_json
              : null,
          documents: (docBySem.get(s.id) || []).map((d) => ({
            id: d.id,
            doc_type: d.doc_type,
            filename: d.filename,
            mime_type: d.mime_type || 'text/plain',
            created_at: d.created_at,
            summary: d.extracted_json?.summary || '',
          })),
        },
        chatSessions: chats,
        activeChatId: chats[0]?.id || '',
        memories: (memBySem.get(s.id) || []).map((m) => ({
          id: m.id,
          text: m.content,
          sourceChatId: m.source_chat_id || null,
          createdAt: m.created_at,
        })),
        recallAcrossChats: Boolean(s.recall_across_chats),
        learnedRules: (ruleBySem.get(s.id) || []).map((r) => ({
          id: r.id,
          text: r.rule_text,
          category: r.category,
          enabled: Boolean(r.is_enabled),
          sourceFeedback: r.source_feedback || '',
          createdAt: r.created_at,
        })),
        enableFeedbackLearning: Boolean(s.enable_feedback_learning),
        activeLocation: activeLoc,
        llmVerdicts: {},
      });
    }
  }

  if (!activeSemesterId && semesters[0]) {
    activeSemesterId = semesters[0].id;
  }

  const orders: PaymentOrder[] = (ordersQuery.data || []).map((o) => ({
    id: o.id,
    order_id: o.order_id,
    plan_id: o.plan_id,
    gross_amount: Number(o.gross_amount),
    status: o.status,
    snap_token: o.snap_token,
    redirect_url: o.redirect_url,
    payment_type: o.payment_type,
    paid_at: o.paid_at,
    created_at: o.created_at,
  }));

  return { user, semesters, activeSemesterId, orders };
}

export async function setActiveSemesterInSupabase(userId: string, semesterId: string) {
  if (!UUID_RE.test(semesterId)) return;
  const supabase = await createSupabaseServerClient();
  if (!supabase) return;
  await supabase.from('semesters').update({ is_active: false }).eq('user_id', userId);
  await supabase
    .from('semesters')
    .update({ is_active: true })
    .eq('user_id', userId)
    .eq('id', semesterId);
}

export async function saveSemesterToSupabase(
  userId: string,
  semester: SemesterProfile,
  changedKeys?: string[]
) {
  if (!UUID_RE.test(semester.id)) return { ok: false, error: 'Invalid semester UUID.' };
  const supabase = await createSupabaseServerClient();
  if (!supabase) return { ok: false, error: 'Supabase unavailable.' };

  const semId = semester.id;

  // Single query combines ownership check + metadata update (RLS enforces isolation)
  const { data: updatedSem, error: semErr } = await supabase
    .from('semesters')
    .update({
      name: semester.name,
      start_date: safeIsoDate(semester.startDate, '2026-09-01'),
      end_date: safeIsoDate(semester.endDate, '2026-12-20'),
      week_start: safeIsoDate(semester.weekStart, '2026-11-23'),
      active_date: safeIsoDate(semester.today, '2026-11-24'),
      academic_calendar_json: semester.data.calendar || {},
      recall_across_chats: Boolean(semester.recallAcrossChats),
      enable_feedback_learning: Boolean(semester.enableFeedbackLearning),
    })
    .eq('id', semId)
    .eq('user_id', userId)
    .select('id')
    .maybeSingle();

  if (semErr || !updatedSem) return { ok: false, error: 'Semester not found.' };

  const keySet = new Set<SyncableSectionKey>(
    changedKeys && changedKeys.length > 0
      ? (changedKeys.filter((k) =>
          ALL_SECTION_KEYS.includes(k as SyncableSectionKey)
        ) as SyncableSectionKey[])
      : ALL_SECTION_KEYS
  );

  // Skip child-table deletes/inserts entirely when only metadata changed
  if (changedKeys && changedKeys.length === 0) {
    return { ok: true };
  }

  const deleteTasks: PromiseLike<unknown>[] = [];
  if (keySet.has('courses')) deleteTasks.push(supabase.from('courses').delete().eq('semester_id', semId).eq('user_id', userId));
  if (keySet.has('schedule')) deleteTasks.push(supabase.from('class_schedules').delete().eq('semester_id', semId).eq('user_id', userId));
  if (keySet.has('studyPlan')) deleteTasks.push(supabase.from('study_sessions').delete().eq('semester_id', semId).eq('user_id', userId));
  if (keySet.has('deadlines')) deleteTasks.push(supabase.from('deadlines').delete().eq('semester_id', semId).eq('user_id', userId));
  if (keySet.has('materials')) deleteTasks.push(supabase.from('materials').delete().eq('semester_id', semId).eq('user_id', userId));
  if (keySet.has('chatSessions')) deleteTasks.push(supabase.from('chat_sessions').delete().eq('semester_id', semId).eq('user_id', userId));
  if (keySet.has('memories')) deleteTasks.push(supabase.from('memory_notes').delete().eq('semester_id', semId).eq('user_id', userId));
  if (keySet.has('learnedRules')) deleteTasks.push(supabase.from('learned_rules').delete().eq('semester_id', semId).eq('user_id', userId));
  if (keySet.has('documents')) deleteTasks.push(supabase.from('semester_documents').delete().eq('semester_id', semId).eq('user_id', userId));
  await Promise.all(deleteTasks);

  const insertTasks: PromiseLike<unknown>[] = [];

  if (keySet.has('courses')) {
    const seenCourses = new Set<string>();
    const rows = semester.data.courses
      .filter((c) => {
        const code = String(c.course_code || '').toUpperCase().trim();
        if (!code || seenCourses.has(code)) return false;
        seenCourses.add(code);
        return true;
      })
      .map((c) => ({
        semester_id: semId,
        user_id: userId,
        course_code: String(c.course_code).toUpperCase().trim(),
        course_name: String(c.course_name || c.course_code).trim(),
        sks: clampSks(c.sks),
        lecturer: c.lecturer || '',
        exam_date: c.exam_date && ISO_DATE_RE.test(c.exam_date) ? c.exam_date : null,
        rps_topics_json: Array.isArray(c.rps_topics) ? c.rps_topics : [],
      }));
    if (rows.length) insertTasks.push(supabase.from('courses').insert(rows));
  }

  if (keySet.has('schedule')) {
    const rows = semester.data.schedule.map((c) => ({
      semester_id: semId,
      user_id: userId,
      class_code: String(c.id || ''),
      course_code: String(c.course_code || '').toUpperCase(),
      course_name: String(c.course_name || c.course_code),
      sks: clampSks(c.sks),
      day_of_week: normalizeDayOfWeek(c.day),
      date_iso: safeIsoDate(c.date, '2026-11-23'),
      start_time: String(c.start_time || '08:00'),
      end_time: String(c.end_time || '10:00'),
      duration_min: Math.max(15, Number(c.duration_min) || 120),
      room: String(c.room || 'TBD'),
    }));
    if (rows.length) insertTasks.push(supabase.from('class_schedules').insert(rows));
  }

  if (keySet.has('studyPlan')) {
    const validStatuses = new Set(['pending', 'completed', 'partial', 'missed', 'extended']);
    const validChanges = new Set(['original', 'added', 'rescheduled']);
    const rows = semester.data.studyPlan.map((sp) => ({
      semester_id: semId,
      user_id: userId,
      session_code: String(sp.session_id || 'S001'),
      course_code: String(sp.course_code || 'UMUM').toUpperCase(),
      topic: String(sp.topic || 'Belajar mandiri'),
      date_iso: safeIsoDate(sp.date, '2026-11-24'),
      start_time: String(sp.start_time || '09:00'),
      end_time: String(sp.end_time || '10:00'),
      planned_min: Math.max(10, Number(sp.planned_min) || 60),
      actual_min: Math.max(0, Number(sp.actual_min) || 0),
      remaining_min: Math.max(0, Number(sp.remaining_min) || 0),
      status: validStatuses.has(sp.status) ? sp.status : 'pending',
      change_type: validChanges.has(sp.change) ? sp.change : 'added',
      origin_session_id: sp.origin_session_id || null,
      rescheduled_to_json: sp.rescheduled_to || null,
      location_label: String(sp.location || 'Rumah'),
      test_sks: sp.test_sks ?? null,
    }));
    if (rows.length) insertTasks.push(supabase.from('study_sessions').insert(rows));
  }

  if (keySet.has('deadlines')) {
    const validKinds = new Set(['Tugas', 'Ujian', 'Kalender']);
    const validPrios = new Set(['high', 'medium', 'low']);
    const rows = semester.data.deadlines.map((d) => ({
      semester_id: semId,
      user_id: userId,
      course_code: String(d.course_code || 'UMUM').toUpperCase(),
      sks: clampSks(d.sks),
      kind: validKinds.has(d.type) ? d.type : 'Tugas',
      title: String(d.title || 'Tugas'),
      due_date: safeIsoDate(d.due_date, '2026-12-01'),
      priority: validPrios.has(d.priority) ? d.priority : 'medium',
      is_completed: Boolean(d.completed),
    }));
    if (rows.length) insertTasks.push(supabase.from('deadlines').insert(rows));
  }

  if (keySet.has('materials')) {
    const rows = semester.data.materials.map((m) => ({
      semester_id: semId,
      user_id: userId,
      course_code: String(m.course_code || 'UMUM').toUpperCase(),
      filename: String(m.filename || 'Materi.txt'),
      format: String(m.format || 'TXT'),
      sections_count: Math.max(1, Number(m.sections) || 1),
      location_ref: String(m.location_ref || ''),
      content: String(m.content || ''),
    }));
    if (rows.length) insertTasks.push(supabase.from('materials').insert(rows));
  }

  if (keySet.has('chatSessions')) {
    const rows = semester.chatSessions.map((c) => ({
      semester_id: semId,
      user_id: userId,
      title: String(c.title || 'Obrolan Baru'),
      messages_json: Array.isArray(c.messages) ? c.messages : [],
      pending_actions_json: Array.isArray(c.pending) ? c.pending : [],
    }));
    if (rows.length) insertTasks.push(supabase.from('chat_sessions').insert(rows));
  }

  if (keySet.has('memories')) {
    const rows = semester.memories.map((m) => ({
      semester_id: semId,
      user_id: userId,
      content: String(m.text || ''),
      source_chat_id: m.sourceChatId || null,
    }));
    if (rows.length) insertTasks.push(supabase.from('memory_notes').insert(rows));
  }

  if (keySet.has('learnedRules')) {
    const rows = semester.learnedRules.map((r) => ({
      semester_id: semId,
      user_id: userId,
      rule_text: String(r.text || ''),
      category: String(r.category || 'preference'),
      is_enabled: Boolean(r.enabled),
      source_feedback: String(r.sourceFeedback || ''),
    }));
    if (rows.length) insertTasks.push(supabase.from('learned_rules').insert(rows));
  }

  if (keySet.has('documents')) {
    const validDocTypes = new Set(['rps', 'academic_calendar', 'schedule_image', 'schedule_text', 'material']);
    const rows = semester.data.documents.map((d) => ({
      semester_id: semId,
      user_id: userId,
      doc_type: validDocTypes.has(d.doc_type) ? d.doc_type : 'material',
      filename: String(d.filename || 'document'),
      mime_type: String(d.mime_type || 'text/plain'),
      extracted_json: { summary: d.summary || '' },
      raw_text: '',
    }));
    if (rows.length) insertTasks.push(supabase.from('semester_documents').insert(rows));
  }

  if (insertTasks.length) {
    await Promise.all(insertTasks);
  }

  if (keySet.has('materials')) {
    await indexSemesterMaterialsForRag(
      userId,
      semId,
      semester.data.materials,
      semester.data.user?.user_id || 'STUDENT_001'
    );
  }

  return { ok: true };
}

export async function canCreateMoreSemesters(userId: string): Promise<boolean> {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return false;
  const [{ data: profile }, { count }] = await Promise.all([
    supabase.from('profiles').select('plan').eq('id', userId).maybeSingle(),
    supabase.from('semesters').select('id', { count: 'exact', head: true }).eq('user_id', userId),
  ]);
  const plan = getPlanDefinition(profile?.plan);
  return (count || 0) < plan.limits.maxProfiles;
}

export async function recordPendingOrderInDb(params: {
  orderId: string;
  userId: string;
  planId: 'pro' | 'semester';
  grossAmount: number;
  snapToken?: string | null;
  redirectUrl?: string | null;
}) {
  const admin = createSupabaseAdminClient();
  if (!admin) return;
  await admin.from('payment_orders').insert({
    order_id: params.orderId,
    user_id: params.userId,
    plan_id: params.planId,
    gross_amount: params.grossAmount,
    status: 'pending',
    snap_token: params.snapToken || null,
    redirect_url: params.redirectUrl || null,
  });
}

export interface TokenQuotaCheck {
  allowed: boolean;
  used: number;
  limit: number;
  remaining: number;
  planId: PlanId;
}

export async function checkTokenQuota(userId: string): Promise<TokenQuotaCheck> {
  const fallbackLimit = PLAN_DEFINITIONS.free.limits.aiTokens;
  const supabase = await createSupabaseServerClient();
  if (!supabase) {
    return { allowed: true, used: 0, limit: fallbackLimit, remaining: fallbackLimit, planId: 'free' };
  }

  const { data, error } = await supabase
    .from('profiles')
    .select('plan, plan_expires_at, usage_ai_tokens')
    .eq('id', userId)
    .maybeSingle();

  // Graceful fallback before 0005_token_usage.sql migration is applied
  if (error || !data) {
    return { allowed: true, used: 0, limit: fallbackLimit, remaining: fallbackLimit, planId: 'free' };
  }

  const rawPlan: PlanId =
    data.plan === 'pro' || data.plan === 'semester' ? data.plan : 'free';
  const effectivePlan: PlanId =
    rawPlan !== 'free' && isPaidPlanActive(rawPlan, data.plan_expires_at)
      ? rawPlan
      : 'free';
  const limit = PLAN_DEFINITIONS[effectivePlan].limits.aiTokens;
  const used = Math.max(0, Number(data.usage_ai_tokens || 0));

  return {
    allowed: used < limit,
    used,
    limit,
    remaining: Math.max(0, limit - used),
    planId: effectivePlan,
  };
}

export async function recordAiTokenUsage(
  userId: string,
  usage: TokenUsage | undefined,
  legacyField?: 'usage_ai_chats' | 'usage_image_scans' | 'usage_material_queries' | 'usage_verifier_runs'
) {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return;

  const addIn = Math.max(0, Math.round(Number(usage?.inputTokens || 0)));
  const addOut = Math.max(0, Math.round(Number(usage?.outputTokens || 0)));
  const addTotal = Math.max(0, Math.round(Number(usage?.totalTokens || addIn + addOut)));

  const selectCols = legacyField
    ? `usage_ai_tokens, usage_input_tokens, usage_output_tokens, ${legacyField}`
    : 'usage_ai_tokens, usage_input_tokens, usage_output_tokens';

  const { data, error } = await supabase
    .from('profiles')
    .select(selectCols)
    .eq('id', userId)
    .maybeSingle();

  // Fall back to legacy counter if 0005_token_usage.sql hasn't been executed yet
  if (error || !data) {
    if (legacyField) {
      await incrementUsageCounter(userId, legacyField);
    }
    return;
  }

  const rec = data as unknown as Record<string, unknown>;
  const updates: Record<string, number> = {
    usage_ai_tokens: Math.max(0, Number(rec.usage_ai_tokens || 0)) + addTotal,
    usage_input_tokens: Math.max(0, Number(rec.usage_input_tokens || 0)) + addIn,
    usage_output_tokens: Math.max(0, Number(rec.usage_output_tokens || 0)) + addOut,
  };
  if (legacyField) {
    updates[legacyField] = Math.max(0, Number(rec[legacyField] || 0)) + 1;
  }

  await supabase.from('profiles').update(updates).eq('id', userId);
}

export async function incrementUsageCounter(
  userId: string,
  field: 'usage_ai_chats' | 'usage_image_scans' | 'usage_material_queries' | 'usage_verifier_runs'
) {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return;
  const { data } = await supabase.from('profiles').select(field).eq('id', userId).maybeSingle();
  if (!data) return;
  const current = Number((data as Record<string, unknown>)[field] || 0);
  await supabase
    .from('profiles')
    .update({ [field]: current + 1 })
    .eq('id', userId);
}

export async function requireAdminAuth(): Promise<{ userId: string; email: string } | null> {
  if (!isSupabaseConfigured()) return null;
  const user = await getAuthenticatedSupabaseUser();
  if (!user) return null;
  const supabase = await createSupabaseServerClient();
  if (!supabase) return null;
  const { data, error } = await supabase
    .from('profiles')
    .select('role')
    .eq('id', user.id)
    .maybeSingle();
  if (error || data?.role !== 'admin') return null;
  return { userId: user.id, email: user.email };
}

export async function fetchAdminInsights(): Promise<AdminInsightsSnapshot | null> {
  const admin = createSupabaseAdminClient();
  if (!admin) return null;

  const [
    profilesWithTokensRes,
    ordersRes,
    semestersRes,
    coursesRes,
    schedulesRes,
    studySessionsRes,
    materialsRes,
    documentsRes,
    chatsRes,
  ] = await Promise.all([
    admin
      .from('profiles')
      .select(
        'id, full_name, campus, alias_id, role, plan, plan_expires_at, usage_ai_tokens, usage_input_tokens, usage_output_tokens, usage_ai_chats, usage_image_scans, usage_material_queries, usage_verifier_runs, preferred_locale, preferred_theme, created_at'
      )
      .order('created_at', { ascending: false }),
    admin
      .from('payment_orders')
      .select('order_id, user_id, plan_id, gross_amount, status, payment_type, paid_at, created_at')
      .order('created_at', { ascending: false })
      .limit(200),
    admin.from('semesters').select('id', { count: 'exact', head: true }),
    admin.from('courses').select('id', { count: 'exact', head: true }),
    admin.from('class_schedules').select('id', { count: 'exact', head: true }),
    admin.from('study_sessions').select('status'),
    admin.from('materials').select('id', { count: 'exact', head: true }),
    admin.from('semester_documents').select('id', { count: 'exact', head: true }),
    admin.from('chat_sessions').select('id', { count: 'exact', head: true }),
  ]);

  let profilesRaw: unknown[] | null = profilesWithTokensRes.data;
  if (profilesWithTokensRes.error) {
    // Graceful fallback before 0005_token_usage.sql is executed
    const fallbackProfiles = await admin
      .from('profiles')
      .select(
        'id, full_name, campus, alias_id, role, plan, plan_expires_at, usage_ai_chats, usage_image_scans, usage_material_queries, usage_verifier_runs, preferred_locale, preferred_theme, created_at'
      )
      .order('created_at', { ascending: false });
    if (fallbackProfiles.error) return null;
    profilesRaw = fallbackProfiles.data;
  }

  const now = new Date();
  const profiles = (profilesRaw || []) as Array<{
    id: string;
    full_name: string | null;
    campus: string | null;
    alias_id: string | null;
    role: string | null;
    plan: string | null;
    plan_expires_at: string | null;
    usage_ai_tokens?: number | null;
    usage_input_tokens?: number | null;
    usage_output_tokens?: number | null;
    usage_ai_chats: number | null;
    usage_image_scans: number | null;
    usage_material_queries: number | null;
    usage_verifier_runs: number | null;
    preferred_locale: string | null;
    preferred_theme: string | null;
    created_at: string;
  }>;

  const aliasMap = new Map<string, string>();
  const majorCounts = new Map<string, number>();
  const planCounts: Record<PlanId, number> = { free: 0, pro: 0, semester: 0 };

  let adminCount = 0;
  let studentCount = 0;
  let paidActiveUsers = 0;
  let paidExpiredUsers = 0;
  let freeUsers = 0;
  let totalAiTokens = 0;
  let totalInputTokens = 0;
  let totalOutputTokens = 0;
  let totalAiChats = 0;
  let totalImageScans = 0;
  let totalMaterialQueries = 0;
  let totalVerifierRuns = 0;
  let estimatedAiCostIdr = 0;
  let unsetMajorCount = 0;
  let localeId = 0;
  let localeEn = 0;
  let themeLight = 0;
  let themeDark = 0;

  const expiringSoon: AdminInsightsSnapshot['alerts']['expiringSoon'] = [];
  const highQuota: AdminInsightsSnapshot['alerts']['highQuota'] = [];

  const econRates = computeUnitEconomics(DEFAULT_ECONOMICS_INPUTS);
  const fx = DEFAULT_ECONOMICS_INPUTS.usdToIdr;

  const dayKeys: string[] = [];
  const signupCounter = new Map<string, number>();
  for (let i = 13; i >= 0; i--) {
    const dt = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - i));
    const key = dt.toISOString().slice(0, 10);
    dayKeys.push(key);
    signupCounter.set(key, 0);
  }

  const accounts: AdminInsightsSnapshot['accounts'] = profiles.map((p) => {
    const role: UserRole = p.role === 'admin' ? 'admin' : 'student';
    const plan: PlanId = p.plan === 'pro' || p.plan === 'semester' ? p.plan : 'free';
    const aliasId = p.alias_id || `STUDENT_${p.id.replace(/-/g, '').slice(0, 6).toUpperCase()}`;
    const fullName = (p.full_name || '').trim() || aliasId;
    const campus = (p.campus || '').trim();
    const aiTokens = Math.max(0, Number(p.usage_ai_tokens || 0));
    const inputTokens = Math.max(0, Number(p.usage_input_tokens || 0));
    const outputTokens = Math.max(0, Number(p.usage_output_tokens || 0));
    const aiChats = Math.max(0, Number(p.usage_ai_chats || 0));
    const imageScans = Math.max(0, Number(p.usage_image_scans || 0));
    const materialQueries = Math.max(0, Number(p.usage_material_queries || 0));
    const verifierRuns = Math.max(0, Number(p.usage_verifier_runs || 0));
    const paidActive = isPaidPlanActive(plan, p.plan_expires_at, now);

    aliasMap.set(p.id, aliasId);
    planCounts[plan] += 1;

    if (role === 'admin') adminCount += 1;
    else studentCount += 1;

    if (plan === 'free') freeUsers += 1;
    else if (paidActive) paidActiveUsers += 1;
    else paidExpiredUsers += 1;

    totalAiTokens += aiTokens;
    totalInputTokens += inputTokens;
    totalOutputTokens += outputTokens;
    totalAiChats += aiChats;
    totalImageScans += imageScans;
    totalMaterialQueries += materialQueries;
    totalVerifierRuns += verifierRuns;

    if (aiTokens > 0) {
      const inRate = plan === 'free' ? 0.1 : 0.3;
      const outRate = plan === 'free' ? 0.4 : 2.5;
      const effIn = inputTokens > 0 ? inputTokens : Math.round(aiTokens * 0.78);
      const effOut = outputTokens > 0 ? outputTokens : Math.max(0, aiTokens - effIn);
      estimatedAiCostIdr += ((effIn * inRate + effOut * outRate) / 1e6) * fx;
    } else {
      const chatCost = plan === 'free' ? econRates.costChatLiteIdr : econRates.costChatFlashIdr;
      const matCost = plan === 'free' ? econRates.costMaterialLiteIdr : econRates.costMaterialFlashIdr;
      estimatedAiCostIdr +=
        aiChats * chatCost +
        imageScans * econRates.costImageScanIdr +
        materialQueries * matCost +
        verifierRuns * econRates.costVerifierIdr;
    }

    if (campus) {
      majorCounts.set(campus, (majorCounts.get(campus) || 0) + 1);
    } else {
      unsetMajorCount += 1;
    }

    if (p.preferred_locale === 'en') localeEn += 1;
    else localeId += 1;

    if (p.preferred_theme === 'dark') themeDark += 1;
    else themeLight += 1;

    const createdDate = (p.created_at || '').slice(0, 10);
    if (signupCounter.has(createdDate)) {
      signupCounter.set(createdDate, (signupCounter.get(createdDate) || 0) + 1);
    }

    if (paidActive && p.plan_expires_at) {
      const exp = new Date(p.plan_expires_at);
      if (!Number.isNaN(exp.getTime())) {
        const daysLeft = Math.ceil((exp.getTime() - now.getTime()) / 86400000);
        if (daysLeft >= 0 && daysLeft <= 14) {
          expiringSoon.push({
            aliasId,
            fullName,
            plan,
            planExpiresAt: p.plan_expires_at,
            daysLeft,
          });
        }
      }
    }

    const tokenLimit = PLAN_DEFINITIONS[plan].limits.aiTokens;
    const quotaPct = tokenLimit > 0 ? Math.round((aiTokens / tokenLimit) * 100) : 0;
    if (tokenLimit > 0 && aiTokens >= Math.ceil(tokenLimit * 0.8)) {
      highQuota.push({
        aliasId,
        fullName,
        plan,
        aiTokens,
        limit: tokenLimit,
        pct: quotaPct,
      });
    }

    return {
      id: p.id,
      aliasId,
      fullName,
      campus,
      role,
      plan,
      planExpiresAt: p.plan_expires_at,
      isPaidActive: paidActive,
      aiTokens,
      inputTokens,
      outputTokens,
      aiChats,
      imageScans,
      materialQueries,
      verifierRuns,
      createdAt: p.created_at,
    };
  });

  expiringSoon.sort((a, b) => a.daysLeft - b.daysLeft);
  highQuota.sort((a, b) => b.pct - a.pct);

  const orders = (ordersRes.data || []) as Array<{
    order_id: string;
    user_id: string;
    plan_id: 'pro' | 'semester';
    gross_amount: number;
    status: PaymentOrder['status'];
    payment_type: string | null;
    paid_at: string | null;
    created_at: string;
  }>;

  let settledRevenueIdr = 0;
  let sandboxRevenueIdr = 0;
  let settledOrderCount = 0;
  let pendingOrderCount = 0;
  let failedOrderCount = 0;

  for (const o of orders) {
    const amt = Number(o.gross_amount || 0);
    if (o.status === 'settlement' || o.status === 'capture') {
      settledRevenueIdr += amt;
      settledOrderCount += 1;
    } else if (o.status === 'demo_paid') {
      sandboxRevenueIdr += amt;
    } else if (o.status === 'pending') {
      pendingOrderCount += 1;
    } else {
      failedOrderCount += 1;
    }
  }

  const studyRows = (studySessionsRes.data || []) as Array<{ status?: string }>;
  const totalStudySessions = studyRows.length;
  const completedStudySessions = studyRows.filter(
    (s) => s.status === 'completed' || s.status === 'extended'
  ).length;
  const studyCompletionPct =
    totalStudySessions > 0
      ? Number(((completedStudySessions / totalStudySessions) * 100).toFixed(1))
      : 0;

  const totalUsers = profiles.length;
  const paidConversionPct =
    totalUsers > 0 ? Number(((paidActiveUsers / totalUsers) * 100).toFixed(1)) : 0;

  const planMix: AdminInsightsSnapshot['planMix'] = (['free', 'pro', 'semester'] as PlanId[]).map(
    (plan) => ({
      plan,
      count: planCounts[plan],
      pct: totalUsers > 0 ? Number(((planCounts[plan] / totalUsers) * 100).toFixed(1)) : 0,
    })
  );

  const topMajors = Array.from(majorCounts.entries())
    .map(([major, count]) => ({ major, count }))
    .sort((a, b) => b.count - a.count || a.major.localeCompare(b.major))
    .slice(0, 8);

  const recentOrders: AdminInsightsSnapshot['recentOrders'] = orders.slice(0, 15).map((o) => ({
    orderId: o.order_id,
    planId: o.plan_id,
    grossAmount: Number(o.gross_amount || 0),
    status: o.status,
    paymentType: o.payment_type || null,
    createdAt: o.created_at,
    paidAt: o.paid_at || null,
    userAlias: aliasMap.get(o.user_id) || 'UNKNOWN',
  }));

  const rawServices = getServiceStatus();

  return {
    generatedAt: now.toISOString(),
    summary: {
      totalUsers,
      adminCount,
      studentCount,
      paidActiveUsers,
      paidExpiredUsers,
      freeUsers,
      paidConversionPct,
      settledRevenueIdr,
      sandboxRevenueIdr,
      settledOrderCount,
      pendingOrderCount,
      failedOrderCount,
      totalAiChats,
      totalImageScans,
      totalMaterialQueries,
      totalVerifierRuns,
      totalAiActions: totalAiChats + totalImageScans + totalMaterialQueries + totalVerifierRuns,
      totalAiTokens,
      totalInputTokens,
      totalOutputTokens,
      estimatedAiCostIdr: Math.round(estimatedAiCostIdr),
      totalSemesters: semestersRes.count || 0,
      totalCourses: coursesRes.count || 0,
      totalSchedules: schedulesRes.count || 0,
      totalStudySessions,
      completedStudySessions,
      studyCompletionPct,
      totalMaterials: materialsRes.count || 0,
      totalDocuments: documentsRes.count || 0,
      totalChatSessions: chatsRes.count || 0,
      highQuotaUsersCount: highQuota.length,
      expiringSoonCount: expiringSoon.length,
    },
    planMix,
    featureUsage: [
      { key: 'aiChats', total: totalAiChats },
      { key: 'imageScans', total: totalImageScans },
      { key: 'materialQueries', total: totalMaterialQueries },
      { key: 'verifierRuns', total: totalVerifierRuns },
    ],
    signupsByDay: dayKeys.map((date) => ({ date, count: signupCounter.get(date) || 0 })),
    topMajors,
    unsetMajorCount,
    preferences: { localeId, localeEn, themeLight, themeDark },
    alerts: {
      expiringSoon: expiringSoon.slice(0, 6),
      highQuota: highQuota.slice(0, 6),
    },
    recentOrders,
    accounts,
    services: {
      supabase: rawServices.supabase,
      gemini: rawServices.gemini,
      groq: rawServices.groq,
      openrouter: rawServices.openrouter,
      aiActive: rawServices.aiActive,
      midtrans: rawServices.midtrans,
      midtransProduction: rawServices.midtransProduction,
      midtransClientKey: '',
    },
  };
}

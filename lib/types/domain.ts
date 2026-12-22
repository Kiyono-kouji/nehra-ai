export type Locale = 'id' | 'en';
export type ThemeMode = 'light' | 'dark';
export type PlanId = 'free' | 'pro' | 'semester';
export type UserRole = 'student' | 'admin';
export type StudySessionStatus = 'pending' | 'completed' | 'partial' | 'missed' | 'extended';
export type SessionChangeType = 'original' | 'added' | 'rescheduled';
export type DayOfWeek = 'Senin' | 'Selasa' | 'Rabu' | 'Kamis' | 'Jumat' | 'Sabtu' | 'Minggu';
export type DeadlineKind = 'Tugas' | 'Ujian' | 'Kalender';
export type PriorityLevel = 'high' | 'medium' | 'low';

export type QualityDimension =
  | 'Relevansi'
  | 'Kesesuaian Aturan'
  | 'Konsistensi'
  | 'Ketepatan Format'
  | 'Keunikan Data'
  | 'Kepatuhan Privasi';

export interface TokenUsage {
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
}

export interface PlanLimits {
  aiTokens: number;
  aiChats: number;
  imageScans: number;
  materialQueries: number;
  maxMemories: number;
  maxProfiles: number;
  verifierRuns: number;
}

export interface PlanDefinition {
  id: PlanId;
  nameId: string;
  nameEn: string;
  shortBadge: string;
  priceMonthlyIdr: number;
  grossAmountIdr: number;
  durationMonths: number;
  aiModel: string;
  recommended?: boolean;
  limits: PlanLimits;
  featuresId: string[];
  featuresEn: string[];
}

export interface UserUsage {
  aiTokens: number;
  inputTokens: number;
  outputTokens: number;
  aiChats: number;
  imageScans: number;
  materialQueries: number;
  verifierRuns: number;
}

export interface UserProfile {
  id: string;
  fullName: string;
  email: string;
  campus: string;
  aliasId: string;
  plan: PlanId;
  planExpiresAt: string | null;
  usage: UserUsage;
  preferredLocale: Locale;
  preferredTheme: ThemeMode;
  authMode: 'supabase' | 'demo';
  role: UserRole;
  onboardingCompleted?: boolean;
}

export interface RpsWeeklyTopic {
  week: number;
  topic: string;
  subtopics?: string;
}

export interface CourseItem {
  id?: string;
  course_code: string;
  course_name: string;
  sks: number;
  lecturer?: string;
  exam_date?: string | null;
  rps_topics?: RpsWeeklyTopic[];
  semester_number?: number | null;
  prerequisite?: string;
  delivery_format?: string;
  concentration?: string;
  is_elective?: boolean;
}

export interface CurriculumSemesterGroup {
  semesterNumber: number;
  label: string;
  totalSks: number;
  courses: CourseItem[];
}

export interface CalendarSemesterOption {
  id: string;
  termLabel: string;
  calendar: AcademicCalendarData;
  deadlines: DeadlineItem[];
  summary: string;
}

export interface ClassScheduleItem {
  id: string;
  course_code: string;
  course_name: string;
  sks: number;
  day: DayOfWeek;
  date: string;
  start_time: string;
  end_time: string;
  duration_min: number;
  room: string;
}

export interface RescheduledRef {
  session_id: string;
  uid: string;
  date: string;
  start_time: string;
  end_time: string;
  duration_min: number;
}

export interface StudySessionItem {
  _uid: string;
  session_id: string;
  course_code: string;
  topic: string;
  date: string;
  start_time: string;
  end_time: string;
  planned_min: number;
  actual_min: number;
  remaining_min: number;
  status: StudySessionStatus;
  change: SessionChangeType;
  location: string;
  origin_session_id?: string | null;
  rescheduled_to?: RescheduledRef | null;
  test_sks?: number | null;
}

export interface DeadlineItem {
  id: string;
  course_code: string;
  sks: number;
  type: DeadlineKind;
  title: string;
  due_date: string;
  priority: PriorityLevel;
  completed?: boolean;
}

export interface MaterialItem {
  id: string;
  course_code: string;
  filename: string;
  format: string;
  sections: number;
  location_ref: string;
  content: string;
}

export type RagStrategyMode = 'full-rag' | 'hybrid-rag';
export type RagExecutionPath = 'pgvector' | 'vector-memory' | 'lexical-fallback' | 'full-context';
export type RagRetrievalPreference = 'auto' | 'full-context' | 'vector-rag';

export interface RagCitation {
  ref: string;
  course_code: string;
  filename: string;
  chunkIndex: number;
  similarity: number;
  excerpt: string;
}

export interface RagRetrievalMeta {
  strategy: RagStrategyMode;
  executionPath: RagExecutionPath;
  reason?: 'below_threshold' | 'summary_full_context' | 'large_corpus_rag' | 'manual_override' | 'always_rag';
  chunksRetrieved: number;
  totalChunksScanned: number;
  sourceChars: number;
  sentChars: number;
  citations: RagCitation[];
}

export interface StudyLocationItem {
  id: string;
  label: string;
  area: string;
  lat: number;
  lng: number;
}

export interface AcademicHoliday {
  date: string;
  endDate?: string;
  label: string;
  kind: 'holiday' | 'uts' | 'uas' | 'event';
}

export interface AcademicCalendarData {
  semesterName: string;
  startDate: string;
  endDate: string;
  utsRange?: { start: string; end: string } | null;
  uasRange?: { start: string; end: string } | null;
  holidays: AcademicHoliday[];
  notes?: string;
}

export interface SemesterDocumentRecord {
  id: string;
  doc_type: 'rps' | 'academic_calendar' | 'schedule_image' | 'schedule_text' | 'material';
  filename: string;
  mime_type: string;
  created_at: string;
  summary: string;
}

export interface ProposedAction {
  type: 'session' | 'deadline';
  course_code: string;
  topic?: string;
  date?: string;
  start_time?: string;
  duration_min?: number;
  location?: string;
  title?: string;
  kind?: DeadlineKind;
  due_date?: string;
  priority?: PriorityLevel;
}

export interface FeedbackEvaluation {
  accepted: boolean;
  reason: string;
  category: 'preference' | 'formatting' | 'scheduling' | 'rejected';
  learnedRule?: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  createdAt: string;
  modelUsed?: string;
  mode?: 'live' | 'simulator';
  reaction?: 'up' | 'down' | null;
  feedbackText?: string;
  feedbackEval?: FeedbackEvaluation | null;
  proposedActions?: ProposedAction[];
  executedSummary?: string[];
  tokenUsage?: TokenUsage;
  skip?: boolean;
}

export interface ChatSession {
  id: string;
  title: string;
  messages: ChatMessage[];
  pending: ProposedAction[];
  createdAt: string;
  updatedAt: string;
}

export interface MemoryNote {
  id: string;
  text: string;
  sourceChatId: string | null;
  createdAt: string;
}

export interface LearnedRule {
  id: string;
  text: string;
  category: string;
  enabled: boolean;
  sourceFeedback: string;
  createdAt: string;
}

export interface QualityIssue {
  rule: string;
  dimension: QualityDimension;
  detail: string;
  source: 'rule' | 'llm';
}

export interface QualityRowReport {
  table: 'Study Plan' | 'Schedule' | 'Deadlines' | 'Materials' | 'Locations';
  uid: string;
  id: string;
  summary: string;
  meta: string;
  ok: boolean;
  issues: QualityIssue[];
  llmNote?: string;
}

export interface QualityReport {
  rowReports: QualityRowReport[];
  totalRows: number;
  goodRows: number;
  badRows: number;
  totalIssues: number;
  score: number;
  dimCounts: Record<QualityDimension, number>;
}

export interface LlmVerdict {
  verdict: 'good' | 'bad';
  dimension: QualityDimension;
  reason: string;
}

export interface PaymentOrder {
  id: string;
  order_id: string;
  plan_id: Exclude<PlanId, 'free'>;
  gross_amount: number;
  status: 'pending' | 'settlement' | 'capture' | 'deny' | 'cancel' | 'expire' | 'demo_paid';
  snap_token?: string | null;
  redirect_url?: string | null;
  payment_type?: string | null;
  paid_at?: string | null;
  created_at: string;
}

export interface SemesterData {
  user: {
    user_id: string;
    privacy_protected: boolean;
  };
  courses: CourseItem[];
  schedule: ClassScheduleItem[];
  studyPlan: StudySessionItem[];
  deadlines: DeadlineItem[];
  materials: MaterialItem[];
  locations: StudyLocationItem[];
  calendar: AcademicCalendarData | null;
  documents: SemesterDocumentRecord[];
}

export interface SemesterProfile {
  id: string;
  name: string;
  startDate: string;
  endDate: string;
  weekStart: string;
  today: string;
  data: SemesterData;
  chatSessions: ChatSession[];
  activeChatId: string;
  memories: MemoryNote[];
  recallAcrossChats: boolean;
  learnedRules: LearnedRule[];
  enableFeedbackLearning: boolean;
  activeLocation: string;
  llmVerdicts: Record<string, LlmVerdict>;
}

export interface RpsExtractionResult {
  documentKind: 'rps' | 'pedoman_akademik';
  programName?: string;
  academicRulesSummary?: string;
  courses: CourseItem[];
  deadlines: DeadlineItem[];
  materialDrafts: MaterialItem[];
  semesterGroups?: CurriculumSemesterGroup[];
  electiveCourses?: CourseItem[];
  requiresSemesterConfirmation: boolean;
  summary: string;
  mode: 'live' | 'simulator';
  modelUsed: string;
  tokenUsage?: TokenUsage;
}

export interface CalendarExtractionResult {
  calendar: AcademicCalendarData;
  deadlines: DeadlineItem[];
  semesters?: CalendarSemesterOption[];
  requiresSemesterConfirmation: boolean;
  suggestedSemesterIndex?: number;
  summary: string;
  mode: 'live' | 'simulator';
  modelUsed: string;
  tokenUsage?: TokenUsage;
}

export interface ScheduleExtractionResult {
  classes: ClassScheduleItem[];
  courses: CourseItem[];
  conflicts: string[];
  summary: string;
  mode: 'live' | 'simulator';
  modelUsed: string;
  tokenUsage?: TokenUsage;
}

export interface ServiceStatus {
  supabase: boolean;
  gemini: boolean;
  groq: boolean;
  openrouter: boolean;
  aiActive: boolean;
  midtrans: boolean;
  midtransProduction: boolean;
  midtransClientKey: string;
}

export interface WorkspaceSnapshot {
  mode: 'supabase' | 'demo';
  user: UserProfile;
  semesters: SemesterProfile[];
  activeSemesterId: string;
  orders: PaymentOrder[];
  services: ServiceStatus;
}

export interface AdminInsightsSnapshot {
  generatedAt: string;
  summary: {
    totalUsers: number;
    adminCount: number;
    studentCount: number;
    paidActiveUsers: number;
    paidExpiredUsers: number;
    freeUsers: number;
    paidConversionPct: number;
    settledRevenueIdr: number;
    sandboxRevenueIdr: number;
    settledOrderCount: number;
    pendingOrderCount: number;
    failedOrderCount: number;
    totalAiChats: number;
    totalImageScans: number;
    totalMaterialQueries: number;
    totalVerifierRuns: number;
    totalAiActions: number;
    totalAiTokens: number;
    totalInputTokens: number;
    totalOutputTokens: number;
    estimatedAiCostIdr: number;
    totalSemesters: number;
    totalCourses: number;
    totalSchedules: number;
    totalStudySessions: number;
    completedStudySessions: number;
    studyCompletionPct: number;
    totalMaterials: number;
    totalDocuments: number;
    totalChatSessions: number;
    highQuotaUsersCount: number;
    expiringSoonCount: number;
  };
  planMix: Array<{ plan: PlanId; count: number; pct: number }>;
  featureUsage: Array<{
    key: 'aiChats' | 'imageScans' | 'materialQueries' | 'verifierRuns';
    total: number;
  }>;
  signupsByDay: Array<{ date: string; count: number }>;
  topMajors: Array<{ major: string; count: number }>;
  unsetMajorCount: number;
  preferences: {
    localeId: number;
    localeEn: number;
    themeLight: number;
    themeDark: number;
  };
  alerts: {
    expiringSoon: Array<{
      aliasId: string;
      fullName: string;
      plan: PlanId;
      planExpiresAt: string;
      daysLeft: number;
    }>;
    highQuota: Array<{
      aliasId: string;
      fullName: string;
      plan: PlanId;
      aiTokens: number;
      limit: number;
      pct: number;
    }>;
  };
  recentOrders: Array<{
    orderId: string;
    planId: Exclude<PlanId, 'free'>;
    grossAmount: number;
    status: PaymentOrder['status'];
    paymentType: string | null;
    createdAt: string;
    paidAt: string | null;
    userAlias: string;
  }>;
  accounts: Array<{
    id: string;
    aliasId: string;
    fullName: string;
    campus: string;
    role: UserRole;
    plan: PlanId;
    planExpiresAt: string | null;
    isPaidActive: boolean;
    aiTokens: number;
    inputTokens: number;
    outputTokens: number;
    aiChats: number;
    imageScans: number;
    materialQueries: number;
    verifierRuns: number;
    createdAt: string;
  }>;
  services: ServiceStatus;
}

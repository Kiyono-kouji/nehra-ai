import type { PlanDefinition, PlanId } from '@/lib/types/domain';

export const PLAN_DEFINITIONS: Record<PlanId, PlanDefinition> = {
  free: {
    id: 'free',
    nameId: 'Starter Kampus',
    nameEn: 'Campus Starter',
    shortBadge: 'GRATIS',
    priceMonthlyIdr: 0,
    grossAmountIdr: 0,
    durationMonths: 1,
    aiModel: 'gemini-2.5-flash-lite',
    limits: {
      aiTokens: 200_000,
      aiChats: 50,
      imageScans: 2,
      materialQueries: 5,
      maxMemories: 5,
      maxProfiles: 1,
      verifierRuns: 3,
    },
    featuresId: [
      '200.000 token AI per bulan (setara pemakaian ringan, dihitung sesuai panjang dan kompleksitas pertanyaan)',
      'Dipakai bersama untuk asisten belajar, ekstraksi RPS/kalender/KRS, kueri materi, dan audit kualitas',
      'Jadwal manual, check-in, dan penjadwalan ulang deterministik tanpa batas token',
      'Maksimal 1 profil semester dan 5 catatan memori',
    ],
    featuresEn: [
      '200,000 AI tokens per month (metered by question length and complexity)',
      'Shared pool across study assistant, RPS/calendar/KRS extraction, material Q&A, and quality audit',
      'Unlimited manual scheduling, check-ins, and conflict-free rescheduling (0 tokens)',
      'Up to 1 semester profile and 5 memory notes',
    ],
  },
  pro: {
    id: 'pro',
    nameId: 'Pro Mahasiswa',
    nameEn: 'Student Pro',
    shortBadge: 'PRO',
    priceMonthlyIdr: 49000,
    grossAmountIdr: 49000,
    durationMonths: 1,
    aiModel: 'gemini-2.5-flash',
    recommended: true,
    limits: {
      aiTokens: 2_000_000,
      aiChats: 400,
      imageScans: 15,
      materialQueries: 60,
      maxMemories: 30,
      maxProfiles: 20,
      verifierRuns: 20,
    },
    featuresId: [
      '2.000.000 token AI per bulan (10x kuota Starter, dihitung presisi per token input dan output)',
      'Asisten belajar multi-turn dengan recall lintas obrolan dan pembuat sesi otomatis',
      'Ekstraksi RPS, kalender akademik, dan foto KRS dalam satu kuota token fleksibel',
      'Tanya jawab materi kuliah dan audit kualitas jadwal tanpa batas jumlah chat kaku',
      'Hingga 30 catatan memori dan 20 profil semester',
    ],
    featuresEn: [
      '2,000,000 AI tokens per month (10x Starter quota, billed strictly by input and output tokens)',
      'Multi-turn study assistant with cross-chat recall and session scheduling',
      'RPS, academic calendar, and KRS photo extraction sharing one flexible token pool',
      'Material Q&A and schedule quality audits without rigid per-chat limits',
      'Up to 30 memory notes and 20 semester profiles',
    ],
  },
  semester: {
    id: 'semester',
    nameId: 'Paket Semester',
    nameEn: 'Full Semester Pack',
    shortBadge: 'SEMESTER',
    priceMonthlyIdr: 34750,
    grossAmountIdr: 139000,
    durationMonths: 4,
    aiModel: 'gemini-2.5-flash',
    limits: {
      aiTokens: 3_000_000,
      aiChats: 450,
      imageScans: 20,
      materialQueries: 80,
      maxMemories: 30,
      maxProfiles: 20,
      verifierRuns: 25,
    },
    featuresId: [
      '3.000.000 token AI per bulan selama 4 bulan efektif (total 12.000.000 token)',
      'Akses penuh Pro Mahasiswa dengan pemantauan token real-time di sesi belajar',
      'Kapasitas ekstra untuk ekstraksi dokumen besar, latihan soal, dan persiapan UTS/UAS',
      'Hingga 30 catatan memori dan 20 profil semester',
      'Hemat 29 persen dibanding langganan bulanan',
    ],
    featuresEn: [
      '3,000,000 AI tokens per month for 4 academic months (12,000,000 total tokens)',
      'Full Student Pro access with real-time token tracking inside study sessions',
      'Extra headroom for large documents, practice sets, and midterm/final prep',
      'Up to 30 memory notes and 20 semester profiles',
      'Save 29 percent compared to monthly billing',
    ],
  },
};

export const PLAN_TIER_RANK: Record<PlanId, number> = {
  free: 0,
  pro: 1,
  semester: 2,
};

export interface PlanSwitchEvaluation {
  allowed: boolean;
  reason: 'already_active' | 'downgrade_locked' | 'upgrade' | 'subscribe';
  isPaidActive: boolean;
  expiresAtIso: string | null;
}

export function isPaidPlanActive(
  currentPlan: PlanId | string | undefined,
  planExpiresAt: string | null | undefined,
  now = new Date()
): boolean {
  if (!currentPlan || currentPlan === 'free') return false;
  if (!planExpiresAt) return true;
  const expiry = new Date(planExpiresAt);
  if (Number.isNaN(expiry.getTime())) return true;
  return expiry.getTime() > now.getTime();
}

export function evaluatePlanSwitch(
  currentPlanRaw: PlanId | string | undefined,
  planExpiresAt: string | null | undefined,
  targetPlan: PlanId,
  now = new Date()
): PlanSwitchEvaluation {
  const currentPlan: PlanId =
    currentPlanRaw === 'pro' || currentPlanRaw === 'semester' ? currentPlanRaw : 'free';
  const paidActive = isPaidPlanActive(currentPlan, planExpiresAt, now);
  const expiresAtIso = planExpiresAt || null;

  if (!paidActive) {
    if (currentPlan === 'free' && targetPlan === 'free') {
      return { allowed: false, reason: 'already_active', isPaidActive: false, expiresAtIso: null };
    }
    return { allowed: true, reason: 'subscribe', isPaidActive: false, expiresAtIso: null };
  }

  if (targetPlan === currentPlan) {
    return { allowed: false, reason: 'already_active', isPaidActive: true, expiresAtIso };
  }

  if (PLAN_TIER_RANK[targetPlan] < PLAN_TIER_RANK[currentPlan]) {
    return { allowed: false, reason: 'downgrade_locked', isPaidActive: true, expiresAtIso };
  }

  return { allowed: true, reason: 'upgrade', isPaidActive: true, expiresAtIso };
}

export function computeNewPlanExpiry(
  currentPlanRaw: PlanId | string | undefined,
  currentExpiresAt: string | null | undefined,
  newPlan: Exclude<PlanId, 'free'>,
  now = new Date()
): Date {
  const planDef = getPlanDefinition(newPlan);
  const paidActive = isPaidPlanActive(currentPlanRaw, currentExpiresAt, now);
  const existingExpiry = currentExpiresAt ? new Date(currentExpiresAt) : null;
  const anchor =
    paidActive && existingExpiry && !Number.isNaN(existingExpiry.getTime()) && existingExpiry > now
      ? new Date(existingExpiry.getTime())
      : new Date(now.getTime());
  anchor.setMonth(anchor.getMonth() + planDef.durationMonths);
  return anchor;
}

export function getPlanDefinition(planId: PlanId | string | undefined): PlanDefinition {
  if (planId === 'pro') return PLAN_DEFINITIONS.pro;
  if (planId === 'semester') return PLAN_DEFINITIONS.semester;
  return PLAN_DEFINITIONS.free;
}

export function formatRupiah(amount: number): string {
  const val = Math.round(Number(amount) || 0);
  const sign = val < 0 ? '-' : '';
  return `${sign}Rp${Math.abs(val)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, '.')}`;
}

export function formatTokenCount(tokens: number): string {
  const n = Math.max(0, Math.round(Number(tokens) || 0));
  if (n < 1000) return String(n);
  if (n < 1_000_000) {
    const val = n / 1000;
    const str = val >= 100 ? val.toFixed(0) : val.toFixed(1).replace(/\.0$/, '');
    return `${str}k`;
  }
  const val = n / 1_000_000;
  const str = val.toFixed(2).replace(/\.?0+$/, '');
  return `${str}M`;
}

export interface ModelPriceEntry {
  id: string;
  provider: 'Google' | 'Groq' | 'OpenRouter' | 'OpenAI';
  inputPerMillionUsd: number;
  outputPerMillionUsd: number;
  note?: string;
}

export const MODEL_PRICES: ModelPriceEntry[] = [
  { id: 'groq:auto', provider: 'Groq', inputPerMillionUsd: 0, outputPerMillionUsd: 0, note: 'Free tier auto-fallback' },
  { id: 'openrouter/free', provider: 'OpenRouter', inputPerMillionUsd: 0, outputPerMillionUsd: 0, note: 'Free auto-router' },
  { id: 'gemini-2.5-flash-lite', provider: 'Google', inputPerMillionUsd: 0.1, outputPerMillionUsd: 0.4 },
  { id: 'gemini-2.5-flash', provider: 'Google', inputPerMillionUsd: 0.3, outputPerMillionUsd: 2.5 },
  { id: 'gemini-2.5-pro', provider: 'Google', inputPerMillionUsd: 1.25, outputPerMillionUsd: 10.0 },
  { id: 'gpt-4o-mini', provider: 'OpenAI', inputPerMillionUsd: 0.15, outputPerMillionUsd: 0.6 },
  { id: 'gpt-4.1-mini', provider: 'OpenAI', inputPerMillionUsd: 0.4, outputPerMillionUsd: 1.6 },
  { id: 'gpt-4.1', provider: 'OpenAI', inputPerMillionUsd: 2.0, outputPerMillionUsd: 8.0 },
];

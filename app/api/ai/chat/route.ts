import { NextResponse } from 'next/server';
import { z } from 'zod';
import { runStudyAssistantChat } from '@/lib/ai/gemini';
import { getPlanDefinition } from '@/lib/config/plans';
import {
  checkTokenQuota,
  getAuthenticatedSupabaseUser,
  recordAiTokenUsage,
  requireApiAuth,
} from '@/lib/supabase/repository';
import type { ChatMessage, LearnedRule, MemoryNote, SemesterData } from '@/lib/types/domain';

const ChatRequestSchema = z.object({
  message: z.string().min(1).max(4000),
  priorMessages: z.array(z.any()).optional().default([]),
  data: z.any(),
  today: z.string().optional().default('2026-11-24'),
  aliasId: z.string().optional().default('STUDENT_001'),
  locale: z.enum(['id', 'en']).optional().default('id'),
  planId: z.enum(['free', 'pro', 'semester']).optional().default('free'),
  memories: z.array(z.any()).optional().default([]),
  learnedRules: z.array(z.any()).optional().default([]),
  pastSummary: z.string().optional().default(''),
  semesterId: z.string().optional(),
});

export async function POST(request: Request) {
  const auth = await requireApiAuth();
  if (!auth) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  try {
    const body = await request.json().catch(() => null);
    const parsed = ChatRequestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: 'Invalid chat payload.' }, { status: 400 });
    }

    const supaUser = await getAuthenticatedSupabaseUser();
    if (supaUser) {
      const quota = await checkTokenQuota(supaUser.id);
      if (!quota.allowed) {
        return NextResponse.json(
          {
            error:
              parsed.data.locale === 'en'
                ? 'Monthly AI token limit reached. Upgrade your plan in Plans and Billing to continue.'
                : 'Kuota token AI bulanan sudah habis. Tingkatkan paket di Paket dan Pembayaran untuk melanjutkan.',
            quotaExceeded: true,
            quota,
          },
          { status: 429 }
        );
      }
    }

    const plan = getPlanDefinition(parsed.data.planId);
    const result = await runStudyAssistantChat({
      message: parsed.data.message,
      priorMessages: parsed.data.priorMessages as ChatMessage[],
      data: parsed.data.data as SemesterData,
      today: parsed.data.today,
      aliasId: parsed.data.aliasId,
      locale: parsed.data.locale,
      memories: parsed.data.memories as MemoryNote[],
      learnedRules: parsed.data.learnedRules as LearnedRule[],
      pastSummary: parsed.data.pastSummary,
      modelId: plan.aiModel,
      userId: supaUser?.id,
      semesterId: parsed.data.semesterId,
    });

    if (!result.offTopic && supaUser) {
      await recordAiTokenUsage(supaUser.id, result.tokenUsage, 'usage_ai_chats');
    }

    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Assistant request failed.' },
      { status: 500 }
    );
  }
}

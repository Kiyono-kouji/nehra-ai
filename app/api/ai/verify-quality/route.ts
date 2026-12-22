import { NextResponse } from 'next/server';
import { z } from 'zod';
import { runQualityVerifier } from '@/lib/ai/gemini';
import { getPlanDefinition } from '@/lib/config/plans';
import {
  checkTokenQuota,
  getAuthenticatedSupabaseUser,
  recordAiTokenUsage,
  requireApiAuth,
} from '@/lib/supabase/repository';
import type { SemesterData } from '@/lib/types/domain';

const VerifySchema = z.object({
  data: z.any(),
  locale: z.enum(['id', 'en']).optional().default('id'),
  planId: z.enum(['free', 'pro', 'semester']).optional().default('free'),
});

export async function POST(request: Request) {
  const auth = await requireApiAuth();
  if (!auth) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  try {
    const body = await request.json().catch(() => null);
    const parsed = VerifySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: 'Invalid quality verifier payload.' }, { status: 400 });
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
    const result = await runQualityVerifier({
      data: parsed.data.data as SemesterData,
      locale: parsed.data.locale,
      modelId: plan.aiModel,
    });

    if (supaUser) {
      await recordAiTokenUsage(supaUser.id, result.tokenUsage, 'usage_verifier_runs');
    }

    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Verifier failed.' },
      { status: 500 }
    );
  }
}

import { NextResponse } from 'next/server';
import { z } from 'zod';
import { runMaterialAi } from '@/lib/ai/gemini';
import { getPlanDefinition } from '@/lib/config/plans';
import {
  checkTokenQuota,
  getAuthenticatedSupabaseUser,
  recordAiTokenUsage,
  requireApiAuth,
} from '@/lib/supabase/repository';
import type { MaterialItem } from '@/lib/types/domain';

const MaterialRequestSchema = z.object({
  mode: z.enum(['summarize', 'question', 'generate_sessions']),
  question: z.string().optional().default(''),
  materials: z.array(z.any()).min(1),
  locale: z.enum(['id', 'en']).optional().default('id'),
  planId: z.enum(['free', 'pro', 'semester']).optional().default('free'),
  aliasId: z.string().optional().default('STUDENT_001'),
  semesterId: z.string().optional(),
  courseCode: z.string().optional(),
  filename: z.string().optional(),
  retrievalPreference: z.enum(['auto', 'full-context', 'vector-rag']).optional().default('auto'),
});

export async function POST(request: Request) {
  const auth = await requireApiAuth();
  if (!auth) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  try {
    const body = await request.json().catch(() => null);
    const parsed = MaterialRequestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: 'Invalid material query payload.' }, { status: 400 });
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
    const result = await runMaterialAi({
      mode: parsed.data.mode,
      question: parsed.data.question,
      materials: parsed.data.materials as MaterialItem[],
      locale: parsed.data.locale,
      modelId: plan.aiModel,
      aliasId: parsed.data.aliasId,
      userId: supaUser?.id,
      semesterId: parsed.data.semesterId,
      courseCode: parsed.data.courseCode,
      filename: parsed.data.filename,
      retrievalPreference: parsed.data.retrievalPreference,
    });

    if (supaUser) {
      await recordAiTokenUsage(supaUser.id, result.tokenUsage, 'usage_material_queries');
    }

    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Material query failed.' },
      { status: 500 }
    );
  }
}

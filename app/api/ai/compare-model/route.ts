import { NextResponse } from 'next/server';
import { z } from 'zod';
import { runModelBenchmark } from '@/lib/ai/gemini';
import { requireAdminAuth, requireApiAuth } from '@/lib/supabase/repository';
import type { SemesterData } from '@/lib/types/domain';

const CompareSchema = z.object({
  modelId: z.enum([
    'groq:auto',
    'openrouter/free',
    'gemini-2.5-flash-lite',
    'gemini-2.5-flash',
    'gemini-2.5-pro',
  ]),
  data: z.any(),
  today: z.string().optional().default('2026-11-24'),
  aliasId: z.string().optional().default('STUDENT_001'),
});

export async function POST(request: Request) {
  const auth = await requireApiAuth();
  if (!auth) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const adminAuth = await requireAdminAuth();
  if (!adminAuth) {
    return NextResponse.json({ error: 'Admin access required.' }, { status: 403 });
  }
  try {
    const body = await request.json().catch(() => null);
    const parsed = CompareSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: 'Invalid model benchmark payload.' }, { status: 400 });
    }

    const result = await runModelBenchmark({
      modelId: parsed.data.modelId,
      data: parsed.data.data as SemesterData,
      today: parsed.data.today,
      aliasId: parsed.data.aliasId,
    });

    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Benchmark failed.' },
      { status: 500 }
    );
  }
}

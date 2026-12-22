import { NextResponse } from 'next/server';
import { z } from 'zod';
import { isSupabaseConfigured } from '@/lib/config/env';

const DemoSchema = z.object({
  plan: z.enum(['free', 'pro']).default('pro'),
});

export async function POST(request: Request) {
  if (isSupabaseConfigured()) {
    return NextResponse.json(
      { error: 'Demo mode is disabled when Supabase is configured.' },
      { status: 403 }
    );
  }

  try {
    const body = await request.json().catch(() => ({}));
    const parsed = DemoSchema.safeParse(body);
    const plan = parsed.success ? parsed.data.plan : 'pro';

    const res = NextResponse.json({ ok: true, mode: 'demo', plan });
    res.cookies.set('nehra_demo_session', plan, {
      httpOnly: false,
      sameSite: 'lax',
      path: '/',
      maxAge: 60 * 60 * 24 * 7,
    });
    return res;
  } catch {
    return NextResponse.json({ error: 'Unable to start demo session.' }, { status: 400 });
  }
}

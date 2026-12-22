import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { z } from 'zod';
import { getServiceStatus, isSupabaseConfigured } from '@/lib/config/env';
import { createDemoUser, createSemesterProfile } from '@/lib/domain/seed';
import { getMondayOfIso } from '@/lib/domain/time';
import {
  canCreateMoreSemesters,
  createSemesterInSupabase,
  fetchUserWorkspace,
  getAuthenticatedSupabaseUser,
  requireApiAuth,
  saveSemesterToSupabase,
  setActiveSemesterInSupabase,
} from '@/lib/supabase/repository';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import type { SemesterProfile, WorkspaceSnapshot } from '@/lib/types/domain';

export async function GET() {
  const services = getServiceStatus();

  if (isSupabaseConfigured()) {
    const user = await getAuthenticatedSupabaseUser();
    if (!user) {
      return NextResponse.json(
        { mode: 'supabase', authenticated: false, services },
        { status: 401 }
      );
    }

    const loaded = await fetchUserWorkspace(user.id, user.email || '', {
      full_name: typeof user.user_metadata?.full_name === 'string' ? user.user_metadata.full_name : undefined,
      campus: typeof user.user_metadata?.campus === 'string' ? user.user_metadata.campus : undefined,
      onboarding_completed: Boolean(user.user_metadata?.onboarding_completed),
    });
    if (!loaded) {
      return NextResponse.json({ error: 'Unable to load Supabase workspace.' }, { status: 500 });
    }

    const snapshot: WorkspaceSnapshot = {
      mode: 'supabase',
      user: loaded.user,
      semesters: loaded.semesters,
      activeSemesterId: loaded.activeSemesterId,
      orders: loaded.orders,
      services,
    };
    return NextResponse.json(snapshot);
  }

  // Fallback only when Supabase env vars are unset
  const cookieStore = await cookies();
  const demoPlan = cookieStore.get('nehra_demo_session')?.value;
  if (demoPlan === 'free' || demoPlan === 'pro') {
    const demoUser = createDemoUser(demoPlan);
    const sem = createSemesterProfile(
      'Ganjil 2026/2027',
      '2026-09-01',
      '2026-11-23',
      'sample',
      demoUser.aliasId
    );
    const snapshot: WorkspaceSnapshot = {
      mode: 'demo',
      user: demoUser,
      semesters: [sem],
      activeSemesterId: sem.id,
      orders: [],
      services,
    };
    return NextResponse.json(snapshot);
  }

  return NextResponse.json(
    { mode: 'demo', authenticated: false, services },
    { status: 401 }
  );
}

const SaveWorkspaceSchema = z.object({
  fullName: z.string().trim().min(1).max(120).optional(),
  campus: z.string().trim().max(160).optional(),
  preferredLocale: z.enum(['id', 'en']).optional(),
  preferredTheme: z.enum(['light', 'dark']).optional(),
  activeSemesterId: z.string().optional(),
  semester: z.any().optional(),
  changedKeys: z.array(z.string()).optional(),
});

export async function PUT(request: Request) {
  const auth = await requireApiAuth();
  if (!auth) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const body = await request.json().catch(() => null);
  const parsed = SaveWorkspaceSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid payload' }, { status: 400 });
  }

  if (auth.mode === 'supabase') {
    const supabase = await createSupabaseServerClient();
    if (supabase) {
      const updates: Record<string, unknown> = {};
      if (parsed.data.fullName !== undefined) updates.full_name = parsed.data.fullName;
      if (parsed.data.campus !== undefined) updates.campus = parsed.data.campus;
      if (parsed.data.preferredLocale) updates.preferred_locale = parsed.data.preferredLocale;
      if (parsed.data.preferredTheme) updates.preferred_theme = parsed.data.preferredTheme;
      if (Object.keys(updates).length > 0) {
        const { error: profileErr } = await supabase
          .from('profiles')
          .update(updates)
          .eq('id', auth.userId);
        if (profileErr) {
          return NextResponse.json({ error: profileErr.message }, { status: 400 });
        }
      }

      if (parsed.data.activeSemesterId) {
        await setActiveSemesterInSupabase(auth.userId, parsed.data.activeSemesterId);
      }

      if (parsed.data.semester) {
        const res = await saveSemesterToSupabase(
          auth.userId,
          parsed.data.semester as SemesterProfile,
          parsed.data.changedKeys
        );
        if (!res.ok) {
          return NextResponse.json({ error: res.error }, { status: 400 });
        }
      }
    }
    return NextResponse.json({ ok: true, mode: 'supabase' });
  }

  return NextResponse.json({ ok: true, mode: 'demo' });
}

const CreateSemesterSchema = z.object({
  name: z.string().min(1).max(120),
  startDate: z.string().min(8),
  endDate: z.string().optional(),
});

export async function POST(request: Request) {
  const auth = await requireApiAuth();
  if (!auth) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const body = await request.json().catch(() => null);
  const parsed = CreateSemesterSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid semester payload' }, { status: 400 });
  }

  const weekStart = getMondayOfIso(parsed.data.startDate);

  if (auth.mode === 'supabase') {
    const allowed = await canCreateMoreSemesters(auth.userId);
    if (!allowed) {
      return NextResponse.json(
        { error: 'Semester limit reached for your current plan. Upgrade to create more semesters.' },
        { status: 403 }
      );
    }

    const created = await createSemesterInSupabase(auth.userId, {
      name: parsed.data.name,
      startDate: parsed.data.startDate,
      endDate: parsed.data.endDate,
      weekStart,
      isActive: true,
    });
    if (!created) {
      return NextResponse.json({ error: 'Failed to create semester.' }, { status: 500 });
    }
    return NextResponse.json({ semester: created, mode: 'supabase' }, { status: 201 });
  }

  const demoSem = createSemesterProfile(parsed.data.name, parsed.data.startDate, weekStart, 'empty');
  return NextResponse.json({ semester: demoSem, mode: 'demo' }, { status: 201 });
}

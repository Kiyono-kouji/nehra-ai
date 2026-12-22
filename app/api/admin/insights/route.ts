import { NextResponse } from 'next/server';
import { fetchAdminInsights, requireAdminAuth, requireApiAuth } from '@/lib/supabase/repository';

export async function GET() {
  const auth = await requireApiAuth();
  if (!auth) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const adminAuth = await requireAdminAuth();
  if (!adminAuth) {
    return NextResponse.json({ error: 'Admin access required.' }, { status: 403 });
  }

  const snapshot = await fetchAdminInsights();
  if (!snapshot) {
    return NextResponse.json(
      { error: 'Admin analytics unavailable. Verify SUPABASE_SERVICE_ROLE_KEY and profiles.role migration.' },
      { status: 503 }
    );
  }

  return NextResponse.json(snapshot);
}

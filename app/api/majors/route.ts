import { NextResponse } from 'next/server';
import { isSupabaseConfigured } from '@/lib/config/env';
import { PCU_MAJORS_FALLBACK, type MajorOption } from '@/lib/config/pcu-majors';
import { createSupabaseServerClient } from '@/lib/supabase/server';

export async function GET() {
  if (isSupabaseConfigured()) {
    try {
      const supabase = await createSupabaseServerClient();
      if (supabase) {
        const { data, error } = await supabase
          .from('majors')
          .select('id, name, faculty, degree_level')
          .eq('is_active', true)
          .order('faculty', { ascending: true })
          .order('sort_order', { ascending: true })
          .order('name', { ascending: true });

        if (!error && Array.isArray(data) && data.length > 0) {
          return NextResponse.json({ majors: data as MajorOption[], source: 'supabase' });
        }
      }
    } catch {
      // Fall back to static PCU catalog if table is not migrated yet.
    }
  }

  return NextResponse.json({ majors: PCU_MAJORS_FALLBACK, source: 'fallback' });
}

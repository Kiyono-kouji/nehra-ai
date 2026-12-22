import { createBrowserClient } from '@supabase/ssr';
import { getSupabasePublishableKey, isSupabaseConfigured } from '@/lib/config/env';

export function createSupabaseBrowserClient() {
  if (!isSupabaseConfigured()) return null;
  return createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    getSupabasePublishableKey()
  );
}

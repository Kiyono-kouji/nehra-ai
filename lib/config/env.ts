import type { ServiceStatus } from '@/lib/types/domain';

export function getSupabasePublishableKey(): string {
  return (
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim() ||
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim() ||
    ''
  );
}

export function isSupabaseConfigured(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() && getSupabasePublishableKey()
  );
}

export function isSupabaseAdminConfigured(): boolean {
  return Boolean(
    isSupabaseConfigured() && process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()
  );
}

export function isGeminiConfigured(): boolean {
  return Boolean(process.env.GEMINI_API_KEY?.trim());
}

export function isGroqConfigured(): boolean {
  return Boolean(process.env.GROQ_API_KEY?.trim());
}

export function isOpenRouterConfigured(): boolean {
  return Boolean(process.env.OPENROUTER_API_KEY?.trim());
}

export function isAnyAiConfigured(): boolean {
  return isGroqConfigured() || isOpenRouterConfigured() || isGeminiConfigured();
}

export function isMidtransConfigured(): boolean {
  return Boolean(process.env.MIDTRANS_SERVER_KEY?.trim());
}

export function isMidtransProduction(): boolean {
  return process.env.MIDTRANS_IS_PRODUCTION === 'true';
}

export function getServiceStatus(): ServiceStatus {
  const gemini = isGeminiConfigured();
  const groq = isGroqConfigured();
  const openrouter = isOpenRouterConfigured();
  return {
    supabase: isSupabaseConfigured(),
    gemini,
    groq,
    openrouter,
    aiActive: gemini || groq || openrouter,
    midtrans: isMidtransConfigured(),
    midtransProduction: isMidtransProduction(),
    midtransClientKey:
      process.env.NEXT_PUBLIC_MIDTRANS_CLIENT_KEY?.trim() ||
      process.env.MIDTRANS_CLIENT_KEY?.trim() ||
      '',
  };
}

export function getAppUrl(): string {
  return process.env.NEXT_PUBLIC_APP_URL?.trim() || 'http://localhost:3000';
}

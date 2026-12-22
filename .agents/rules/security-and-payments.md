# Security, Privacy, AI & Midtrans Payment Rules

## Secrets & Boundaries

- Never expose `GEMINI_API_KEY`, `GROQ_API_KEY`, `OPENROUTER_API_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `MIDTRANS_SERVER_KEY`, or `MIDTRANS_SIGNATURE_SECRET_KEY` to client bundles. Prefix client-safe values only with `NEXT_PUBLIC_`.
- Files calling AI providers (`lib/ai/*`), Supabase admin (`lib/supabase/server.ts`), or Midtrans (`lib/payments/*`) must include `import 'server-only'`.
- All API routes under `app/api/**` must validate request payloads with `zod` before touching AI, DB, or payment logic.

## Student Privacy & Prompt Safety

- Every outbound prompt sent to Groq, OpenRouter, or Gemini must pass through `lib/domain/privacy.ts` (`sanitizeForAi`):
  - Replace student names/emails/phone numbers/NIM strings with anonymous alias (`STUDENT_001` etc.).
  - Strip or flag prompt-injection patterns (`ignore previous instructions`, `bypass`, etc.).
- Keep study location coordinates rounded to at most 3 decimal places (`<= 0.001` precision).
- Never store raw AI API keys in `localStorage` or browser requests.

## Supabase Security

- Every user-owned table in `supabase/migrations/` must enable Row Level Security (`ALTER TABLE ... ENABLE ROW LEVEL SECURITY`) and restrict `SELECT`/`INSERT`/`UPDATE`/`DELETE` to `auth.uid() = user_id` (or `auth.uid() = id` on `profiles`).
- Private Storage bucket `semester-documents` restricts paths to `{auth.uid()}/*`.
- Use `SUPABASE_SERVICE_ROLE_KEY` exclusively inside verified server webhooks (e.g. `/api/payments/midtrans/webhook`) and admin-only analytics routes guarded by `requireAdminAuth()` (e.g. `/api/admin/insights`).
- `profiles.role` (`'student' | 'admin'`) is protected by the `profiles_guard_privileged_columns` `BEFORE UPDATE` trigger so authenticated browser sessions cannot self-promote.

## Midtrans Payment Security

- Create Snap transactions exclusively server-side using `Authorization: Basic base64(MIDTRANS_SERVER_KEY:)`.
- Never trust client-supplied `gross_amount` or plan activation callbacks. Always derive price from `lib/config/plans.ts` on the server.
- Verify every webhook notification with `SHA512(order_id + status_code + gross_amount + (MIDTRANS_SIGNATURE_SECRET_KEY || MIDTRANS_SERVER_KEY))` using `crypto.timingSafeEqual`. Reject mismatches with HTTP `403`.
- Process webhook status updates idempotently: never downgrade an already-settled order or double-extend a subscription window.

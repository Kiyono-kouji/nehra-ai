# Nehra AI Project Architecture Rules

Apply these rules whenever adding or refactoring files in `D:\nehra-ai`.

## Directory Hierarchy

- `app/`
  - `(auth)/login/page.tsx`: Editorial login/register gate (Supabase Auth + Demo entry).
  - `(auth)/auth/callback/route.ts`: Supabase OAuth/magic-link code exchange route.
  - `(workspace)/layout.tsx`: Shared authenticated workspace shell (sidebar + topbar + context provider).
  - `(workspace)/page.tsx`: Dashboard (Today's focus, KPI strip, day agenda, location advisor).
  - `(workspace)/semester/page.tsx`: Flagship Semester Setup Studio (RPS, Kalender Akademik, Class Schedule voice/text/image).
  - `(workspace)/schedule/page.tsx`: Weekly timetable grid + list + manual/OCR import.
  - `(workspace)/study-plan/page.tsx`: Study sessions, partial/missed auto-reschedule check-ins.
  - `(workspace)/assistant/page.tsx`: Multi-session AI chat, memory recall, feedback learned rules, action confirmation.
  - `(workspace)/materials/page.tsx`: Course materials & RPS notes + AI Q&A / summary / session generator.
  - `(workspace)/deadlines/page.tsx`: Tasks, exams, and academic calendar milestones.
  - `(workspace)/billing/page.tsx`: Quota meters, subscription tiers, Midtrans Snap checkout, payment orders.
  - `(workspace)/profile/page.tsx`: Account profile, identity edits, bilingual/theme preferences, password update, plan summary.
  - `(workspace)/lab/quality/page.tsx`: 6-dimension Data Quality Lab + AI verifier + JSON/CSV export.
  - `(workspace)/admin/layout.tsx`: Client role-gated admin shell with underline tab navigation.
  - `(workspace)/admin/page.tsx`: Admin insights overview (revenue, conversion, signups, plan mix, feature usage, retention alerts, accounts directory).
  - `(workspace)/admin/models/page.tsx`: Admin-only token cost & live latency comparison (moved from `/lab/models`).
  - `(workspace)/admin/economics/page.tsx`: Admin-only SaaS unit economics & margin calculator (moved from `/lab/economics`).
  - `api/**`: Route Handlers validated with `zod`, server-only secrets, consistent JSON error shapes (`/api/admin/insights` and `/api/ai/compare-model` enforce `requireAdminAuth()`).
- `components/`
  - `icons/NehraIcons.tsx`: Custom geometric 1.5px stroke SVG icons + `NehraMark`.
  - `ui/`: Base primitives (`Button`, `Modal`, `Badge`, `StateBlocks`, `ThemeToggle`, `LocaleToggle`).
  - `shell/`: `AppShell`, `Sidebar`, `Topbar`, `WorkspaceProvider`.
  - `features/`: Feature-scoped client components (`dashboard/`, `semester/`, `schedule/`, `study-plan/`, `assistant/`, `materials/`, `deadlines/`, `billing/`, `profile/`, `lab/`, `admin/`).
- `lib/`
  - `types/domain.ts`: Single source of truth for all TypeScript types.
  - `config/`: `env.ts` (service configuration flags), `plans.ts` (tiers and quotas), and `pcu-majors.ts` (PCU majors fallback catalog).
  - `i18n/`: `dictionaries.ts` (`id` default + `en`) and `context.tsx`.
  - `domain/`: Pure, framework-agnostic logic (`time.ts`, `privacy.ts`, `scheduler.ts`, `validator.ts`, `economics.ts`, `seed.ts`).
  - `supabase/`: `client.ts`, `server.ts`, `repository.ts`.
  - `ai/`: `prompts.ts`, `providers.ts`, `pdf.ts`, `gemini.ts` (`import 'server-only'`).
  - `payments/`: `midtrans.ts` (`import 'server-only'`).
- `supabase/migrations/`: Versioned SQL migrations and RLS policies.
- `proxy.ts`: Next.js 16 root Proxy file (never create `middleware.ts`).

## Layer Boundaries

1. `app/` routes stay thin: compose components from `components/features/` and delegate business logic to `lib/`.
2. `lib/domain/` must stay pure (no React, no `next/headers`, no network calls, no browser globals except explicit helpers).
3. `lib/ai/` and `lib/payments/` must import `'server-only'` at top of file. Never import them in Client Components.
4. Client components communicate with AI, ingestion, and Midtrans strictly through `/api/**` Route Handlers.

## Next.js 16 Conventions

- This project enables `cacheComponents: true` and `partialPrefetching: true` in `next.config.ts`.
- Do NOT export legacy route segment configs like `export const dynamic = 'force-dynamic'`.
- Do NOT read `cookies()` or `headers()` in root `app/layout.tsx` (keeps the static shell prerenderable).
- Use `proxy.ts` at the project root for session cookie refresh, authentication gating, and `profiles.role = 'admin'` enforcement (Next.js 16 replaced `middleware.ts`): unauthenticated workspace page requests redirect to `/login?next=...`, non-admin requests to `/admin/**` or legacy `/lab/models`, `/lab/economics` redirect to `/`, protected `/api/**` routes return `401`, and admin-only APIs (`/api/admin/**`, `/api/ai/compare-model`) return `403`.
- Always use `pnpm.cmd` and `npx.cmd` on Windows PowerShell.

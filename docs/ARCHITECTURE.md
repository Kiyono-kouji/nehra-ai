# Nehra AI Architecture

Nehra AI is a Next.js 16 (App Router, React 19, TypeScript, Tailwind CSS v4) remake of the original StudyFlow single-file HTML prototype, built for bilingual (`ID` default / `EN`) university students.

## Core System Flow

```mermaid
flowchart LR
  User["Student (Browser)"] --> Shell["Next.js App Router + Quiet Ink Adaptive UI"]
  Shell --> API["Route Handlers (app/api/**)"]
  API --> Domain["Pure Domain Engine (lib/domain/)"]
  API --> Privacy["PII Redaction & Guardrails"]
  Privacy --> AIRouter["Free Cloud AI Router (lib/ai/providers.ts)"]
  AIRouter --> Groq["Groq API (text primary)"]
  AIRouter --> OpenRouter["OpenRouter openrouter/free (fallback + image)"]
  AIRouter --> Gemini["Google Gemini API (PDF/OCR primary)"]
  API --> Midtrans["Midtrans Snap API"]
  Midtrans -- "Webhook SHA-512" --> API
  API --> Supa["Supabase (Auth, Postgres RLS, Storage)"]
  Shell -. "Local Demo Fallback (when env unset)" .-> Local["localStorage + Deterministic Simulator"]
```

## Directory Layout

```text
nehra-ai/
├── .agents/rules/              # Auto-discovered coding, design, security & Graphify rules
├── app/
│   ├── (auth)/
│   │   ├── login/page.tsx      # Email/Password + Google OAuth + Demo entry
│   │   └── auth/callback/route.ts
│   ├── (workspace)/
│   │   ├── layout.tsx          # AppShell wrapper
│   │   ├── page.tsx            # Dashboard
│   │   ├── semester/page.tsx   # RPS + Kalender Akademik + Class Schedule Studio
│   │   ├── schedule/page.tsx   # Weekly grid + list + manual/OCR class import
│   │   ├── study-plan/page.tsx # Sessions + partial/missed auto-reschedule
│   │   ├── assistant/page.tsx  # Multi-session chat + memory + feedback rules
│   │   ├── materials/page.tsx  # Uploaded notes/RPS + AI study workbench
│   │   ├── deadlines/page.tsx  # Tasks, exams, calendar milestones
│   │   ├── billing/page.tsx    # Quotas, tiers, Midtrans Snap checkout & orders
│   │   ├── profile/page.tsx    # Identity, language/theme preferences, password & usage
│   │   └── lab/
│   │       ├── quality/page.tsx   # 6-dimension Data Quality Lab
│   │       ├── models/page.tsx    # Token cost & latency benchmark
│   │       └── economics/page.tsx # Unit economics & margin simulator
│   ├── api/                    # Validated server Route Handlers
│   ├── globals.css             # Quiet Ink Adaptive CSS tokens + Tailwind v4 theme
│   └── layout.tsx              # Google Fonts + zero-FOUC theme bootstrap script
├── components/
│   ├── icons/NehraIcons.tsx    # Custom geometric SVG icons + NehraMark
│   ├── ui/                     # Reusable UI primitives
│   ├── shell/                  # Sidebar, Topbar, AppShell, WorkspaceProvider
│   └── features/               # Feature views & modals
├── docs/ARCHITECTURE.md
├── graphify-out/               # Knowledge graph JSON & GRAPH_REPORT.md
├── lib/
│   ├── ai/                     # server-only AI router, PDF parser, prompts & extraction
│   ├── config/                 # env flags & plan definitions
│   ├── domain/                 # pure time, privacy, scheduler, validator, economics, seed
│   ├── i18n/                   # ID/EN dictionaries & React context
│   ├── payments/               # server-only Midtrans Snap & SHA-512 verifier
│   ├── supabase/               # browser, server, admin clients & repository
│   └── types/domain.ts         # Shared TypeScript interfaces
├── supabase/migrations/
│   ├── 0001_nehra_init.sql          # Consolidated schema, triggers, RLS, majors seed, admin role, token usage, pgvector RAG
│   └── 0002_material_chunks_rag.sql # Additive pgvector migration for existing databases
├── design.md                   # Design system source of truth
└── proxy.ts                    # Next.js 16 session refresh proxy
```

## Semester Ingestion Pipeline

1. **RPS / Pedoman Akademik Prodi**: PDF, image, TXT, MD, or pasted text sent to `POST /api/ingestion/rps`. Uses native PDF vision plus `lib/ai/pdf.ts` text extraction fallback. For multi-semester `Pedoman Akademik Prodi` handbooks (Semesters 1-8 + concentration electives), the user must select and reconfirm their exact semester and courses before saving to `courses`, `materials`, `deadlines`, and `semester_documents`.
2. **Kalender Akademik**: Visual grid PDF, image, TXT, or pasted text sent to `POST /api/ingestion/calendar`. Extracts all semester terms (e.g., 1st and 2nd semester), UTS/UAS windows, multi-day holiday ranges (`endDate`), academic milestones, and campus recurring notes. Multi-semester calendars require selecting and reconfirming the matching term before saving. Saved holidays automatically block study session scheduling in `lib/domain/scheduler.ts`.
3. **Course Materials Extraction**: PDF, PPT/PPTX, DOC/DOCX, ODT/ODP, XLSX, RTF, HTML, TXT, MD, CSV, JSON, and images uploaded to `POST /api/ingestion/material` (`lib/ai/document-extract.ts`) using `unpdf` + `JSZip` XML extraction with AI transcription fallback for scanned PDFs/images.
4. **Full Vector RAG (`feat/full-rag`)**: Materials are chunked (`lib/domain/rag.ts`, 1,100 chars / 180 overlap), embedded via `gemini-embedding-001` (768-dim, `lib/ai/embeddings.ts`), and stored in `public.material_chunks` with HNSW cosine index + RLS `security invoker` RPC `match_material_chunks` (`lib/ai/rag-engine.ts`). All material Q&A, summary, session suggestion, and assistant queries retrieve top-K chunks with `[S1]` citations (falling back cleanly to in-memory cosine similarity and TF-IDF lexical ranking if `pgvector` is not yet migrated or embedding API is unavailable).
5. **Jadwal Kuliah (Class Schedule)**: Natural-language statement (typed or dictated via browser Web Speech API when supported) OR uploaded KRS/Siakad screenshot sent to `POST /api/ingestion/schedule`. Gemini normalizes Indonesian/English day names, 24-hour times, rooms, SKS, and checks class overlaps before saving to `class_schedules`.

## Midtrans Payment Lifecycle

1. User clicks upgrade on `/billing` -> `POST /api/payments/midtrans/checkout`.
2. Server looks up authoritative price from `lib/config/plans.ts` (`pro`: Rp49.000, `semester`: Rp139.000).
3. Creates `payment_orders` row (`status = 'pending'`) and requests Snap token from Midtrans API.
4. Browser calls `window.snap.pay(token)` (lazy loaded via `next/script`). If Midtrans keys are absent, runs verifiable local sandbox mode.
5. Midtrans posts webhook to `POST /api/payments/midtrans/webhook`. Server verifies SHA-512 `signature_key` using `crypto.timingSafeEqual`, updates order status idempotently, and activates `profiles.plan` + `plan_expires_at`.

## Graphify Workflow

- `pnpm.cmd run graphify:build`: Full initial knowledge graph scan.
- `pnpm.cmd run graphify:update`: Incremental SHA-256 cached update.
- `.git/hooks/post-commit`: Automatically triggers `graphify update .` after each commit.

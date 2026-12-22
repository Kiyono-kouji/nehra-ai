-- Nehra AI Consolidated Fresh-Start Supabase Migration
-- Includes all 13 active tables, RLS policies, composite indexes, admin role guard,
-- token-based usage metering, 58 UK Petra majors catalog, private storage bucket, and grants.
-- Fully idempotent: safe to run once on a fresh Supabase project (or re-run without errors).

create extension if not exists "pgcrypto";

-- Helper trigger function for updated_at
create or replace function public.handle_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = timezone('utc', now());
  return new;
end;
$$;

-- Guard trigger preventing authenticated browser clients from changing profiles.role
create or replace function public.guard_profile_privileged_columns()
returns trigger
language plpgsql
as $$
begin
  if auth.role() = 'authenticated' and new.role is distinct from old.role then
    raise exception 'Direct role modification is forbidden';
  end if;
  return new;
end;
$$;

-- 1. Profiles (extends auth.users)
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text not null default '',
  campus text not null default '',
  alias_id text not null default ('STUDENT_' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 6)),
  role text not null default 'student' check (role in ('student', 'admin')),
  plan text not null default 'free' check (plan in ('free', 'pro', 'semester')),
  plan_expires_at timestamptz,
  usage_ai_tokens bigint not null default 0,
  usage_input_tokens bigint not null default 0,
  usage_output_tokens bigint not null default 0,
  usage_ai_chats integer not null default 0,
  usage_image_scans integer not null default 0,
  usage_material_queries integer not null default 0,
  usage_verifier_runs integer not null default 0,
  usage_reset_at timestamptz not null default timezone('utc', now()),
  preferred_locale text not null default 'id' check (preferred_locale in ('id', 'en')),
  preferred_theme text not null default 'light' check (preferred_theme in ('light', 'dark')),
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_profiles_role on public.profiles (role);

drop trigger if exists profiles_updated_at on public.profiles;
create trigger profiles_updated_at
  before update on public.profiles
  for each row execute function public.handle_updated_at();

drop trigger if exists profiles_guard_privileged_columns on public.profiles;
create trigger profiles_guard_privileged_columns
  before update on public.profiles
  for each row execute function public.guard_profile_privileged_columns();

alter table public.profiles enable row level security;

drop policy if exists "Users select own profile" on public.profiles;
create policy "Users select own profile" on public.profiles for select using (auth.uid() = id);

drop policy if exists "Users update own profile" on public.profiles;
create policy "Users update own profile" on public.profiles for update using (auth.uid() = id);

drop policy if exists "Users insert own profile" on public.profiles;
create policy "Users insert own profile" on public.profiles for insert with check (auth.uid() = id);

-- Auto-create profile row on auth.users signup (persists full_name and campus/major)
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  insert into public.profiles (id, full_name, campus, alias_id)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'full_name', split_part(new.email, '@', 1), 'Mahasiswa'),
    coalesce(new.raw_user_meta_data ->> 'campus', ''),
    'STUDENT_' || upper(substr(replace(new.id::text, '-', ''), 1, 6))
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- 2. Majors Catalog (Petra Christian University / UK Petra)
create table if not exists public.majors (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  faculty text not null,
  degree_level text not null default 'S1' check (degree_level in ('S1', 'S2', 'S3', 'Profesi', 'Terapan')),
  is_active boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_majors_active_sort on public.majors (is_active, faculty, sort_order, name);

drop trigger if exists majors_updated_at on public.majors;
create trigger majors_updated_at
  before update on public.majors
  for each row execute function public.handle_updated_at();

alter table public.majors enable row level security;

drop policy if exists "Public read active majors" on public.majors;
create policy "Public read active majors"
  on public.majors for select
  using (is_active = true);

-- Seed 58 Petra Christian University (Universitas Kristen Petra) majors
insert into public.majors (name, faculty, degree_level, sort_order) values
  -- Fakultas Teknik Sipil dan Perencanaan (FTSP)
  ('Teknik Sipil', 'Fakultas Teknik Sipil dan Perencanaan (FTSP)', 'S1', 10),
  ('Arsitektur', 'Fakultas Teknik Sipil dan Perencanaan (FTSP)', 'S1', 20),
  ('Arsitektur Perumahan dan Real Estate', 'Fakultas Teknik Sipil dan Perencanaan (FTSP)', 'S1', 30),
  ('Magister Teknik Sipil', 'Fakultas Teknik Sipil dan Perencanaan (FTSP)', 'S2', 40),
  ('Magister Arsitektur', 'Fakultas Teknik Sipil dan Perencanaan (FTSP)', 'S2', 50),
  ('Doktor Teknik Sipil', 'Fakultas Teknik Sipil dan Perencanaan (FTSP)', 'S3', 60),

  -- Fakultas Teknologi Industri (FTI)
  ('Teknik Industri', 'Fakultas Teknologi Industri (FTI)', 'S1', 10),
  ('Teknik Elektro', 'Fakultas Teknologi Industri (FTI)', 'S1', 20),
  ('Internet of Things (IoT)', 'Fakultas Teknologi Industri (FTI)', 'S1', 30),
  ('Teknik Mesin dan Desain Berkelanjutan', 'Fakultas Teknologi Industri (FTI)', 'S1', 40),
  ('Otomotif', 'Fakultas Teknologi Industri (FTI)', 'S1', 50),
  ('Global Logistics and Supply Chain', 'Fakultas Teknologi Industri (FTI)', 'S1', 60),
  ('International Business Engineering (INTL)', 'Fakultas Teknologi Industri (FTI)', 'S1', 70),
  ('Informatika', 'Fakultas Teknologi Industri (FTI)', 'S1', 80),
  ('Sistem Informasi Bisnis', 'Fakultas Teknologi Industri (FTI)', 'S1', 90),
  ('Sains Data dan Analitika', 'Fakultas Teknologi Industri (FTI)', 'S1', 100),
  ('Teknologi Pangan', 'Fakultas Teknologi Industri (FTI)', 'S1', 110),
  ('Kecerdasan Buatan (AI)', 'Fakultas Teknologi Industri (FTI)', 'S1', 120),
  ('Magister Teknik Industri', 'Fakultas Teknologi Industri (FTI)', 'S2', 130),
  ('Pendidikan Profesi Insinyur (PPI)', 'Fakultas Teknologi Industri (FTI)', 'Profesi', 140),

  -- School of Business and Management (SBM)
  ('Manajemen Bisnis', 'School of Business and Management (SBM)', 'S1', 10),
  ('Keuangan dan Investasi', 'School of Business and Management (SBM)', 'S1', 20),
  ('Branding dan Digital Marketing', 'School of Business and Management (SBM)', 'S1', 30),
  ('Bisnis Pariwisata (Creative Tourism)', 'School of Business and Management (SBM)', 'S1', 40),
  ('Manajemen Perhotelan', 'School of Business and Management (SBM)', 'S1', 50),
  ('Manajemen Bisnis Kuliner', 'School of Business and Management (SBM)', 'S1', 60),
  ('Akuntansi Bisnis', 'School of Business and Management (SBM)', 'S1', 70),
  ('Akuntansi Perpajakan', 'School of Business and Management (SBM)', 'S1', 80),
  ('Manajemen Bisnis Ritel', 'School of Business and Management (SBM)', 'S1', 90),
  ('Transformasi Bisnis Digital', 'School of Business and Management (SBM)', 'S1', 100),
  ('Perdagangan dan Keuangan Internasional', 'School of Business and Management (SBM)', 'S1', 110),
  ('International Business Management (INTL)', 'School of Business and Management (SBM)', 'S1', 120),
  ('International Business Accounting (INTL)', 'School of Business and Management (SBM)', 'S1', 130),
  ('International Digital Accounting and Fraud (INTL)', 'School of Business and Management (SBM)', 'S1', 140),
  ('Hukum Bisnis', 'School of Business and Management (SBM)', 'S1', 150),
  ('Magister Manajemen', 'School of Business and Management (SBM)', 'S2', 160),
  ('Doktor Ilmu Manajemen / Leadership and Management', 'School of Business and Management (SBM)', 'S3', 170),

  -- Fakultas Humaniora dan Industri Kreatif (FHIK)
  ('Desain Komunikasi Visual (DKV)', 'Fakultas Humaniora dan Industri Kreatif (FHIK)', 'S1', 10),
  ('Desain Interior', 'Fakultas Humaniora dan Industri Kreatif (FHIK)', 'S1', 20),
  ('Desain Tekstil dan Fashion', 'Fakultas Humaniora dan Industri Kreatif (FHIK)', 'S1', 30),
  ('Ilmu Komunikasi / Komunikasi Strategis', 'Fakultas Humaniora dan Industri Kreatif (FHIK)', 'S1', 40),
  ('Media Interaktif dan Imagineering', 'Fakultas Humaniora dan Industri Kreatif (FHIK)', 'S1', 50),
  ('International Program in Digital Media (INTL)', 'Fakultas Humaniora dan Industri Kreatif (FHIK)', 'S1', 60),
  ('English for Business', 'Fakultas Humaniora dan Industri Kreatif (FHIK)', 'S1', 70),
  ('English for Creative Industry', 'Fakultas Humaniora dan Industri Kreatif (FHIK)', 'S1', 80),
  ('Sastra Tionghoa', 'Fakultas Humaniora dan Industri Kreatif (FHIK)', 'S1', 90),
  ('Magister Desain', 'Fakultas Humaniora dan Industri Kreatif (FHIK)', 'S2', 100),
  ('Magister Sastra', 'Fakultas Humaniora dan Industri Kreatif (FHIK)', 'S2', 110),
  ('Magister Penulisan Kreatif', 'Fakultas Humaniora dan Industri Kreatif (FHIK)', 'S2', 120),

  -- Fakultas Keguruan dan Ilmu Pendidikan (FKIP)
  ('Pendidikan Guru Sekolah Dasar (PGSD)', 'Fakultas Keguruan dan Ilmu Pendidikan (FKIP)', 'S1', 10),
  ('Pendidikan Guru PAUD', 'Fakultas Keguruan dan Ilmu Pendidikan (FKIP)', 'S1', 20),
  ('International Teacher Education Program (INTL)', 'Fakultas Keguruan dan Ilmu Pendidikan (FKIP)', 'S1', 30),

  -- Fakultas Kedokteran (FK)
  ('Sarjana Kedokteran', 'Fakultas Kedokteran (FK)', 'S1', 10),
  ('Pendidikan Profesi Dokter', 'Fakultas Kedokteran (FK)', 'Profesi', 20),

  -- Fakultas Kedokteran Gigi (FKG)
  ('Sarjana Kedokteran Gigi', 'Fakultas Kedokteran Gigi (FKG)', 'S1', 10),
  ('Pendidikan Profesi Dokter Gigi', 'Fakultas Kedokteran Gigi (FKG)', 'Profesi', 20),

  -- Petra Business School (PBS)
  ('Global Entrepreneurship and Innovation', 'Petra Business School (PBS)', 'Terapan', 10),
  ('Applied Finance', 'Petra Business School (PBS)', 'Terapan', 20)
on conflict (name) do update
set
  faculty = excluded.faculty,
  degree_level = excluded.degree_level,
  sort_order = excluded.sort_order,
  is_active = true;

-- 3. Semesters
create table if not exists public.semesters (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  name text not null,
  start_date date not null default '2026-09-01',
  end_date date not null default '2026-12-20',
  week_start date not null default '2026-11-23',
  active_date date not null default '2026-11-24',
  academic_calendar_json jsonb not null default '{}'::jsonb,
  recall_across_chats boolean not null default true,
  enable_feedback_learning boolean not null default true,
  is_active boolean not null default false,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_semesters_user on public.semesters (user_id);

drop trigger if exists semesters_updated_at on public.semesters;
create trigger semesters_updated_at
  before update on public.semesters
  for each row execute function public.handle_updated_at();

alter table public.semesters enable row level security;

drop policy if exists "Users manage own semesters" on public.semesters;
create policy "Users manage own semesters" on public.semesters for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- 4. Semester Documents (RPS, Kalender Akademik, KRS image, raw materials)
create table if not exists public.semester_documents (
  id uuid primary key default gen_random_uuid(),
  semester_id uuid not null references public.semesters (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  doc_type text not null check (doc_type in ('rps', 'academic_calendar', 'schedule_image', 'schedule_text', 'material')),
  filename text not null,
  storage_path text,
  mime_type text,
  extracted_json jsonb not null default '{}'::jsonb,
  raw_text text not null default '',
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_semester_docs_sem on public.semester_documents (semester_id);
create index if not exists idx_semester_docs_user_sem on public.semester_documents (user_id, semester_id);

drop trigger if exists semester_documents_updated_at on public.semester_documents;
create trigger semester_documents_updated_at
  before update on public.semester_documents
  for each row execute function public.handle_updated_at();

alter table public.semester_documents enable row level security;

drop policy if exists "Users manage own semester documents" on public.semester_documents;
create policy "Users manage own semester documents" on public.semester_documents for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- 5. Courses
create table if not exists public.courses (
  id uuid primary key default gen_random_uuid(),
  semester_id uuid not null references public.semesters (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  course_code text not null,
  course_name text not null,
  sks integer not null default 2 check (sks between 1 and 6),
  lecturer text not null default '',
  exam_date date,
  rps_topics_json jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  unique (semester_id, course_code)
);

create index if not exists idx_courses_sem on public.courses (semester_id);
create index if not exists idx_courses_user_sem on public.courses (user_id, semester_id);

drop trigger if exists courses_updated_at on public.courses;
create trigger courses_updated_at
  before update on public.courses
  for each row execute function public.handle_updated_at();

alter table public.courses enable row level security;

drop policy if exists "Users manage own courses" on public.courses;
create policy "Users manage own courses" on public.courses for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- 6. Class Schedules
create table if not exists public.class_schedules (
  id uuid primary key default gen_random_uuid(),
  semester_id uuid not null references public.semesters (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  class_code text not null default '',
  course_code text not null,
  course_name text not null,
  sks integer not null default 2 check (sks between 1 and 6),
  day_of_week text not null check (day_of_week in ('Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu', 'Minggu')),
  date_iso date not null,
  start_time text not null,
  end_time text not null,
  duration_min integer not null default 120,
  room text not null default 'TBD',
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_class_schedules_sem on public.class_schedules (semester_id);
create index if not exists idx_class_schedules_user_sem on public.class_schedules (user_id, semester_id);

drop trigger if exists class_schedules_updated_at on public.class_schedules;
create trigger class_schedules_updated_at
  before update on public.class_schedules
  for each row execute function public.handle_updated_at();

alter table public.class_schedules enable row level security;

drop policy if exists "Users manage own class schedules" on public.class_schedules;
create policy "Users manage own class schedules" on public.class_schedules for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- 7. Study Sessions
create table if not exists public.study_sessions (
  id uuid primary key default gen_random_uuid(),
  semester_id uuid not null references public.semesters (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  session_code text not null,
  course_code text not null,
  topic text not null,
  date_iso date not null,
  start_time text not null,
  end_time text not null,
  planned_min integer not null default 60,
  actual_min integer not null default 0,
  remaining_min integer not null default 60,
  status text not null default 'pending' check (status in ('pending', 'completed', 'partial', 'missed', 'extended')),
  change_type text not null default 'added' check (change_type in ('original', 'added', 'rescheduled')),
  origin_session_id text,
  rescheduled_to_json jsonb,
  location_label text not null default 'Rumah',
  test_sks integer,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_study_sessions_sem on public.study_sessions (semester_id);
create index if not exists idx_study_sessions_user_sem_date on public.study_sessions (user_id, semester_id, date_iso);

drop trigger if exists study_sessions_updated_at on public.study_sessions;
create trigger study_sessions_updated_at
  before update on public.study_sessions
  for each row execute function public.handle_updated_at();

alter table public.study_sessions enable row level security;

drop policy if exists "Users manage own study sessions" on public.study_sessions;
create policy "Users manage own study sessions" on public.study_sessions for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- 8. Deadlines
create table if not exists public.deadlines (
  id uuid primary key default gen_random_uuid(),
  semester_id uuid not null references public.semesters (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  course_code text not null,
  sks integer not null default 2,
  kind text not null check (kind in ('Tugas', 'Ujian', 'Kalender')),
  title text not null,
  due_date date not null,
  priority text not null default 'medium' check (priority in ('high', 'medium', 'low')),
  is_completed boolean not null default false,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_deadlines_sem on public.deadlines (semester_id);
create index if not exists idx_deadlines_user_sem_due on public.deadlines (user_id, semester_id, due_date);

drop trigger if exists deadlines_updated_at on public.deadlines;
create trigger deadlines_updated_at
  before update on public.deadlines
  for each row execute function public.handle_updated_at();

alter table public.deadlines enable row level security;

drop policy if exists "Users manage own deadlines" on public.deadlines;
create policy "Users manage own deadlines" on public.deadlines for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- 9. Materials
create table if not exists public.materials (
  id uuid primary key default gen_random_uuid(),
  semester_id uuid not null references public.semesters (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  course_code text not null,
  filename text not null,
  format text not null default 'TEXT',
  sections_count integer not null default 1,
  location_ref text not null default '',
  content text not null default '',
  storage_path text,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_materials_sem on public.materials (semester_id);
create index if not exists idx_materials_user_sem on public.materials (user_id, semester_id);

drop trigger if exists materials_updated_at on public.materials;
create trigger materials_updated_at
  before update on public.materials
  for each row execute function public.handle_updated_at();

alter table public.materials enable row level security;

drop policy if exists "Users manage own materials" on public.materials;
create policy "Users manage own materials" on public.materials for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- 10. Chat Sessions
create table if not exists public.chat_sessions (
  id uuid primary key default gen_random_uuid(),
  semester_id uuid not null references public.semesters (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  title text not null default 'Obrolan Baru',
  messages_json jsonb not null default '[]'::jsonb,
  pending_actions_json jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_chat_sessions_sem on public.chat_sessions (semester_id);
create index if not exists idx_chat_sessions_user_sem_updated on public.chat_sessions (user_id, semester_id, updated_at desc);

drop trigger if exists chat_sessions_updated_at on public.chat_sessions;
create trigger chat_sessions_updated_at
  before update on public.chat_sessions
  for each row execute function public.handle_updated_at();

alter table public.chat_sessions enable row level security;

drop policy if exists "Users manage own chat sessions" on public.chat_sessions;
create policy "Users manage own chat sessions" on public.chat_sessions for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- 11. Memory Notes
create table if not exists public.memory_notes (
  id uuid primary key default gen_random_uuid(),
  semester_id uuid not null references public.semesters (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  content text not null,
  source_chat_id text,
  created_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_memory_notes_sem on public.memory_notes (semester_id);
create index if not exists idx_memory_notes_user_sem on public.memory_notes (user_id, semester_id);

alter table public.memory_notes enable row level security;

drop policy if exists "Users manage own memory notes" on public.memory_notes;
create policy "Users manage own memory notes" on public.memory_notes for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- 12. Learned Rules
create table if not exists public.learned_rules (
  id uuid primary key default gen_random_uuid(),
  semester_id uuid not null references public.semesters (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  rule_text text not null,
  category text not null default 'preference',
  is_enabled boolean not null default true,
  source_feedback text not null default '',
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_learned_rules_sem on public.learned_rules (semester_id);
create index if not exists idx_learned_rules_user_sem on public.learned_rules (user_id, semester_id);

drop trigger if exists learned_rules_updated_at on public.learned_rules;
create trigger learned_rules_updated_at
  before update on public.learned_rules
  for each row execute function public.handle_updated_at();

alter table public.learned_rules enable row level security;

drop policy if exists "Users manage own learned rules" on public.learned_rules;
create policy "Users manage own learned rules" on public.learned_rules for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- 13. Payment Orders (Midtrans Snap)
create table if not exists public.payment_orders (
  id uuid primary key default gen_random_uuid(),
  order_id text not null unique,
  user_id uuid not null references public.profiles (id) on delete cascade,
  plan_id text not null check (plan_id in ('pro', 'semester')),
  gross_amount integer not null,
  status text not null default 'pending' check (status in ('pending', 'settlement', 'capture', 'deny', 'cancel', 'expire', 'demo_paid')),
  snap_token text,
  redirect_url text,
  payment_type text,
  midtrans_payload jsonb not null default '{}'::jsonb,
  paid_at timestamptz,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_payment_orders_user on public.payment_orders (user_id);
create index if not exists idx_payment_orders_order_id on public.payment_orders (order_id);
create index if not exists idx_payment_orders_user_created on public.payment_orders (user_id, created_at desc);

drop trigger if exists payment_orders_updated_at on public.payment_orders;
create trigger payment_orders_updated_at
  before update on public.payment_orders
  for each row execute function public.handle_updated_at();

alter table public.payment_orders enable row level security;

drop policy if exists "Users read own payment orders" on public.payment_orders;
create policy "Users read own payment orders" on public.payment_orders for select using (auth.uid() = user_id);

drop policy if exists "Users insert own pending orders" on public.payment_orders;
create policy "Users insert own pending orders" on public.payment_orders for insert with check (auth.uid() = user_id and status = 'pending');

-- 14. Material Chunks (pgvector RAG store, RLS + auth.uid() isolated)
create extension if not exists vector;

create table if not exists public.material_chunks (
  id uuid primary key default gen_random_uuid(),
  semester_id uuid not null references public.semesters (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  course_code text not null,
  filename text not null,
  chunk_index integer not null,
  content text not null,
  token_estimate integer not null default 0,
  embedding vector(768),
  created_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_material_chunks_user_sem on public.material_chunks (user_id, semester_id);
create index if not exists idx_material_chunks_course on public.material_chunks (user_id, semester_id, course_code);
create index if not exists idx_material_chunks_embedding_hnsw on public.material_chunks using hnsw (embedding vector_cosine_ops);

alter table public.material_chunks enable row level security;

drop policy if exists "Users manage own material chunks" on public.material_chunks;
create policy "Users manage own material chunks"
  on public.material_chunks for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create or replace function public.match_material_chunks(
  query_embedding vector(768),
  p_semester_id uuid,
  p_course_code text default null,
  p_filename text default null,
  match_count integer default 6
)
returns table (
  id uuid,
  course_code text,
  filename text,
  chunk_index integer,
  content text,
  similarity double precision
)
language sql
stable
security invoker
set search_path = public
as $$
  select
    mc.id,
    mc.course_code,
    mc.filename,
    mc.chunk_index,
    mc.content,
    1 - (mc.embedding <=> query_embedding) as similarity
  from public.material_chunks mc
  where mc.user_id = auth.uid()
    and mc.semester_id = p_semester_id
    and mc.embedding is not null
    and (p_course_code is null or upper(mc.course_code) = upper(p_course_code))
    and (p_filename is null or mc.filename = p_filename)
  order by mc.embedding <=> query_embedding
  limit greatest(1, least(match_count, 20));
$$;

grant execute on function public.match_material_chunks(vector, uuid, text, text, integer) to authenticated, service_role;

-- Private Storage Bucket for Uploaded RPS / Academic Calendar / Schedule Images
insert into storage.buckets (id, name, public)
values ('semester-documents', 'semester-documents', false)
on conflict (id) do nothing;

drop policy if exists "Users upload own semester docs" on storage.objects;
create policy "Users upload own semester docs"
  on storage.objects for insert
  to authenticated
  with check (bucket_id = 'semester-documents' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "Users read own semester docs" on storage.objects;
create policy "Users read own semester docs"
  on storage.objects for select
  to authenticated
  using (bucket_id = 'semester-documents' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "Users delete own semester docs" on storage.objects;
create policy "Users delete own semester docs"
  on storage.objects for delete
  to authenticated
  using (bucket_id = 'semester-documents' and (storage.foldername(name))[1] = auth.uid()::text);

-- Schema & table privileges for Supabase API roles (RLS enforces per-user isolation)
grant usage on schema public to anon, authenticated, service_role;
grant select, insert, update, delete on all tables in schema public to authenticated, service_role;
grant usage, select on all sequences in schema public to authenticated, service_role;
grant select on public.majors to anon, authenticated;
grant all on public.majors to service_role;

-- Run after signing up on your new Supabase account to promote your admin user:
-- update public.profiles p
-- set role = 'admin'
-- from auth.users u
-- where u.id = p.id and lower(u.email) = 'your-email@domain.com';

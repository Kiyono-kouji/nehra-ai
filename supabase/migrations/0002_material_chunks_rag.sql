-- Additive pgvector migration for RAG material chunk indexing and RLS-isolated semantic retrieval.
-- Compatible with gemini-embedding-001 (768 dimensions). Safe to run multiple times.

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

create index if not exists idx_material_chunks_user_sem
  on public.material_chunks (user_id, semester_id);

create index if not exists idx_material_chunks_course
  on public.material_chunks (user_id, semester_id, course_code);

create index if not exists idx_material_chunks_embedding_hnsw
  on public.material_chunks using hnsw (embedding vector_cosine_ops);

alter table public.material_chunks enable row level security;

drop policy if exists "Users manage own material chunks" on public.material_chunks;
create policy "Users manage own material chunks"
  on public.material_chunks for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

grant select, insert, update, delete on public.material_chunks to authenticated, service_role;

-- SECURITY INVOKER guarantees Postgres RLS and auth.uid() prevent any cross-account reads.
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

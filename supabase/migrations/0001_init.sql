create extension if not exists pgcrypto;

create table profiles (
  user_id uuid primary key default auth.uid() references auth.users on delete cascade,
  data jsonb not null,
  cv_file_path text,
  updated_at timestamptz not null default now()
);

create table jobs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  title text not null,
  company text,
  location text,
  work_mode text not null default 'unknown' check (work_mode in ('onsite','remote','hybrid','unknown')),
  employment_type text,
  experience_text text,
  exp_min numeric,
  exp_max numeric,
  salary_text text,
  posted_at date,
  expires_at date,
  source text not null,
  apply_url text not null check (apply_url ~* '^https?://'),
  canonical_url text not null,
  description text not null default '',
  dedupe_key text not null,
  first_seen_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  last_verified_at timestamptz,
  status text not null default 'unverified' check (status in ('active','expired','unverified')),
  unique (user_id, dedupe_key),
  unique (user_id, canonical_url),
  unique (id, user_id)
);

create table saved_jobs (
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  job_id uuid not null,
  created_at timestamptz not null default now(),
  primary key (user_id, job_id),
  foreign key (job_id, user_id) references jobs (id, user_id) on delete cascade
);

create table applications (
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  job_id uuid not null,
  status text not null default 'Not Applied'
    check (status in ('Not Applied','Applied','Assessment','Interview','Offer','Rejected')),
  applied_on date,
  notes text not null default '',
  updated_at timestamptz not null default now(),
  primary key (user_id, job_id),
  foreign key (job_id, user_id) references jobs (id, user_id) on delete cascade
);

create table company_boards (
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  provider text not null check (provider in ('greenhouse','lever','ashby')),
  slug text not null check (slug ~ '^[A-Za-z0-9_-]{1,80}$'),
  company text not null,
  primary key (user_id, provider, slug)
);

-- Run history now; scheduled runs and notifications build on it in Phase 2.
create table sync_runs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  added int not null default 0,
  updated int not null default 0,
  expired int not null default 0,
  report jsonb not null default '[]'
);

do $$
declare t text;
begin
  foreach t in array array['profiles','jobs','saved_jobs','applications','company_boards','sync_runs'] loop
    execute format('alter table %I enable row level security', t);
    execute format('create policy own_rows on %I for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid())', t);
    execute format('grant select, insert, update, delete on %I to authenticated', t);
  end loop;
end $$;

-- Private CV storage: each user can only touch files under their own folder.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('cvs', 'cvs', false, 5242880, array['application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document']);
create policy cv_own on storage.objects for all to authenticated
  using (bucket_id = 'cvs' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'cvs' and (storage.foldername(name))[1] = auth.uid()::text);

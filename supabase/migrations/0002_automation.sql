-- Phase 2. Adds only; no Phase 1 data is changed or removed.
alter table jobs add column source_id text, add column match_score int;
alter table applications add column follow_up_on date, add column interview_on date;
alter table sync_runs
  add column trigger text not null default 'manual' check (trigger in ('manual','scheduled')),
  add column slot_key text,
  add column status text not null default 'running' check (status in ('running','success','partial','failed')),
  add column high int not null default 0;
update sync_runs set status = 'success' where finished_at is not null;
create unique index sync_runs_slot on sync_runs (user_id, slot_key);

-- Search schedule and notification preferences.
create table automation_settings (
  user_id uuid primary key default auth.uid() references auth.users on delete cascade,
  enabled boolean not null default false,
  search_times text[] not null default '{09:00,14:00,19:00}',
  min_score int not null default 70 check (min_score between 0 and 100),
  queries text[] not null default array['SAP B1 Functional Consultant','SAP Business One Support','Junior ERP Consultant',
    'Oracle EBS Trainee','Oracle EBS Functional Consultant','ERP Support','ERP Implementation','Junior Business Systems Analyst'],
  email_enabled boolean not null default true,
  telegram_enabled boolean not null default false,
  telegram_chat_id text not null default '' check (telegram_chat_id ~ '^-?\d{0,20}$'),
  report_enabled boolean not null default true,
  report_time text not null default '20:00' check (report_time ~ '^([01]\d|2[0-3]):[0-5]\d$'),
  reminders_enabled boolean not null default true,
  last_tick_at timestamptz
);

create table notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  kind text not null,
  channel text not null check (channel in ('inapp','email','telegram')),
  dedupe_key text not null,
  job_id uuid references jobs (id) on delete set null,
  title text not null,
  body text not null,
  status text not null default 'pending' check (status in ('pending','sent','failed')),
  attempts int not null default 0,
  error text,
  created_at timestamptz not null default now(),
  sent_at timestamptz,
  read_at timestamptz,
  unique (user_id, channel, dedupe_key)
);

create table company_watch (
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  name text not null,
  careers_url text not null default '' check (careers_url = '' or careers_url ~* '^https?://'),
  primary key (user_id, name)
);

create table automation_logs (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  level text not null check (level in ('info','warn','error')),
  source text not null,
  message text not null,
  created_at timestamptz not null default now()
);

create table api_usage (
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  source text not null,
  day date not null,
  calls int not null default 0,
  primary key (user_id, source, day)
);

do $$
declare t text;
begin
  foreach t in array array['automation_settings','notifications','company_watch','automation_logs','api_usage'] loop
    execute format('alter table %I enable row level security', t);
    execute format('create policy own_rows on %I for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid())', t);
  end loop;
end $$;
grant select, insert, update, delete on automation_settings, company_watch to authenticated;
grant select, update on notifications to authenticated;
grant select on automation_logs, api_usage to authenticated;
grant all on profiles, jobs, saved_jobs, applications, company_boards, sync_runs,
  automation_settings, notifications, company_watch, automation_logs, api_usage to service_role;

create function bump_usage(p_user uuid, p_source text, p_day date) returns int language sql as $$
  insert into api_usage (user_id, source, day, calls) values (p_user, p_source, p_day, 1)
  on conflict (user_id, source, day) do update set calls = api_usage.calls + 1
  returning calls;
$$;
revoke all on function bump_usage(uuid, text, date) from public;
grant execute on function bump_usage(uuid, text, date) to service_role;

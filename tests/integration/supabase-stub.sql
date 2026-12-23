-- Stand-ins for what Supabase provides, for testing on plain PostgreSQL only. Never run on Supabase.
create role authenticated nologin; create role service_role nologin bypassrls; create role anon nologin;
create schema auth; create table auth.users(id uuid primary key);
create function auth.uid() returns uuid language sql stable as $$
  select nullif(coalesce(nullif(current_setting('request.jwt.claims', true), '')::json->>'sub', current_setting('app.uid', true)), '')::uuid $$;
grant usage on schema auth, public to authenticated, service_role;
create schema storage; create table storage.buckets(id text primary key, name text, public bool, file_size_limit int, allowed_mime_types text[]);
create table storage.objects(bucket_id text, name text); alter table storage.objects enable row level security;
create function storage.foldername(n text) returns text[] language sql as $$ select string_to_array(n,'/') $$;

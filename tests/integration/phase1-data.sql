insert into auth.users values ('00000000-0000-0000-0000-00000000000a'), ('00000000-0000-0000-0000-00000000000b');
insert into jobs (id, user_id, title, company, source, apply_url, canonical_url, dedupe_key)
  values ('11111111-1111-1111-1111-111111111111', '00000000-0000-0000-0000-00000000000a', 'TEST FIXTURE old job', 'Old Co', 'Manual', 'https://old.example/1', 'https://old.example/1', 'old');
insert into saved_jobs (user_id, job_id) values ('00000000-0000-0000-0000-00000000000a', '11111111-1111-1111-1111-111111111111');
insert into applications (user_id, job_id, status, notes) values ('00000000-0000-0000-0000-00000000000a', '11111111-1111-1111-1111-111111111111', 'Applied', 'keep me');

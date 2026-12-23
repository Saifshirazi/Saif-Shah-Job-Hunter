-- Run once in the Supabase SQL editor after deploying run-automation.
-- Replace YOUR_PROJECT_REF and YOUR_CRON_SECRET (the same value as the CRON_SECRET function secret).
create extension if not exists pg_cron;
create extension if not exists pg_net;
select vault.create_secret('YOUR_CRON_SECRET', 'cron_secret');

select cron.schedule('job-hunter-tick', '*/15 * * * *', $$
  select net.http_post(
    url := 'https://YOUR_PROJECT_REF.supabase.co/functions/v1/run-automation',
    headers := jsonb_build_object('Content-Type', 'application/json',
      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret')),
    body := '{}'::jsonb,
    timeout_milliseconds := 60000
  );
$$);

-- Check:  select * from cron.job_run_details order by start_time desc limit 5;
--         select status_code, content, error_msg from net._http_response order by created desc limit 5;
-- Stop:   select cron.unschedule('job-hunter-tick');

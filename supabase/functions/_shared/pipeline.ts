// Search -> dedupe -> match -> save -> alert. Used by "Run now" and by the scheduler.
// Every query filters by user_id because the scheduler connects with the service role.
import { board, careerjet, jooble, type Board } from './sources.ts';
import { canonicalUrl, dedupeKey } from './normalize.ts';
import { matchJob } from './matching.ts';
import { alertText, buildReport } from './alerts.ts';
import { withRetry } from './http.ts';
import { karachi } from './schedule.ts';
import { DEFAULT_PROFILE, DEFAULT_SETTINGS } from './defaults.ts';
import type { Job, JobInput, Profile, Settings } from './types.ts';

type DB = any; // Supabase client
export type Env = (name: string) => string | undefined;

const ok = <T extends { error: any; data: any }>(r: T) => { if (r.error) throw new Error(r.error.message); return r.data; };

export async function loadContext(db: DB, userId: string) {
  const p = ok(await db.from('profiles').select('data').eq('user_id', userId).maybeSingle());
  const s = ok(await db.from('automation_settings').select('*').eq('user_id', userId).maybeSingle());
  return {
    profile: { ...DEFAULT_PROFILE, ...(p?.data ?? {}) } as Profile,
    settings: { ...DEFAULT_SETTINGS, ...(s ?? {}) } as Settings,
  };
}

export const log = (db: DB, userId: string, level: 'info' | 'warn' | 'error', source: string, message: string) =>
  db.from('automation_logs').insert({ user_id: userId, level, source, message: message.slice(0, 500) });

/** Count a call and refuse it once the daily limit is reached. */
export async function allow(db: DB, userId: string, source: string, limit: number) {
  const n = ok(await db.rpc('bump_usage', { p_user: userId, p_source: source, p_day: karachi().date }));
  return n <= limit;
}

export interface RunOptions {
  userId: string; trigger: 'manual' | 'scheduled'; slot?: string; location?: string; queries?: string[];
  endUser?: { ip: string; agent: string }; env: Env; fetcher?: typeof fetch;
}

export async function runSearch(db: DB, o: RunOptions) {
  const { userId, env } = o;
  const f = withRetry(o.fetcher ?? fetch);
  const { profile, settings } = await loadContext(db, userId);

  // Claiming the slot first means two schedulers cannot run it twice.
  const claim = await db.from('sync_runs').insert({ user_id: userId, trigger: o.trigger, slot_key: o.slot ?? null }).select('id').single();
  if (claim.error) {
    if (claim.error.code === '23505') return null;
    throw new Error(claim.error.message);
  }

  const location = o.location ?? 'Karachi';
  const queries = o.queries?.length ? o.queries : settings.queries;
  const report: { source: string; found: number; error?: string; skipped?: string }[] = [];
  const found: JobInput[] = [];
  const checked: { source: string; live: Set<string> }[] = [];

  async function attempt(source: string, api: string, limit: number, fn: () => Promise<JobInput[]>) {
    try {
      if (!(await allow(db, userId, api, limit))) { report.push({ source, found: 0, skipped: 'Daily limit reached' }); return; }
      const jobs = await fn(); found.push(...jobs); report.push({ source, found: jobs.length });
    } catch (e) {
      const message = (e as Error).message;
      report.push({ source, found: 0, error: message });
      await log(db, userId, 'error', source, message);
    }
  }

  try {
    const key = env('CAREERJET_API_KEY');
    // Careerjet wants the searching visitor's IP and browser. A timer has neither, so it is opt-in.
    const scheduledIp = env('CAREERJET_ALLOW_SCHEDULED') === 'true' ? env('CAREERJET_USER_IP') : undefined;
    const endUser = o.endUser ?? (scheduledIp ? { ip: scheduledIp, agent: 'SaifJobHunter/2.0' } : undefined);
    if (!key) report.push({ source: 'Careerjet', found: 0, skipped: 'Not configured' });
    else if (!endUser) report.push({ source: 'Careerjet', found: 0, skipped: 'Manual runs only (see README)' });
    else {
      const user = { ...endUser, site: env('CAREERJET_SITE_URL') || env('ALLOWED_ORIGIN') || '' };
      // "Remote" is searched once across Pakistan, the rest in the priority city.
      for (const q of queries.slice(0, 8))
        await attempt(`Careerjet: ${q}`, 'careerjet', 100, () => careerjet(f, key, q, location, user));
      await attempt('Careerjet: remote', 'careerjet', 100, () => careerjet(f, key, 'ERP remote', 'Pakistan', user));
    }

    const jb = env('JOOBLE_API_KEY');
    if (!jb) report.push({ source: 'Jooble', found: 0, skipped: 'Not configured' });
    else {
      // One query per run, rotating, to protect a small request allowance. No retries: each one is counted.
      const prior = await db.from('sync_runs').select('id', { count: 'exact', head: true }).eq('user_id', userId);
      const q = o.queries?.length ? o.queries[0] : queries[(prior.count ?? 0) % queries.length];
      await attempt(`Jooble: ${q}`, 'jooble', Number(env('JOOBLE_DAILY_LIMIT') || 5),
        () => jooble(o.fetcher ?? fetch, jb, q, location, env('JOOBLE_HOST') || 'pk.jooble.org'));
    }

    const boards = ok(await db.from('company_boards').select('provider, slug, company').eq('user_id', userId).limit(30)) as Board[];
    for (const b of boards) {
      await attempt(`${b.company} careers`, b.provider, 200, async () => {
        const r = await board(f, b);
        checked.push({ source: `${b.company} careers`, live: new Set(r.allUrls.map(canonicalUrl)) });
        return r.jobs;
      });
    }

    const now = new Date().toISOString();
    const existing: any[] = [];
    for (let from = 0; ; from += 1000) {
      const page = ok(await db.from('jobs').select('id, dedupe_key, canonical_url, source, source_id, description, status')
        .eq('user_id', userId).order('id').range(from, from + 999));
      existing.push(...page);
      if (page.length < 1000) break;
    }
    const index = new Map<string, any>();
    const keys = (j: any) => [`k:${j.dedupe_key}`, `u:${j.canonical_url}`, ...(j.source_id ? [`s:${j.source}:${j.source_id}`] : [])];
    for (const r of existing) for (const k of keys(r)) index.set(k, r);

    let added = 0, updated = 0, expired = 0;
    const fresh: Job[] = [];
    for (const j of found) {
      const row = { ...j, dedupe_key: dedupeKey(j), canonical_url: canonicalUrl(j.apply_url) };
      const old = keys(row).map((k) => index.get(k)).find(Boolean);
      // Only an employer's own feed counts as verification; aggregators can lag.
      const verified = j.source.endsWith(' careers') ? { status: 'active', last_verified_at: now } : {};
      if (old) {
        if (!old.id) continue;
        const { error } = await db.from('jobs').update({ last_seen_at: now, ...verified,
          ...(j.description.length > (old.description?.length ?? 0) ? { description: j.description } : {}) })
          .eq('id', old.id).eq('user_id', userId);
        if (!error) updated++;
      } else {
        const score = matchJob(j, profile).score;
        const ins = await db.from('jobs').insert({ ...row, ...verified, user_id: userId, match_score: score }).select('*').single();
        if (!ins.error) { added++; fresh.push(ins.data); }
        for (const k of keys(row)) index.set(k, {});
      }
    }
    // Gone from the employer's own feed means taken down. Age alone never expires a job.
    for (const c of checked) {
      const gone = existing.filter((r) => r.source === c.source && r.status !== 'expired' && !c.live.has(r.canonical_url)).map((r) => r.id);
      if (gone.length) {
        ok(await db.from('jobs').update({ status: 'expired', last_verified_at: now }).eq('user_id', userId).in('id', gone));
        expired += gone.length;
      }
    }

    const high = fresh.filter((j) => j.status !== 'expired' && matchJob(j, profile).score >= settings.min_score);
    for (const j of high) await queue(db, userId, settings, 'job', j.dedupe_key, alertText(j, profile), j.id);

    const failed = report.filter((r) => r.error).length, worked = report.filter((r) => !r.error && !r.skipped).length;
    const status = worked === 0 ? 'failed' : failed ? 'partial' : 'success';
    ok(await db.from('sync_runs').update({ finished_at: new Date().toISOString(), added, updated, expired, high: high.length, report, status })
      .eq('id', claim.data.id));
    return { added, updated, expired, high: high.length, report, status };
  } catch (e) {
    await db.from('sync_runs').update({ finished_at: new Date().toISOString(), status: 'failed', report }).eq('id', claim.data.id);
    await log(db, userId, 'error', 'pipeline', (e as Error).message);
    throw e;
  }
}

/** One row per channel. The unique key stops the same vacancy alerting twice. */
export async function queue(db: DB, userId: string, s: Settings, kind: string, dedupe: string,
  msg: { title: string; body: string }, jobId: string | null = null) {
  const channels = ['inapp', ...(s.email_enabled ? ['email'] : []), ...(s.telegram_enabled && s.telegram_chat_id ? ['telegram'] : [])];
  const rows = channels.map((channel) => ({ user_id: userId, kind, channel, dedupe_key: dedupe, job_id: jobId,
    title: msg.title.slice(0, 200), body: msg.body, status: channel === 'inapp' ? 'sent' : 'pending' }));
  ok(await db.from('notifications').upsert(rows, { onConflict: 'user_id,channel,dedupe_key', ignoreDuplicates: true }));
}

/** Send pending email and Telegram messages; failures are retried on later ticks, five times at most. */
export async function deliver(db: DB, userId: string, emailTo: string | null, s: Settings, env: Env, fetcher: typeof fetch = fetch) {
  const pending = ok(await db.from('notifications').select('*').eq('user_id', userId).neq('status', 'sent').lt('attempts', 5)
    .neq('channel', 'inapp').order('created_at').limit(40)) as any[];
  const f = withRetry(fetcher, 2);
  async function send(rows: any[], fn: () => Promise<void>) {
    let patch: any = { status: 'sent', error: null, sent_at: new Date().toISOString() };
    try { await fn(); }
    catch (e) {
      patch = { status: 'failed', error: (e as Error).message.slice(0, 300) };
      await log(db, userId, 'error', rows[0].channel, patch.error);
    }
    for (const r of rows) ok(await db.from('notifications').update({ ...patch, attempts: r.attempts + 1 }).eq('id', r.id));
  }

  const mail = pending.filter((n) => n.channel === 'email' && s.email_enabled);
  // Job alerts are grouped into one email; reports and reminders go on their own.
  const groups = [mail.filter((n) => n.kind === 'job'), ...mail.filter((n) => n.kind !== 'job').map((n) => [n])].filter((g) => g.length);
  for (const g of groups) {
    await send(g, async () => {
      const key = env('RESEND_API_KEY');
      if (!key || !emailTo) throw new Error('Email is not configured (RESEND_API_KEY)');
      const res = await f('https://api.resend.com/emails', {
        method: 'POST',
        headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', 'Idempotency-Key': `${g[0].id}-${g.length}` },
        body: JSON.stringify({ from: env('EMAIL_FROM') || 'onboarding@resend.dev', to: [emailTo],
          subject: g.length > 1 ? `${g.length} new job matches` : g[0].title, text: g.map((n) => n.body).join('\n\n----------\n\n') }),
      });
      if (!res.ok) throw new Error(`Email service returned ${res.status}`);
    });
  }
  for (const n of pending.filter((x) => x.channel === 'telegram' && s.telegram_enabled)) {
    await send([n], async () => {
      const token = env('TELEGRAM_BOT_TOKEN');
      if (!token) throw new Error('Telegram is not configured (TELEGRAM_BOT_TOKEN)');
      const res = await f(`https://api.telegram.org/bot${token}/sendMessage`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chat_id: s.telegram_chat_id, text: n.body.slice(0, 4000), link_preview_options: { is_disabled: true } }),
      });
      if (!res.ok) throw new Error(`Telegram returned ${res.status}`);
    });
  }
}

export async function dailyReport(db: DB, userId: string, profile: Profile, s: Settings, date: string, now = new Date()) {
  const jobs = ok(await db.from('jobs').select('*').eq('user_id', userId).order('first_seen_at', { ascending: false }).limit(1000));
  const apps = ok(await db.from('applications').select('*').eq('user_id', userId));
  await queue(db, userId, s, 'report', `report:${date}`, buildReport(jobs, profile, apps, now));
}

export async function reminders(db: DB, userId: string, s: Settings, date: string) {
  const apps = ok(await db.from('applications').select('job_id, follow_up_on, interview_on, status, jobs(title, company, apply_url)').eq('user_id', userId)) as any[];
  const tomorrow = new Date(Date.parse(date) + 864e5).toISOString().slice(0, 10);
  for (const a of apps) {
    if (['Offer', 'Rejected'].includes(a.status)) continue;
    const who = `${a.jobs?.title ?? 'Job'} at ${a.jobs?.company ?? 'company not published'}`;
    if (a.follow_up_on && a.follow_up_on <= date)
      await queue(db, userId, s, 'reminder', `followup:${a.job_id}:${a.follow_up_on}`, { title: `Follow up: ${who}`, body: `Follow-up due ${a.follow_up_on}: ${who}\n${a.jobs?.apply_url ?? ''}` }, a.job_id);
    if (a.interview_on === date || a.interview_on === tomorrow)
      await queue(db, userId, s, 'reminder', `interview:${a.job_id}:${a.interview_on}`, { title: `Interview ${a.interview_on}: ${who}`, body: `Interview on ${a.interview_on}: ${who}\n${a.jobs?.apply_url ?? ''}` }, a.job_id);
  }
}

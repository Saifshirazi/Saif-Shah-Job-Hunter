// Real database and query layer; external services are faked. Fixtures are test data only.
import { createHmac } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { describe, expect, it } from 'vitest';
import { tick } from '../../supabase/functions/_shared/tick';

const secret = process.env.INTEGRATION_SECRET;
const A = '00000000-0000-0000-0000-00000000000a', B = '00000000-0000-0000-0000-00000000000b';
const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');
function client(role: string, sub?: string) {
  const head = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ role, sub })}`;
  const jwt = `${head}.${createHmac('sha256', secret!).update(head).digest('base64url')}`;
  return createClient('http://localhost:3999', jwt, { auth: { persistSession: false },
    global: { fetch: (u, i) => fetch(String(u).replace('/rest/v1', ''), i) } });
}

describe.skipIf(!secret)('scheduled automation', () => {
  const sent: { url: string; body: any }[] = [];
  let feed = [{ id: 1, title: 'SAP Business One Functional Consultant', absolute_url: 'https://boards.greenhouse.io/x/jobs/1',
    location: { name: 'Karachi' }, content: 'SAP B1 implementation, SQL, Crystal Reports, DTW. 1-2 years experience. Engineering or IT degree.' }];
  let mailStatus = 200;
  const fake = (async (input: any, init?: any) => {
    const url = String(input);
    if (url.includes('greenhouse')) return Response.json({ jobs: feed });
    sent.push({ url, body: JSON.parse(init.body) });
    return new Response('{}', { status: mailStatus });
  }) as typeof fetch;
  const env = (n: string) => ({ RESEND_API_KEY: 'test' } as Record<string, string>)[n];
  const at = (t: string) => new Date(`2030-01-10T${t}:00+05:00`);

  it('keeps Phase 1 data, searches once per slot, alerts once, retries and expires', async () => {
    const db = client('service_role');
    const run = (t: string) => tick(db, A, 'me@example.com', env, at(t), fake);
    const must = async (q: any) => { const r = await q; expect(r.error).toBeNull(); return r.data; };
    await must(db.from('automation_settings').insert({ user_id: A }));
    await must(db.from('company_boards').insert({ user_id: A, provider: 'greenhouse', slug: 'x', company: 'Fixture Co' }));
    expect((await must(db.from('applications').select('notes')))[0].notes).toBe('keep me');

    expect(await run('09:05')).toEqual([]); // paused by default
    await must(db.from('automation_settings').update({ enabled: true }).eq('user_id', A));

    mailStatus = 500;
    expect(await run('09:05')).toEqual(['search 2030-01-10 09:00']);
    let mail = await must(db.from('notifications').select('status, attempts, error, body').eq('channel', 'email').eq('kind', 'job'));
    expect(mail).toHaveLength(1);
    expect(mail[0].status).toBe('failed');
    for (const part of ['Company: Fixture Co', 'Location: Karachi', 'Experience required:', 'Date posted:', 'Apply: https://', 'Why:'])
      expect(mail[0].body).toContain(part);

    mailStatus = 200;
    expect(await run('09:20')).toEqual([]); // same slot: no second search, delivery retried
    mail = await must(db.from('notifications').select('status, attempts').eq('channel', 'email').eq('kind', 'job'));
    expect(mail[0]).toEqual({ status: 'sent', attempts: 2 });

    const before = sent.length;
    expect(await run('14:00')).toEqual(['search 2030-01-10 14:00']);
    expect(sent.length).toBe(before); // same vacancy: no repeat alert

    feed = [];
    expect(await run('19:00')).toEqual(['search 2030-01-10 19:00']);
    expect((await must(db.from('jobs').select('status').eq('company', 'Fixture Co')))[0].status).toBe('expired');
    expect((await must(db.from('jobs').select('status').eq('company', 'Old Co')))[0].status).toBe('unverified');

    await must(db.from('applications').update({ follow_up_on: '2030-01-10' }).eq('user_id', A));
    expect(await run('20:00')).toContain('report');
    await run('20:15');
    const kinds = await must(db.from('notifications').select('kind, status').eq('channel', 'email'));
    expect(kinds.filter((k: any) => k.kind === 'report')).toEqual([{ kind: 'report', status: 'sent' }]);
    expect(kinds.filter((k: any) => k.kind === 'reminder')).toHaveLength(1);
  }, 30000);

  it('isolates users and limits what the browser can write', async () => {
    const other = client('authenticated', B), mine = client('authenticated', A);
    expect((await other.from('notifications').select('*')).data).toEqual([]);
    expect((await mine.from('notifications').select('*')).data!.length).toBeGreaterThan(0);
    expect((await mine.from('notifications').update({ read_at: new Date().toISOString() }).eq('channel', 'inapp')).error).toBeNull();
    expect((await mine.from('api_usage').insert({ source: 'x', day: '2030-01-01' })).error).not.toBeNull();
    expect((await mine.rpc('bump_usage', { p_user: A, p_source: 'x', p_day: '2030-01-01' })).error).not.toBeNull();
    expect((await mine.from('automation_settings').upsert({ user_id: A, min_score: 75 })).error).toBeNull();
    expect((await mine.from('company_watch').upsert({ user_id: A, name: 'Acme' })).error).toBeNull();
    expect((await mine.from('applications').upsert({ user_id: A, job_id: '11111111-1111-1111-1111-111111111111', status: 'Interview', interview_on: '2030-02-01' })).error).toBeNull();
    expect((await mine.from('applications').select('notes')).data![0].notes).toBe('keep me');
  });
});

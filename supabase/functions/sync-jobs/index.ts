// "Run now" from the app.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { cors } from '../_shared/cors.ts';
import { deliver, loadContext, runSearch } from '../_shared/pipeline.ts';

Deno.serve(async (req) => {
  const origin = Deno.env.get('ALLOWED_ORIGIN') ?? 'http://localhost:5173';
  const headers = { ...cors(origin), 'Content-Type': 'application/json' };
  if (req.method === 'OPTIONS') return new Response('ok', { headers });
  const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers });

  const url = Deno.env.get('SUPABASE_URL')!;
  const token = (req.headers.get('Authorization') ?? '').replace('Bearer ', '');
  const caller = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!);
  const { data: auth } = await caller.auth.getUser(token);
  if (!auth.user) return reply({ error: 'Sign in required' }, 401);
  const owner = Deno.env.get('OWNER_USER_ID');
  if (!owner || auth.user.id !== owner) return reply({ error: 'Not allowed. Check OWNER_USER_ID.' }, 403);
  const db = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);

  const { data: recent } = await db.from('sync_runs').select('id').eq('user_id', owner)
    .eq('trigger', 'manual').gt('started_at', new Date(Date.now() - 10 * 60e3).toISOString()).limit(1);
  if (recent?.length) return reply({ error: 'A search ran in the last 10 minutes. Try again shortly.' }, 429);

  const body = await req.json().catch(() => ({}));
  try {
    const result = await runSearch(db, {
      userId: owner, trigger: 'manual', env: (n) => Deno.env.get(n),
      location: String(body.location ?? 'Karachi').slice(0, 60),
      queries: Array.isArray(body.queries) ? body.queries.slice(0, 8).map((q: unknown) => String(q).slice(0, 80)) : undefined,
      endUser: { ip: (req.headers.get('x-forwarded-for') ?? '').split(',')[0].trim() || '0.0.0.0', agent: req.headers.get('user-agent') ?? 'SaifJobHunter' },
    });
    const { settings } = await loadContext(db, owner);
    await deliver(db, owner, auth.user.email ?? null, settings, (n) => Deno.env.get(n));
    return reply(result);
  } catch (e) {
    return reply({ error: `Search failed: ${(e as Error).message}` }, 500);
  }
});

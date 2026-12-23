// Called by pg_cron every 15 minutes. Protected by a shared secret, not a user login.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { tick } from '../_shared/tick.ts';

Deno.serve(async (req) => {
  const secret = Deno.env.get('CRON_SECRET'), owner = Deno.env.get('OWNER_USER_ID');
  if (!secret || secret.length < 24 || !owner) return new Response('Set CRON_SECRET (24+ characters) and OWNER_USER_ID', { status: 500 });
  if (req.headers.get('x-cron-secret') !== secret) return new Response('Forbidden', { status: 403 });
  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const { data } = await db.auth.admin.getUserById(owner);
  const done = await tick(db, owner, data.user?.email ?? null, (n) => Deno.env.get(n));
  return Response.json({ done });
});

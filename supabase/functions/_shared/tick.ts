// One scheduler tick. Safe to call as often as you like.
import { dueSlot, karachi } from './schedule.ts';
import { dailyReport, deliver, loadContext, log, queue, reminders, runSearch, type Env } from './pipeline.ts';

export async function tick(db: any, userId: string, emailTo: string | null, env: Env, now = new Date(), fetcher?: typeof fetch) {
  const { profile, settings } = await loadContext(db, userId);
  const done: string[] = [];
  await db.from('automation_settings').update({ last_tick_at: now.toISOString() }).eq('user_id', userId);
  if (!settings.enabled) return done;
  const step = async (name: string, fn: () => Promise<void>) => {
    try { await fn(); } catch (e) { await log(db, userId, 'error', name, (e as Error).message); }
  };
  const slot = dueSlot(settings.search_times, now);
  if (slot) await step('search', async () => {
    const r = await runSearch(db, { userId, trigger: 'scheduled', slot, env, fetcher });
    if (!r) return;
    done.push(`search ${slot}`);
    if (r.status === 'failed') await queue(db, userId, settings, 'error', `fail:${slot.slice(0, 10)}`,
      { title: 'Job search failed', body: `No source could be searched at ${slot}. Open Automation to see why.` });
  });
  if (settings.reminders_enabled) await step('reminders', () => reminders(db, userId, settings, karachi(now).date));
  const report = settings.report_enabled ? dueSlot([settings.report_time], now) : null;
  if (report) await step('report', async () => {
    await dailyReport(db, userId, profile, settings, report.slice(0, 10), now);
    done.push('report');
  });
  await step('delivery', () => deliver(db, userId, emailTo, settings, env, fetcher));
  return done;
}

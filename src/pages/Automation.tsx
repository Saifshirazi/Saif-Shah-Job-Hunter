import { useState } from 'react';
import { buildReport } from '../../supabase/functions/_shared/alerts';
import { matchJob } from '../../supabase/functions/_shared/matching';
import { isHttpUrl } from '../../supabase/functions/_shared/normalize';
import { karachi, nextRun, validTime } from '../../supabase/functions/_shared/schedule';
import { parseBoardUrl } from '../../supabase/functions/_shared/sources';
import type { Settings } from '../../supabase/functions/_shared/types';
import { useStore } from '../lib/store';

const when = (s?: string | null) => s ? new Date(s).toLocaleString('en-GB', { timeZone: 'Asia/Karachi', dateStyle: 'medium', timeStyle: 'short' }) : 'Never';

export default function Automation() {
  const s = useStore();
  const [f, setF] = useState<Settings>(s.settings);
  const [times, setTimes] = useState(s.settings.search_times.join(', '));
  const [queries, setQueries] = useState(s.settings.queries.join('\n'));
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [name, setName] = useState('');
  const [url, setUrl] = useState('');

  const report = buildReport(s.jobs, s.profile, s.applications);
  const last = s.runs.find((r) => r.status === 'success' || r.status === 'partial');
  const failures = [
    ...(s.runs[0]?.report.filter((r) => r.error).map((r) => `${r.source}: ${r.error}`) ?? []),
    ...s.notices.filter((n) => n.status === 'failed').slice(0, 5).map((n) => `${n.channel}: ${n.error}`),
  ];
  const alive = !!s.settings.last_tick_at && Date.now() - Date.parse(s.settings.last_tick_at) < 45 * 60e3;
  const state = !s.cloud ? 'Needs Supabase' : !s.settings.enabled ? 'Paused' : alive ? 'Running' : 'Scheduler not responding';
  const inbox = s.notices.filter((n) => n.channel === 'inapp');
  const stats: [string, string | number][] = [
    ['Workflow status', state],
    ['Last successful search', when(last?.finished_at)],
    ['Next scheduled search', s.cloud ? nextRun(s.settings) ?? 'Not scheduled' : 'Not scheduled'],
    ['Jobs discovered', s.jobs.length],
    [`New high matches (24h)`, s.jobs.filter((j) => Date.now() - Date.parse(j.first_seen_at) < 864e5 && matchJob(j, s.profile).score >= s.settings.min_score).length],
    ['API calls today', s.usage.filter((u) => u.day === karachi().date).map((u) => `${u.source} ${u.calls}`).join(', ') || 'None'],
  ];

  async function save(patch: Partial<Settings> = {}) {
    const search_times = [...new Set(times.split(/[,\s]+/).filter(Boolean))].sort();
    if (!search_times.length || search_times.length > 6 || !search_times.every(validTime)) return setMsg('Enter 1 to 6 times as HH:MM, for example 09:00, 14:00, 19:00.');
    if (!/^-?\d{0,20}$/.test(f.telegram_chat_id)) return setMsg('Telegram chat ID must be a number.');
    const next = { ...f, ...patch, search_times, queries: queries.split('\n').map((q) => q.trim()).filter(Boolean).slice(0, 8) };
    if (!next.queries.length) return setMsg('Keep at least one search term.');
    setF(next);
    if (await s.saveSettings(next)) setMsg('Saved.');
  }
  async function runNow() {
    setBusy(true); setMsg('');
    try {
      const r = await s.invoke('sync-jobs', {});
      await s.reload();
      setMsg(r ? `${r.status}: ${r.added} new, ${r.high} high match.` : 'Already running.');
    } catch (e) { setMsg((e as Error).message); }
    setBusy(false);
  }
  async function watch() {
    if (!name.trim() || (url && !isHttpUrl(url))) return setMsg('Enter a company name and, optionally, a full careers page link.');
    if (await s.addWatch({ name: name.trim(), careers_url: url.trim() })) { setName(''); setUrl(''); }
  }
  const check = (key: 'email_enabled' | 'telegram_enabled' | 'report_enabled' | 'reminders_enabled', label: string) => (
    <label className="flex gap-2 text-sm"><input type="checkbox" checked={f[key]} onChange={(e) => setF({ ...f, [key]: e.target.checked })} />{label}</label>);

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">Automation</h1>
      {!s.cloud && <p className="card text-sm text-amber-600">Scheduled searches and email or Telegram alerts need Supabase (see README). Today's report and the watchlist work here now.</p>}
      {msg && <p role="status" className="card text-sm">{msg}</p>}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">{stats.map(([k, v]) => <div key={k} className="card"><p className="text-xs text-slate-500">{k}</p><p className="font-semibold">{v}</p></div>)}</div>
      {failures.length > 0 && <section className="card text-sm"><h2 className="font-semibold text-red-600">Failed integrations</h2><ul>{failures.map((x, i) => <li key={i}>{x}</li>)}</ul></section>}

      {s.cloud && (
        <section className="card space-y-3">
          <h2 className="font-semibold">Controls</h2>
          <div className="flex flex-wrap gap-2">
            <button className="btn-primary" onClick={() => save({ enabled: !s.settings.enabled })}>{s.settings.enabled ? 'Pause automation' : 'Enable automation'}</button>
            <button className="btn" disabled={busy} onClick={runNow}>{busy ? 'Searching…' : 'Run search now'}</button>
          </div>
          <label className="block"><span className="label">Search times (Pakistan time)</span><input className="input" value={times} onChange={(e) => setTimes(e.target.value)} /></label>
          <label className="block"><span className="label">Search terms (up to 8)</span><textarea className="input h-40" value={queries} onChange={(e) => setQueries(e.target.value)} /></label>
          <label className="block"><span className="label">Alert me at this score or higher</span><input className="input" type="number" min="0" max="100" value={f.min_score} onChange={(e) => setF({ ...f, min_score: Math.min(100, Math.max(0, +e.target.value)) })} /></label>
          {check('email_enabled', 'Email alerts (to your login email)')}
          {check('telegram_enabled', 'Telegram alerts')}
          {f.telegram_enabled && <input className="input" aria-label="Telegram chat ID" placeholder="Telegram chat ID" value={f.telegram_chat_id} onChange={(e) => setF({ ...f, telegram_chat_id: e.target.value.trim() })} />}
          {check('report_enabled', 'Daily report')}
          {f.report_enabled && <label className="block"><span className="label">Report time (Pakistan time)</span><input type="time" className="input" value={f.report_time} onChange={(e) => e.target.value && setF({ ...f, report_time: e.target.value })} /></label>}
          {check('reminders_enabled', 'Follow-up and interview reminders')}
          <button className="btn" onClick={() => save()}>Save settings</button>
        </section>)}

      <section className="card space-y-1 text-sm">
        <h2 className="font-semibold">Report for the last 24 hours</h2>
        {report.counts.map(([k, n]) => <p key={k} className="flex justify-between"><span>{k}</span><b>{n}</b></p>)}
        {report.attention.map((a, i) => <p key={i} className="break-words text-amber-600">{a}</p>)}
      </section>

      <section className="card space-y-2">
        <h2 className="font-semibold">Company watchlist</h2>
        <input className="input" placeholder="Company name" aria-label="Company name" value={name} onChange={(e) => setName(e.target.value)} />
        <input className="input" placeholder="Official careers page (https://…)" aria-label="Careers page" value={url} onChange={(e) => setUrl(e.target.value.trim())} />
        <button className="btn" onClick={watch}>Watch company</button>
        {s.watch.map((w) => (
          <div key={w.name} className="flex justify-between gap-2 border-t border-slate-200 pt-2 text-sm dark:border-slate-800">
            <span>{w.name} · {parseBoardUrl(w.careers_url) ? (s.cloud ? 'checked automatically' : 'automatic with Supabase') : 'check by hand'}{isHttpUrl(w.careers_url) && <> · <a className="underline" href={w.careers_url} target="_blank" rel="noopener noreferrer">open ↗</a></>}</span>
            <button className="text-red-600" onClick={() => s.removeWatch(w)}>Remove</button>
          </div>))}
      </section>

      <section className="card space-y-2 text-sm">
        <div className="flex justify-between"><h2 className="font-semibold">Notifications</h2>{inbox.some((n) => !n.read_at) && <button className="underline" onClick={s.markRead}>Mark all read</button>}</div>
        {!s.notices.length && <p className="text-slate-500">None yet.</p>}
        {s.notices.slice(0, 30).map((n) => (
          <details key={n.id} className="border-t border-slate-200 pt-2 dark:border-slate-800">
            <summary className={n.read_at || n.channel !== 'inapp' ? '' : 'font-semibold'}>{n.title} <span className="text-xs text-slate-500">{n.channel} · {n.status} · {when(n.created_at)}</span></summary>
            <p className="whitespace-pre-wrap break-words pt-1">{n.body}</p>
          </details>))}
      </section>

      <section className="card space-y-1 text-sm">
        <h2 className="font-semibold">Search history and errors</h2>
        {s.runs.slice(0, 10).map((r) => <p key={r.id}>{when(r.started_at)} · {r.trigger} · {r.status} · {r.added} new</p>)}
        {s.logs.slice(0, 10).map((l) => <p key={l.id} className="text-red-600">{when(l.created_at)} · {l.source}: {l.message}</p>)}
        {!s.runs.length && !s.logs.length && <p className="text-slate-500">No runs yet.</p>}
      </section>
    </div>
  );
}

import { useState } from 'react';
import { Link } from 'react-router-dom';
import type { Job } from '../../supabase/functions/_shared/types';
import { APP_STATUSES } from '../../supabase/functions/_shared/types';
import { matchJob, HIGH_MATCH, category, extractRequirements, relevantExperience } from '../../supabase/functions/_shared/matching';
import { isHttpUrl } from '../../supabase/functions/_shared/normalize';
import { freshness, isNew } from '../lib/jobs';
import { useStore } from '../lib/store';

const date = (s: string | null) => (s ? new Date(s).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : 'Not published');

export default function JobCard({ job }: { job: Job }) {
  const s = useStore();
  const [open, setOpen] = useState(false);
  const [review, setReview] = useState('');
  const [busy, setBusy] = useState(false);
  const m = matchJob(job, s.profile);
  const saved = s.saved.includes(job.id);
  const app = s.applications.find((a) => a.job_id === job.id);
  const fresh = freshness(job);
  const tone = m.score >= HIGH_MATCH ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
    : m.score >= 50 ? 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
    : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300';

  async function aiReview() {
    setBusy(true);
    try { setReview((await s.invoke('ai-review', { job_id: job.id })).text); }
    catch (e) { setReview((e as Error).message); }
    setBusy(false);
  }

  return (
    <article className="card">
      <div className="flex gap-3">
        <div className={`flex h-14 w-14 shrink-0 flex-col items-center justify-center rounded-xl ${tone}`}>
          <span className="text-lg font-bold leading-none">{m.score}</span><span className="text-[10px]">{category(m.score).split(' ')[0]}</span>
        </div>
        <div className="min-w-0 flex-1">
          <h3 className="break-words font-semibold">{job.title}
            {s.watch.some((w) => job.company?.toLowerCase().includes(w.name.toLowerCase())) && <span className="ml-2 rounded bg-fuchsia-600 px-1.5 text-[10px] uppercase text-white">Watchlist</span>}
            {isNew(job) && <span className="ml-2 rounded bg-indigo-600 px-1.5 text-[10px] uppercase text-white">New</span>}</h3>
          <p className="text-sm text-slate-600 dark:text-slate-400">{job.company ?? 'Company not published'} · {job.location ?? 'Location not published'}</p>
          <p className="text-xs text-slate-500">{job.source} · {fresh === 'expired' ? '⛔ Expired' : fresh === 'stale' ? '⚠ Not re-checked in 30+ days' : fresh === 'active' ? '✓ Verified' : 'Not verified'}
            {m.limitedInfo && ' · score based on limited details'}</p>
        </div>
      </div>
      <dl className="mt-3 grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
        {[['Type', job.employment_type ?? 'Not published'], ['Experience', job.experience_text ?? 'Not stated'],
          ['Salary', job.salary_text ?? 'Not published'], ['Posted', date(job.posted_at)]].map(([k, v]) => (
          <div key={k}><dt className="text-slate-500">{k}</dt><dd className="font-medium">{v}</dd></div>))}
      </dl>
      <div className="mt-3 flex flex-wrap gap-2">
        {isHttpUrl(job.apply_url) && <a className="btn-primary" href={job.apply_url} target="_blank" rel="noopener noreferrer">Open listing ↗</a>}
        <button className="btn" onClick={() => s.toggleSaved(job.id)} aria-pressed={saved}>{saved ? '★ Saved' : '☆ Save'}</button>
        <Link className="btn" to={`/apply/${job.id}`}>Prepare application</Link>
        <button className="btn" onClick={() => setOpen(!open)} aria-expanded={open}>{open ? 'Hide' : 'Why this score'}</button>
        <select className="input !w-auto" aria-label="Application status" value={app?.status ?? 'Not Applied'}
          onChange={(e) => s.setApplication({ job_id: job.id, notes: app?.notes ?? '', applied_on: app?.applied_on ?? null, status: e.target.value as never })}>
          {APP_STATUSES.map((x) => <option key={x}>{x}</option>)}
        </select>
      </div>
      {open && (
        <div className="mt-3 space-y-3 border-t border-slate-200 pt-3 text-sm dark:border-slate-800">
          {m.parts.map((p) => (
            <div key={p.label}>
              <div className="flex justify-between"><span className="font-medium">{p.label}</span><span>{p.got}/{p.max}</span></div>
              <div className="h-1.5 rounded bg-slate-200 dark:bg-slate-800"><div className="h-1.5 rounded bg-indigo-500" style={{ width: `${(p.got / p.max) * 100}%` }} /></div>
              <p className="text-xs text-slate-500">{p.note}</p>
            </div>))}
          <p><b>Your matching qualifications:</b> {m.matched.join(', ') || 'None detected'}</p>
          <p><b>Skill gaps:</b> {m.missing.join(', ') || 'None detected'}</p>
          <p><b>Missing requirements:</b> {m.requirements.join('; ') || 'None detected (read the listing to confirm)'}</p>
          {relevantExperience(job, s.profile).length > 0 && <div><b>Relevant experience:</b><ul className="list-disc pl-5">{relevantExperience(job, s.profile).map((l, i) => <li key={i}>{l}</li>)}</ul></div>}
          {extractRequirements(job.description).length > 0 && <div><b>Stated in the listing:</b><ul className="list-disc pl-5">{extractRequirements(job.description).map((l, i) => <li key={i}>{l}</li>)}</ul></div>}
          <p className="text-xs text-slate-500">This is this app's own estimate, not an employer's ATS score.</p>
          <p className="max-h-48 overflow-y-auto whitespace-pre-wrap rounded-lg bg-slate-100 p-3 text-xs dark:bg-slate-800">{job.description || 'No description captured.'}</p>
          <p className="text-xs text-slate-500">Last verified: {job.last_verified_at ? date(job.last_verified_at) : 'never'} · Last seen: {date(job.last_seen_at)} · Closing date: {date(job.expires_at)}</p>
          <div className="flex flex-wrap gap-2">
            {s.cloud && <button className="btn" disabled={busy} onClick={aiReview}>{busy ? 'Reviewing…' : 'AI second opinion'}</button>}
            <button className="btn" onClick={() => s.setJobStatus(job.id, 'active')}>I checked: still open</button>
            <button className="btn" onClick={() => s.setJobStatus(job.id, 'expired')}>Mark expired</button>
            <button className="btn" onClick={() => confirm('Delete this job and its application notes?') && s.deleteJob(job.id)}>Delete</button>
          </div>
          {review && <p className="whitespace-pre-wrap rounded-lg border border-indigo-300 p-3 dark:border-indigo-800">{review}</p>}
        </div>)}
    </article>
  );
}

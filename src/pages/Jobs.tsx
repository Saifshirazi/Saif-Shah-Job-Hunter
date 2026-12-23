import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { matchJob } from '../../supabase/functions/_shared/matching';
import { FILTERS, applyFilters, freshness, type FilterKey } from '../lib/jobs';
import { useStore } from '../lib/store';
import JobCard from '../components/JobCard';

export default function Jobs({ savedOnly = false }) {
  const s = useStore();
  const [params, setParams] = useSearchParams();
  const active = (params.get('f')?.split(',') ?? []).filter((k): k is FilterKey => k in FILTERS);
  const view = params.get('view') ?? '';
  const [query, setQuery] = useState('');
  const [showExpired, setShowExpired] = useState(false);
  const [sort, setSort] = useState('match');
  const toggle = (k: FilterKey) => {
    const next = active.includes(k) ? active.filter((x) => x !== k) : [...active, k];
    const p = new URLSearchParams(params);
    next.length ? p.set('f', next.join(',')) : p.delete('f');
    setParams(p, { replace: true });
  };
  let list = applyFilters(savedOnly ? s.jobs.filter((j) => s.saved.includes(j.id)) : s.jobs, active, query);
  if (view === 'new') list = list.filter((j) => Date.now() - Date.parse(j.first_seen_at) < 3 * 864e5);
  if (view === 'high') list = list.filter((j) => matchJob(j, s.profile).score >= 70);
  if (!showExpired && !savedOnly) list = list.filter((j) => freshness(j) !== 'expired');
  const scored = list.map((j) => ({ j, score: matchJob(j, s.profile).score }))
    .sort((a, b) => sort === 'match' ? b.score - a.score : (b.j.posted_at ?? '').localeCompare(a.j.posted_at ?? ''));

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">{savedOnly ? 'Saved jobs' : 'Jobs'}</h1>
      <div className="flex gap-2">
        <input className="input" placeholder="Search title, company, skill…" aria-label="Search jobs" value={query} onChange={(e) => setQuery(e.target.value)} />
        <select className="input !w-auto" aria-label="Sort" value={sort} onChange={(e) => setSort(e.target.value)}>
          <option value="match">Best match</option><option value="date">Newest posted</option>
        </select>
      </div>
      <div className="flex flex-wrap gap-2">
        {(Object.keys(FILTERS) as FilterKey[]).map((k) => (
          <button key={k} aria-pressed={active.includes(k)} onClick={() => toggle(k)}
            className={`chip ${active.includes(k) ? '!border-indigo-600 bg-indigo-600 text-white' : ''}`}>{FILTERS[k][0]}</button>))}
        {view && <button className="chip" onClick={() => setParams({})}>{view === 'new' ? 'New only' : 'High match only'} ✕</button>}
        <label className="flex items-center gap-1 text-xs"><input type="checkbox" checked={showExpired} onChange={(e) => setShowExpired(e.target.checked)} /> Show expired</label>
      </div>
      <p className="text-sm text-slate-500">{scored.length} shown</p>
      {scored.map(({ j }) => <JobCard key={j.id} job={j} />)}
      {!scored.length && <div className="card text-center text-sm">
        {s.jobs.length === 0 ? <>No jobs yet. <Link className="text-indigo-600 underline" to="/find">Find or import vacancies</Link>.</> : 'Nothing matches these filters.'}
      </div>}
    </div>
  );
}

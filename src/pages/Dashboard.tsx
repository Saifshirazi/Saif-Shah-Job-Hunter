import { Link } from 'react-router-dom';
import { matchJob, HIGH_MATCH } from '../../supabase/functions/_shared/matching';
import { FILTERS, freshness, isNew } from '../lib/jobs';
import { useStore } from '../lib/store';
import JobCard from '../components/JobCard';

export default function Dashboard() {
  const s = useStore();
  const open = s.jobs.filter((j) => freshness(j) !== 'expired');
  const ranked = open.map((j) => ({ j, m: matchJob(j, s.profile).score })).sort((a, b) => b.m - a.m);
  const stats: [string, number, string][] = [
    ['Total discovered', s.jobs.length, '/jobs'],
    ['New (3 days)', open.filter((j) => isNew(j)).length, '/jobs?view=new'],
    ['High match (70+)', ranked.filter((r) => r.m >= HIGH_MATCH).length, '/jobs?view=high'],
    ['Karachi', open.filter(FILTERS.karachi[1]).length, '/jobs?f=karachi'],
    ['Remote', open.filter(FILTERS.remote[1]).length, '/jobs?f=remote'],
    ['Saved', s.saved.length, '/saved'],
    ['Applications', s.applications.filter((a) => a.status !== 'Not Applied').length, '/tracker'],
  ];
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">Hello, {s.profile.name.split(' ')[0]}</h1>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {stats.map(([label, n, to]) => (
          <Link key={label} to={to} className="card hover:border-indigo-500">
            <p className="text-3xl font-bold tabular-nums">{n}</p><p className="text-sm text-slate-500">{label}</p>
          </Link>))}
      </div>
      <h2 className="text-lg font-semibold">Top matches</h2>
      {ranked.slice(0, 5).map(({ j }) => <JobCard key={j.id} job={j} />)}
      {!ranked.length && <div className="card text-sm">No vacancies yet. This app only shows jobs from real sources or ones you import. <Link className="text-indigo-600 underline" to="/find">Find jobs</Link></div>}
    </div>
  );
}

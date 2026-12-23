import { Link } from 'react-router-dom';
import { APP_STATUSES, type Application } from '../../supabase/functions/_shared/types';
import { useStore } from '../lib/store';

export default function Tracker() {
  const s = useStore();
  const rows = s.applications.map((a) => ({ a, job: s.jobs.find((j) => j.id === a.job_id) })).filter((r) => r.job);
  const tracked = new Set(rows.map((r) => r.a.job_id));
  const all = [...rows, ...s.jobs.filter((j) => s.saved.includes(j.id) && !tracked.has(j.id))
    .map((job) => ({ job, a: { job_id: job.id, status: 'Not Applied', applied_on: null, notes: '' } as Application }))];
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">Application tracker</h1>
      {!all.length && <div className="card text-sm">Save a job or set its status and it appears here.</div>}
      {APP_STATUSES.map((status) => {
        const group = all.filter((r) => r.a.status === status);
        return group.length > 0 && (
          <section key={status} className="space-y-2">
            <h2 className="font-semibold">{status} <span className="text-slate-500">({group.length})</span></h2>
            {group.map(({ a, job }) => (
              <div key={a.job_id} className="card space-y-2">
                <a className="font-medium text-indigo-600 dark:text-indigo-400" href={job!.apply_url} target="_blank" rel="noopener noreferrer">{job!.title} ↗</a>
                <p className="text-sm text-slate-500">{job!.company ?? 'Company not published'}</p>
                <div className="grid grid-cols-2 gap-2">
                  <label><span className="label">Status</span><select className="input" value={a.status} onChange={(e) => s.setApplication({ ...a, status: e.target.value as Application['status'] })}>{APP_STATUSES.map((x) => <option key={x}>{x}</option>)}</select></label>
                  <label><span className="label">Applied on</span><input type="date" className="input" value={a.applied_on ?? ''} onChange={(e) => s.setApplication({ ...a, applied_on: e.target.value || null })} /></label>
                  <label><span className="label">Follow-up date</span><input type="date" className="input" value={a.follow_up_on ?? ''} onChange={(e) => s.setApplication({ ...a, follow_up_on: e.target.value || null })} /></label>
                  <label><span className="label">Interview date</span><input type="date" className="input" value={a.interview_on ?? ''} onChange={(e) => s.setApplication({ ...a, interview_on: e.target.value || null })} /></label>
                </div>
                {a.follow_up_on && a.follow_up_on <= new Date().toLocaleDateString('en-CA') && !['Offer', 'Rejected'].includes(a.status) && <p className="text-sm font-medium text-amber-600">Follow-up is due</p>}
                <Link className="btn" to={`/apply/${a.job_id}`}>Prepare application</Link>
                <textarea className="input" aria-label="Notes" placeholder="Notes: contact, interview date, follow-up…" defaultValue={a.notes}
                  onBlur={(e) => e.target.value !== a.notes && s.setApplication({ ...a, notes: e.target.value })} />
              </div>))}
          </section>);
      })}
    </div>
  );
}

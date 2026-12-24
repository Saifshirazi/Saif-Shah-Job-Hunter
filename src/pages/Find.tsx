import { useState, type FormEvent } from 'react';
import { TARGET_TITLES } from '../../supabase/functions/_shared/defaults';
import { CITIES, isHttpUrl } from '../../supabase/functions/_shared/normalize';
import { karachi } from '../../supabase/functions/_shared/schedule';
import { KARACHI_QUICK_SEARCHES, searchLinks } from '../lib/links';
import { manualJob, parsePasted } from '../lib/jobs';
import { useStore } from '../lib/store';

const LABELS = { title: 'Job title *', company: 'Company', location: 'Location', salary_text: 'Salary', employment_type: 'Employment type', posted_at: 'Posted date', expires_at: 'Closing date', source: 'Source' } as const;

export default function Find() {
  const s = useStore();
  const [keywords, setKeywords] = useState(TARGET_TITLES.high[0]);
  const [city, setCity] = useState('Karachi');
  const [msg, setMsg] = useState('');
  const [report, setReport] = useState<{ source: string; found: number; error?: string; skipped?: string }[]>([]);
  const [busy, setBusy] = useState(false);
  const [url, setUrl] = useState('');
  const [companyName, setCompanyName] = useState('');
  const [careersUrl, setCareersUrl] = useState('');
  const [companyNotes, setCompanyNotes] = useState('');
  const [text, setText] = useState('');
  const [form, setForm] = useState<ReturnType<typeof parsePasted> | null>(null);

  async function sync(all: boolean) {
    setBusy(true); setMsg(''); setReport([]);
    try {
      const r = await s.invoke('sync-jobs', { location: city || 'Pakistan', ...(all ? {} : { queries: [keywords] }) });
      await s.reload();
      setReport(r?.report ?? []);
      setMsg(r ? `${r.added} new, ${r.updated} already known, ${r.expired} expired.` : 'This run was already in progress.');
    } catch (e) { setMsg((e as Error).message); }
    setBusy(false);
  }
  function preview(e: FormEvent) {
    e.preventDefault();
    if (!isHttpUrl(url)) return setMsg('Enter the full listing link, starting with https://');
    setMsg(''); setForm(parsePasted(text, url));
  }
  async function save(e: FormEvent) {
    e.preventDefault();
    const r = await s.addJobs([manualJob(form!, url, text)]);
    if (!r) return;
    setMsg(r.added ? 'Job added.' : 'Already in your list, so no duplicate was created.');
    setForm(null); setText(''); setUrl('');
  }
  async function addCompany(e: FormEvent) {
    e.preventDefault();
    if (!companyName.trim() || (careersUrl && !isHttpUrl(careersUrl))) return setMsg('Enter a company name and, optionally, a full careers page link.');
    if (await s.addWatch({ name: companyName.trim(), careers_url: careersUrl.trim(), notes: companyNotes.trim() || null, last_checked_on: null })) {
      setCompanyName(''); setCareersUrl(''); setCompanyNotes('');
    }
  }

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">Find jobs</h1>
      {msg && <p role="status" className="card text-sm">{msg}</p>}
      <section className="card space-y-3">
        <h2 className="font-semibold">Search</h2>
        <div className="grid gap-2 sm:grid-cols-2">
          <input className="input" list="titles" aria-label="Keywords" value={keywords} onChange={(e) => setKeywords(e.target.value)} />
          <datalist id="titles">{Object.values(TARGET_TITLES).flat().map((t) => <option key={t} value={t} />)}</datalist>
          <select className="input" aria-label="City" value={city} onChange={(e) => setCity(e.target.value)}>
            <option value="">All Pakistan</option>{CITIES.map((c) => <option key={c}>{c}</option>)}
          </select>
        </div>
        {s.cloud ? (
          <div className="flex flex-wrap gap-2">
            <button className="btn-primary" disabled={busy} onClick={() => sync(false)}>{busy ? 'Searching…' : 'Fetch this search'}</button>
            <button className="btn" disabled={busy} onClick={() => sync(true)}>Fetch all my target roles</button>
          </div>
        ) : <p className="text-sm text-amber-700 dark:text-amber-400">Automatic fetching needs Supabase and an API key (see README). Direct search and import work now.</p>}
        {report.length > 0 && <ul className="text-xs">{report.map((r, i) => <li key={i}>{r.source}: {r.error ?? r.skipped ?? `${r.found} found`}</li>)}</ul>}
        <p className="label">Search on the original site</p>
        <div className="flex flex-wrap gap-2">{searchLinks(keywords, city).map((l) => <a key={l.name} className="btn" href={l.url} target="_blank" rel="noopener noreferrer">{l.name} ↗</a>)}</div>
      </section>
      <section className="card space-y-3">
        <h2 className="font-semibold">Karachi quick searches</h2>
        <div className="space-y-2">
          {KARACHI_QUICK_SEARCHES.map((role) => (
            <div key={role} className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-2 dark:border-slate-800">
              <span className="text-sm">{role}</span>
              <div className="flex gap-2">
                {searchLinks(role, 'Karachi').filter((l) => l.name === 'LinkedIn Jobs' || l.name === 'Rozee.pk').map((l) => (
                  <a key={l.name} className="btn" href={l.url} target="_blank" rel="noopener noreferrer">{l.name} ↗</a>
                ))}
              </div>
            </div>
          ))}
        </div>
      </section>
      <section className="card space-y-3">
        <h2 className="font-semibold">Target companies</h2>
        <form onSubmit={addCompany} className="space-y-2">
          <input className="input" placeholder="Company name" aria-label="Company name" value={companyName} onChange={(e) => setCompanyName(e.target.value)} />
          <input className="input" placeholder="Official careers page (https://…)" aria-label="Careers page" value={careersUrl} onChange={(e) => setCareersUrl(e.target.value.trim())} />
          <textarea className="input" placeholder="Notes (optional)" aria-label="Company notes" value={companyNotes} onChange={(e) => setCompanyNotes(e.target.value)} />
          <button className="btn-primary" disabled={!companyName.trim()}>Add company</button>
        </form>
        {!s.watch.length && <p className="text-sm text-slate-500">No target companies yet.</p>}
        {s.watch.map((w) => (
          <div key={w.name} className="space-y-2 border-t border-slate-200 pt-3 dark:border-slate-800">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-sm">
                <span className="font-medium">{w.name}</span>
                {isHttpUrl(w.careers_url) && <> · <a className="underline" href={w.careers_url} target="_blank" rel="noopener noreferrer">Open careers page ↗</a></>}
                <p className="text-xs text-slate-500">Last checked: {w.last_checked_on ?? 'Not checked yet'}</p>
              </div>
              <div className="flex gap-2">
                <button className="btn" onClick={() => s.updateWatch(w, { last_checked_on: karachi().date })}>Checked today</button>
                <button className="text-sm text-red-600" onClick={() => s.removeWatch(w)}>Remove</button>
              </div>
            </div>
            <textarea className="input" aria-label={`${w.name} notes`} placeholder="Notes" defaultValue={w.notes ?? ''}
              onBlur={(e) => e.target.value !== (w.notes ?? '') && s.updateWatch(w, { notes: e.target.value || null })} />
          </div>
        ))}
      </section>
      <section className="card space-y-3">
        <h2 className="font-semibold">Import a listing</h2>
        <form onSubmit={preview} className="space-y-2">
          <input className="input" placeholder="Listing link (https://…)" aria-label="Listing link" value={url} onChange={(e) => setUrl(e.target.value)} />
          <textarea className="input h-40" placeholder="Paste the job title and full description" aria-label="Job text" value={text} onChange={(e) => setText(e.target.value)} />
          <button className="btn" disabled={!text.trim() || !url.trim()}>Read details</button>
        </form>
        {form && (
          <form onSubmit={save} className="space-y-2 border-t border-slate-200 pt-3 dark:border-slate-800">
            <p className="text-sm">Check these before saving. Leave unknown fields blank.</p>
            <div className="grid gap-2 sm:grid-cols-2">
              {(Object.keys(LABELS) as (keyof typeof LABELS)[]).map((k) => (
                <label key={k}><span className="label">{LABELS[k]}</span>
                  <input className="input" required={k === 'title'} type={k.endsWith('_at') ? 'date' : 'text'} value={form[k]} onChange={(e) => setForm({ ...form, [k]: e.target.value })} /></label>))}
            </div>
            <button className="btn-primary">Save job</button>
          </form>)}
      </section>
    </div>
  );
}

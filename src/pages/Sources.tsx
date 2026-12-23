import { useState, type FormEvent } from 'react';
import type { Board } from '../../supabase/functions/_shared/sources';
import { useStore } from '../lib/store';

export default function Sources() {
  const s = useStore();
  const [b, setB] = useState<Board>({ provider: 'greenhouse', slug: '', company: '' });
  const [msg, setMsg] = useState('');
  async function add(e: FormEvent) {
    e.preventDefault();
    if (!/^[A-Za-z0-9_-]{1,80}$/.test(b.slug) || !b.company.trim()) return setMsg('Enter the company name and the short code from its careers page address.');
    if (await s.addBoard(b)) { setB({ ...b, slug: '', company: '' }); setMsg('Added. It is checked on your next fetch.'); }
  }
  function download() {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([s.backup()], { type: 'application/json' }));
    a.download = 'job-hunter-backup.json'; a.click(); URL.revokeObjectURL(a.href);
  }
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">Sources</h1>
      <div className="card text-sm">
        <table className="w-full text-left"><tbody>
          {[['Careerjet, Jooble', 'Keyed API, fetched by the server'], ['Greenhouse, Lever, Ashby', 'Public employer job feeds'],
            ['LinkedIn, Indeed, Rozee.pk, Mustakbil, BrightSpyre', 'Direct search and manual import']].map(([a, c]) => (
            <tr key={a} className="border-b border-slate-200 last:border-0 dark:border-slate-800"><th className="py-2 pr-3 font-medium">{a}</th><td className="py-2 text-slate-500">{c}</td></tr>))}
        </tbody></table>
      </div>
      <form onSubmit={add} className="card space-y-2">
        <h2 className="font-semibold">Company career boards</h2>
        <p className="text-xs text-slate-500">Example: for jobs.lever.co/acme the provider is Lever and the code is acme.</p>
        <div className="grid gap-2 sm:grid-cols-3">
          <select className="input" aria-label="Provider" value={b.provider} onChange={(e) => setB({ ...b, provider: e.target.value as Board['provider'] })}><option value="greenhouse">Greenhouse</option><option value="lever">Lever</option><option value="ashby">Ashby</option></select>
          <input className="input" placeholder="Company name" value={b.company} onChange={(e) => setB({ ...b, company: e.target.value })} />
          <input className="input" placeholder="Board code" value={b.slug} onChange={(e) => setB({ ...b, slug: e.target.value.trim() })} />
        </div>
        <button className="btn">Add board</button>
        {msg && <p role="status" className="text-sm">{msg}</p>}
        <ul className="text-sm">{s.boards.map((x) => <li key={x.provider + x.slug} className="flex justify-between py-1"><span>{x.company} ({x.provider}: {x.slug})</span><button type="button" className="text-red-600" onClick={() => s.removeBoard(x)}>Remove</button></li>)}</ul>
      </form>
      <div className="card space-y-2">
        <h2 className="font-semibold">Backup</h2>
        <button className="btn" onClick={download}>Export my data</button>
        {!s.cloud && <label className="block text-sm"><span className="label">Restore a backup (replaces current data)</span>
          <input type="file" accept=".json" onChange={async (e) => { try { s.restore(await e.target.files![0].text()); setMsg('Restored.'); } catch (err) { setMsg((err as Error).message); } }} /></label>}
      </div>
    </div>
  );
}

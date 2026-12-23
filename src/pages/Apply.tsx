import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { buildDrafts } from '../../supabase/functions/_shared/drafts';
import { isHttpUrl } from '../../supabase/functions/_shared/normalize';
import { useStore } from '../lib/store';

async function downloadDocx(name: string, text: string) {
  const { Document, Packer, Paragraph, HeadingLevel } = await import('docx');
  const doc = new Document({ sections: [{ children: text.split('\n').map((line) =>
    new Paragraph({ text: line, heading: /^[A-Z][A-Z ]{3,}$/.test(line) ? HeadingLevel.HEADING_2 : undefined })) }] });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(await Packer.toBlob(doc));
  a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

function Draft({ title, initial, file, task, jobId, onText }: { title: string; initial: string; file: string; task: string; jobId: string; onText?: (t: string) => void }) {
  const s = useStore();
  const [text, set] = useState(initial);
  const setText = (t: string) => { set(t); onText?.(t); };
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  async function ai() {
    setBusy(true); setMsg('');
    try {
      const r = await s.invoke('assistant', { job_id: jobId, task });
      setText(r.text);
      setMsg(r.warnings.length ? `Check these, your profile does not support them: ${r.warnings.join(', ')}` : 'AI draft. Read every line before using it.');
    } catch (e) { setMsg((e as Error).message); }
    setBusy(false);
  }
  return (
    <section className="card space-y-2">
      <h2 className="font-semibold">{title}</h2>
      <textarea className="input h-64" aria-label={title} value={text} onChange={(e) => setText(e.target.value)} />
      {msg && <p role="status" className="text-sm font-medium text-amber-600">{msg}</p>}
      <div className="flex flex-wrap gap-2">
        <button className="btn" onClick={() => navigator.clipboard.writeText(text).then(() => setMsg('Copied.'), () => setMsg('Copy failed; select the text instead.'))}>Copy</button>
        <button className="btn" onClick={() => downloadDocx(file, text)}>Download Word</button>
        {s.cloud && <button className="btn" disabled={busy} onClick={ai}>{busy ? 'Writing…' : 'Rewrite with AI'}</button>}
        <button className="btn" onClick={() => setText(initial)}>Reset</button>
      </div>
    </section>
  );
}

export default function Apply() {
  const s = useStore();
  const { id } = useParams();
  const job = s.jobs.find((j) => j.id === id);
  const [to, setTo] = useState('');
  const [approved, setApproved] = useState(false);
  const [edited, setEdited] = useState<{ id: string; text: string } | null>(null);
  if (!job) return <p className="card text-sm">Job not found. <Link className="underline" to="/jobs">Back to jobs</Link></p>;
  const d = buildDrafts(job, s.profile);
  const email = edited?.id === job.id ? edited.text : `Subject: ${d.subject}\n\n${d.email}`;
  const found = email.match(/^\s*Subject:\s*(.+)$/im);
  const subject = found?.[1].trim() ?? d.subject;
  const body = email.replace(/^\s*Subject:.*$/im, '').trim();
  const validTo = /^[^\s@?&]+@[^\s@?&]+\.[^\s@?&]+$/.test(to);
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">Prepare application</h1>
      <p className="text-sm text-slate-500">{job.title} · {job.company ?? 'Company not published'}. Drafts use only your CV profile. Nothing is submitted for you.</p>
      <section className="card space-y-2 text-sm">
        <h2 className="font-semibold">Tailoring advice</h2>
        <p><b>Keywords in the listing:</b> {d.keywords.join(', ') || 'None detected'}</p>
        <p><b>Emphasise:</b> {d.emphasise.join(', ')}</p>
        <p><b>Missing (do not claim these):</b> {d.missing.join(', ') || 'None detected'}</p>
        <p><b>Summary:</b> {d.summary}</p>
        {d.tips.length > 0 && <div><b>Experience bullets:</b><ul className="list-disc pl-5">{d.tips.map((t) => <li key={t}>{t}</li>)}</ul></div>}
      </section>
      <Draft key={`cv${id}`} title="Tailored CV draft" initial={d.cv} file="CV tailored.docx" task="cv" jobId={job.id} />
      <Draft key={`cl${id}`} title="Cover letter" initial={d.letter} file="Cover letter.docx" task="letter" jobId={job.id} />
      <Draft key={`em${id}`} title="Application email" initial={`Subject: ${d.subject}\n\n${d.email}`} file="Application email.docx" task="email" jobId={job.id} onText={(text) => { setEdited({ id: job.id, text }); setApproved(false); }} />
      <Draft key={`qa${id}`} title="Common questions" initial={d.answers.map(([q, a]) => `${q}\n${a}`).join('\n\n')} file="Application answers.docx" task="answers" jobId={job.id} />
      <section className="card space-y-2">
        <h2 className="font-semibold">Apply</h2>
        {isHttpUrl(job.apply_url) && <a className="btn-primary" href={job.apply_url} target="_blank" rel="noopener noreferrer">Open application page ↗</a>}
        <input className="input" type="email" placeholder="Recruiter email (only if the listing gives one)" aria-label="Recruiter email" value={to} onChange={(e) => { setTo(e.target.value.trim()); setApproved(false); }} />
        <label className="flex gap-2 text-sm"><input type="checkbox" checked={approved} onChange={(e) => setApproved(e.target.checked)} />I reviewed the email and approve opening it in my email app</label>
        {approved && validTo
          ? <a className="btn" href={`mailto:${to}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`}>Open email draft</a>
          : <button className="btn" disabled>Open email draft</button>}
        <p className="text-xs text-slate-500">The draft uses the email text above. Attach your files and press Send yourself. Editing the text clears your approval.</p>
        <button className="btn" onClick={() => s.setApplication({ job_id: job.id, status: 'Applied', applied_on: null, notes: s.applications.find((a) => a.job_id === job.id)?.notes ?? '' })}>I have applied: update tracker</button>
      </section>
    </div>
  );
}

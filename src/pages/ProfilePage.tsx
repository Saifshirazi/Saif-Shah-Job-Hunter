import { useState } from 'react';
import type { Profile } from '../../supabase/functions/_shared/types';
import { extractText, parseCv } from '../lib/cv';
import { useStore } from '../lib/store';

const LISTS = [['skills', 'Skills, ERP expertise and technologies (one per line)'], ['education', 'Education'], ['experience', 'Experience'], ['certifications', 'Certifications'], ['training', 'Training in progress (not counted as a skill)']] as const;

export default function ProfilePage() {
  const s = useStore();
  const [draft, setDraft] = useState<Profile>(s.profile);
  const [msg, setMsg] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);

  async function upload(f?: File) {
    if (!f) return;
    setBusy(true); setMsg('');
    try {
      setDraft(parseCv(await extractText(f), draft, f.name));
      setFile(f);
      setMsg('CV read. Check every field below, then press Save.');
    } catch (e) { setMsg((e as Error).message); }
    setBusy(false);
  }
  async function save() {
    const clean = { ...draft };
    for (const [k] of LISTS) clean[k] = (draft[k] ?? []).map((x) => x.trim()).filter(Boolean);
    if (!(await s.saveProfile(clean))) return;
    try { if (file) await s.uploadCv(file); setMsg('Saved. Match scores are updated.'); }
    catch (e) { setMsg(`Profile saved, but the CV file upload failed: ${(e as Error).message}`); }
    setDraft(clean);
  }
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">My CV profile</h1>
      <div className="card space-y-2">
        <label className="label" htmlFor="cv">Upload CV (PDF or DOCX, up to 5 MB)</label>
        <input id="cv" type="file" accept=".pdf,.docx" disabled={busy} onChange={(e) => upload(e.target.files?.[0])} className="text-sm" />
        <p className="text-xs text-slate-500">{s.cloud ? 'The file is stored in your private Supabase folder.' : 'Local mode: the file is read in your browser and only the extracted profile is kept.'}{draft.cv_filename && ` Current: ${draft.cv_filename}`}</p>
        {msg && <p role="status" className="text-sm font-medium">{msg}</p>}
      </div>
      <div className="card space-y-3">
        <div className="grid gap-3 sm:grid-cols-3">
          <label><span className="label">Name</span><input className="input" value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} /></label>
          <label><span className="label">Location</span><input className="input" value={draft.location} onChange={(e) => setDraft({ ...draft, location: e.target.value })} /></label>
          <label><span className="label">Years of experience</span><input className="input" type="number" min="0" step="0.5" value={draft.experience_years} onChange={(e) => setDraft({ ...draft, experience_years: +e.target.value })} /></label>
        </div>
        {LISTS.map(([k, label]) => (
          <label key={k} className="block"><span className="label">{label}</span>
            <textarea className="input h-32" value={(draft[k] ?? []).join('\n')} onChange={(e) => setDraft({ ...draft, [k]: e.target.value.split('\n') })} /></label>))}
        <button className="btn-primary" onClick={save}>Save profile</button>
      </div>
    </div>
  );
}

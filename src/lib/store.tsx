import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { createClient, type Session } from '@supabase/supabase-js';
import type { Application, Job, JobInput, Notice, Profile, Settings, Watch } from '../../supabase/functions/_shared/types';
import { parseBoardUrl, type Board } from '../../supabase/functions/_shared/sources';
import { DEFAULT_PROFILE, DEFAULT_SETTINGS } from '../../supabase/functions/_shared/defaults';
import { mergeJobs } from './jobs';

const url = import.meta.env.VITE_SUPABASE_URL, key = import.meta.env.VITE_SUPABASE_ANON_KEY;
export const supabase = url && key ? createClient(url, key) : null;

interface Data { profile: Profile; jobs: Job[]; saved: string[]; applications: Application[]; boards: Board[];
  settings: Settings; watch: Watch[]; notices: Notice[]; runs: Run[]; logs: Log[]; usage: Usage[] }
export interface Run { id: string; started_at: string; finished_at: string | null; status: string; trigger: string; added: number; high: number; report: { source: string; found: number; error?: string; skipped?: string }[] }
export interface Log { id: number; level: string; source: string; message: string; created_at: string }
export interface Usage { source: string; day: string; calls: number }
const EMPTY: Data = { profile: DEFAULT_PROFILE, jobs: [], saved: [], applications: [], boards: [],
  settings: DEFAULT_SETTINGS, watch: [], notices: [], runs: [], logs: [], usage: [] };
const LOCAL_KEY = 'saif-job-hunter-v1';

function loadLocal(): Data {
  try {
    const d = { ...EMPTY, ...JSON.parse(localStorage.getItem(LOCAL_KEY) ?? '{}') };
    return { ...d, profile: { ...DEFAULT_PROFILE, ...d.profile } }; // older saves lack newer fields
  } catch { return EMPTY; }
}
const must = <T extends { error: { message: string } | null }>(r: T) => { if (r.error) throw new Error(r.error.message); return r; };

function useStoreValue() {
  const [session, setSession] = useState<Session | null>(null);
  const [data, setData] = useState<Data>(() => (supabase ? EMPTY : loadLocal()));
  const [ready, setReady] = useState(!supabase);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!supabase) return;
    supabase.auth.getSession().then(({ data }) => { setSession(data.session); if (!data.session) setReady(true); });
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => { setSession(s); if (!s) { setData(EMPTY); setReady(true); } });
    return () => sub.subscription.unsubscribe();
  }, []);

  const reload = useCallback(async () => {
    if (!supabase) return;
    try {
      const [p, j, s, a, b] = await Promise.all([
        supabase.from('profiles').select('data').maybeSingle(),
        supabase.from('jobs').select('*').order('first_seen_at', { ascending: false }).limit(1000),
        supabase.from('saved_jobs').select('job_id'),
        supabase.from('applications').select('job_id, status, applied_on, notes'),
        supabase.from('company_boards').select('provider, slug, company'),
      ]);
      [p, j, s, a, b].forEach(must);
      // Phase 2 tables. If their migration is missing, Phase 1 features keep working.
      const [st, w, n, r, l, u] = await Promise.all([
        supabase.from('automation_settings').select('*').maybeSingle(),
        supabase.from('company_watch').select('name, careers_url, last_checked_on, notes'),
        supabase.from('notifications').select('*').order('created_at', { ascending: false }).limit(100),
        supabase.from('sync_runs').select('*').order('started_at', { ascending: false }).limit(30),
        supabase.from('automation_logs').select('*').order('created_at', { ascending: false }).limit(30),
        supabase.from('api_usage').select('source, day, calls').order('day', { ascending: false }).limit(30),
      ]);
      if (st.error) setError('Automation tables are missing. Run migration 0002.');
      let watch = (w.data ?? []) as Watch[];
      if (w.error) {
        const legacy = await supabase.from('company_watch').select('name, careers_url');
        if (legacy.error) setError(legacy.error.message);
        else {
          watch = (legacy.data ?? []).map((row) => ({ ...row, last_checked_on: null, notes: null }));
          setError('Target-company details are missing. Run migration 0003_company_watch_details.sql.');
        }
      }
      setData({ settings: { ...DEFAULT_SETTINGS, ...(st.data ?? {}) }, watch, notices: (n.data ?? []) as Notice[],
        runs: (r.data ?? []) as Run[], logs: (l.data ?? []) as Log[], usage: (u.data ?? []) as Usage[],
        profile: { ...DEFAULT_PROFILE, ...((p.data?.data as Partial<Profile>) ?? {}) }, jobs: j.data as Job[],
        saved: s.data!.map((r) => r.job_id), applications: a.data as Application[], boards: b.data as Board[] });
    } catch (e) { setError((e as Error).message); }
    setReady(true);
  }, []);
  const uid = session?.user.id;
  useEffect(() => { if (uid) { setReady(false); reload(); } }, [uid, reload]);

  useEffect(() => {
    if (supabase) return;
    try { localStorage.setItem(LOCAL_KEY, JSON.stringify(data)); }
    catch { setError('This browser could not save your data. Export a backup from Sources.'); }
  }, [data]);

  /** Run a remote write, then apply the same change locally. */
  async function write(remote: () => PromiseLike<unknown>, local: (d: Data) => Data) {
    setError('');
    try {
      if (supabase) must((await remote()) as { error: { message: string } | null });
      setData(local);
      return true;
    } catch (e) { setError((e as Error).message); return false; }
  }

  return {
    ...data, session, ready, error, reload, clearError: () => setError(''),
    cloud: !!supabase,
    saveProfile: (profile: Profile) => write(
      () => supabase!.from('profiles').upsert({ user_id: uid, data: profile, updated_at: new Date().toISOString() }),
      (d) => ({ ...d, profile })),
    async uploadCv(file: File) {
      if (!supabase || !uid) return;
      const ext = file.name.toLowerCase().endsWith('.pdf') ? 'pdf' : 'docx';
      const path = `${uid}/cv.${ext}`;
      must(await supabase.storage.from('cvs').upload(path, file, { upsert: true }));
      must(await supabase.from('profiles').update({ cv_file_path: path }).eq('user_id', uid));
    },
    async addJobs(incoming: JobInput[]) {
      const merged = mergeJobs(data.jobs, incoming);
      const oldIds = new Set(data.jobs.map((j) => j.id));
      const fresh = merged.jobs.filter((j) => !oldIds.has(j.id));
      const ok = fresh.length === 0 || await write(() => supabase!.from('jobs').insert(fresh), (d) => ({ ...d, jobs: merged.jobs }));
      return ok ? { added: merged.added, duplicates: merged.updated } : null;
    },
    setJobStatus(id: string, status: Job['status']) {
      const patch = { status, last_verified_at: new Date().toISOString() };
      return write(() => supabase!.from('jobs').update(patch).eq('id', id),
        (d) => ({ ...d, jobs: d.jobs.map((j) => (j.id === id ? { ...j, ...patch } : j)) }));
    },
    deleteJob: (id: string) => write(() => supabase!.from('jobs').delete().eq('id', id), (d) => ({
      ...d, jobs: d.jobs.filter((j) => j.id !== id), saved: d.saved.filter((s) => s !== id),
      applications: d.applications.filter((a) => a.job_id !== id) })),
    toggleSaved(id: string) {
      const has = data.saved.includes(id);
      return write(() => has ? supabase!.from('saved_jobs').delete().eq('job_id', id) : supabase!.from('saved_jobs').upsert({ user_id: uid, job_id: id }),
        (d) => ({ ...d, saved: has ? d.saved.filter((s) => s !== id) : [...new Set([...d.saved, id])] }));
    },
    setApplication(app: Application) {
      app = { ...data.applications.find((a) => a.job_id === app.job_id), ...app };
      const next = { ...app, applied_on: app.applied_on || (app.status === 'Applied' ? new Date().toLocaleDateString('en-CA') : null) };
      return write(() => supabase!.from('applications').upsert({ user_id: uid, ...next, updated_at: new Date().toISOString() }),
        (d) => ({ ...d, applications: [...d.applications.filter((a) => a.job_id !== app.job_id), next] }));
    },
    addBoard: (b: Board) => write(() => supabase!.from('company_boards').upsert({ user_id: uid, ...b }),
      (d) => ({ ...d, boards: [...d.boards.filter((x) => !(x.slug === b.slug && x.provider === b.provider)), b] })),
    removeBoard: (b: Board) => write(() => supabase!.from('company_boards').delete().eq('provider', b.provider).eq('slug', b.slug),
      (d) => ({ ...d, boards: d.boards.filter((x) => !(x.slug === b.slug && x.provider === b.provider)) })),
    saveSettings: (settings: Settings) => write(() => {
      const { last_tick_at: _t, ...row } = settings as Settings & { user_id?: string };
      return supabase!.from('automation_settings').upsert({ ...row, user_id: uid });
    }, (d) => ({ ...d, settings })),
    async addWatch(w: Watch) {
      const found = parseBoardUrl(w.careers_url);
      return write(async () => {
        const res = await supabase!.from('company_watch').upsert({ user_id: uid, ...w });
        if (res.error || !found) return res;
        return supabase!.from('company_boards').upsert({ user_id: uid, ...found, company: w.name });
      }, (d) => ({ ...d, watch: [...d.watch.filter((x) => x.name !== w.name), w],
        boards: found ? [...d.boards.filter((b) => !(b.slug === found.slug && b.provider === found.provider)), { ...found, company: w.name }] : d.boards }));
    },
    updateWatch(w: Watch, patch: Partial<Pick<Watch, 'last_checked_on' | 'notes'>>) {
      return write(() => supabase!.from('company_watch').update(patch).eq('name', w.name),
        (d) => ({ ...d, watch: d.watch.map((x) => x.name === w.name ? { ...x, ...patch } : x) }));
    },
    removeWatch(w: Watch) {
      const found = parseBoardUrl(w.careers_url);
      return write(async () => {
        const res = await supabase!.from('company_watch').delete().eq('name', w.name);
        if (res.error || !found) return res;
        return supabase!.from('company_boards').delete().eq('provider', found.provider).eq('slug', found.slug);
      }, (d) => ({ ...d, watch: d.watch.filter((x) => x.name !== w.name),
        boards: found ? d.boards.filter((b) => !(b.slug === found.slug && b.provider === found.provider)) : d.boards }));
    },
    markRead: () => {
      const read_at = new Date().toISOString();
      return write(() => supabase!.from('notifications').update({ read_at }).is('read_at', null).eq('channel', 'inapp'),
        (d) => ({ ...d, notices: d.notices.map((n) => (n.channel === 'inapp' ? { ...n, read_at: n.read_at ?? read_at } : n)) }));
    },
    async invoke(fn: 'sync-jobs' | 'ai-review' | 'assistant', body: object) {
      const { data: out, error } = await supabase!.functions.invoke(fn, { body });
      if (error) {
        const detail = await (error as { context?: Response }).context?.json?.().catch(() => null);
        throw new Error(detail?.error ?? 'Server function unavailable. Check that it is deployed.');
      }
      return out;
    },
    restore(text: string) {
      const d = JSON.parse(text);
      if (!Array.isArray(d.jobs) || !d.profile) throw new Error('Not a backup file from this app.');
      setData({ ...EMPTY, ...d });
    },
    backup: () => JSON.stringify(data, null, 2),
  };
}

const Ctx = createContext<ReturnType<typeof useStoreValue> | null>(null);
export const StoreProvider = ({ children }: { children: ReactNode }) => <Ctx.Provider value={useStoreValue()}>{children}</Ctx.Provider>;
export const useStore = () => useContext(Ctx)!;

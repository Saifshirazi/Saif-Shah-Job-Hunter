import type { Job, JobInput } from '../../supabase/functions/_shared/types';
import { CITIES, canonicalUrl, cityOf, dedupeKey, makeJob, toIsoDate } from '../../supabase/functions/_shared/normalize';
import { detectSkills } from '../../supabase/functions/_shared/skills';

/** Merge incoming listings into existing ones, without duplicates. */
export function mergeJobs(existing: Job[], incoming: JobInput[], now = new Date().toISOString()) {
  const jobs = [...existing];
  let added = 0, updated = 0;
  for (const j of incoming) {
    const key = dedupeKey(j), url = canonicalUrl(j.apply_url);
    const i = jobs.findIndex((x) => x.dedupe_key === key || x.canonical_url === url);
    if (i >= 0) {
      const old = jobs[i];
      jobs[i] = { ...old, last_seen_at: now,
        description: j.description.length > old.description.length ? j.description : old.description,
        salary_text: old.salary_text ?? j.salary_text, posted_at: old.posted_at ?? j.posted_at,
        expires_at: j.expires_at ?? old.expires_at };
      updated++;
    } else {
      jobs.push({ ...j, id: crypto.randomUUID(), dedupe_key: key, canonical_url: url,
        first_seen_at: now, last_seen_at: now, last_verified_at: null, status: 'unverified' });
      added++;
    }
  }
  return { jobs, added, updated };
}

export type Freshness = 'active' | 'expired' | 'stale' | 'unverified';
export function freshness(job: Job, now = new Date()): Freshness {
  if (job.status === 'expired' || (job.expires_at && job.expires_at < now.toISOString().slice(0, 10))) return 'expired';
  const last = new Date(job.last_verified_at ?? job.last_seen_at);
  if ((now.getTime() - last.getTime()) / 864e5 > 30) return 'stale';
  return job.last_verified_at ? 'active' : 'unverified';
}

export const isNew = (job: Job, now = new Date()) => now.getTime() - new Date(job.first_seen_at).getTime() < 3 * 864e5;

export const FILTERS = {
  karachi: ['Karachi only', (j: Job) => cityOf(j.location) === 'Karachi'],
  pakistan: ['All Pakistan', (j: Job) => cityOf(j.location) !== null || /pakistan/i.test(j.location ?? '')],
  remote: ['Remote', (j: Job) => j.work_mode === 'remote'],
  hybrid: ['Hybrid', (j: Job) => j.work_mode === 'hybrid'],
  entry: ['Entry level', (j: Job) => j.exp_min === 0 || /\b(trainee|junior|jr\.?|entry|associate|intern|fresh)\b/i.test(j.title)],
  y02: ['0-2 years', (j: Job) => j.exp_min !== null && j.exp_min <= 2],
  b1: ['SAP Business One', (j: Job) => detectSkills(`${j.title} ${j.description}`).includes('SAP Business One')],
  ebs: ['Oracle EBS', (j: Job) => detectSkills(`${j.title} ${j.description}`).includes('Oracle EBS')],
  functional: ['ERP Functional', (j: Job) => /functional/i.test(j.title) || /(erp|sap|oracle)[^.\n]{0,30}functional/i.test(j.description)],
  support: ['ERP Support', (j: Job) => /support/i.test(j.title) && /erp|sap|oracle|application/i.test(`${j.title} ${j.description}`)],
} satisfies Record<string, [string, (j: Job) => boolean]>;
export type FilterKey = keyof typeof FILTERS;

const LOCATION_FILTERS: FilterKey[] = ['karachi', 'pakistan', 'remote', 'hybrid'];
const LEVEL_FILTERS: FilterKey[] = ['entry', 'y02'];
/** OR within a group (location, level, speciality), AND across groups. */
export function applyFilters(jobs: Job[], active: FilterKey[], query = '') {
  const groups = [
    active.filter((k) => LOCATION_FILTERS.includes(k)),
    active.filter((k) => LEVEL_FILTERS.includes(k)),
    active.filter((k) => !LOCATION_FILTERS.includes(k) && !LEVEL_FILTERS.includes(k)),
  ].filter((g) => g.length);
  const q = query.trim().toLowerCase();
  return jobs.filter((j) => groups.every((g) => g.some((k) => FILTERS[k][1](j)))
    && (!q || `${j.title} ${j.company ?? ''} ${j.location ?? ''} ${j.description}`.toLowerCase().includes(q)));
}

/** Prefill the import form from pasted listing text. The user reviews before saving. */
export function parsePasted(text: string, url: string) {
  const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);
  const field = (label: string) => text.match(new RegExp(`^\\s*(?:${label})\\s*[:\\-]\\s*(.+)$`, 'im'))?.[1].trim() ?? '';
  const host = (() => { try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return ''; } })();
  return {
    title: field('job title|position|title') || (lines[0] ?? '').slice(0, 120),
    company: field('company|employer|organi[sz]ation'),
    location: field('location|city|job location') || CITIES.find((c) => new RegExp(`\\b${c}\\b`, 'i').test(text)) || '',
    salary_text: field('salary|salary range|compensation'),
    employment_type: field('job type|employment type') || (text.match(/\b(full[\s-]time|part[\s-]time|contract|internship)\b/i)?.[0] ?? ''),
    posted_at: toIsoDate(field('posted on|posting date|date posted')) ?? '',
    expires_at: toIsoDate(field('apply before|deadline|last date( to apply)?|closing date')) ?? '',
    source: host.includes('linkedin') ? 'LinkedIn' : host.includes('indeed') ? 'Indeed' : host.includes('rozee') ? 'Rozee.pk'
      : host.includes('mustakbil') ? 'Mustakbil' : host.includes('brightspyre') ? 'BrightSpyre' : host || 'Manual',
  };
}

export const manualJob = (f: ReturnType<typeof parsePasted>, url: string, description: string): JobInput =>
  makeJob({ title: f.title, company: f.company || null, location: f.location || null, salary_text: f.salary_text || null,
    employment_type: f.employment_type || null, posted_at: f.posted_at || null, expires_at: f.expires_at || null,
    source: f.source || 'Manual', apply_url: url.trim(), description });

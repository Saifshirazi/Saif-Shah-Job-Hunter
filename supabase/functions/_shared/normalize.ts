import type { JobInput, WorkMode } from './types.ts';

export const CITIES = ['Karachi', 'Hyderabad', 'Lahore', 'Islamabad', 'Rawalpindi', 'Faisalabad', 'Multan',
  'Peshawar', 'Sialkot', 'Gujranwala', 'Quetta', 'Sukkur'];

export function cityOf(location: string | null): string | null {
  if (!location) return null;
  return CITIES.find((c) => new RegExp(`\\b${c}\\b`, 'i').test(location)) ?? null;
}

export function detectWorkMode(text: string): WorkMode {
  if (/\bhybrid\b/i.test(text)) return 'hybrid';
  if (/\b(fully\s+remote|remote\s+(job|role|position|work)|work\s+from\s+home|wfh)\b|\(remote\)|^remote\b/im.test(text)) return 'remote';
  if (/\bon[\s-]?site\b/i.test(text)) return 'onsite';
  return 'unknown';
}

export function parseExperience(text: string): { min: number | null; max: number | null; text: string | null } {
  const range = text.match(/(\d{1,2})\s*(?:-|–|to)\s*(\d{1,2})\s*\+?\s*(?:years?|yrs?)/i);
  if (range) return { min: +range[1], max: +range[2], text: range[0] };
  const one = text.match(/(?:minimum|min\.?|at\s+least)?\s*(\d{1,2})\s*\+?\s*(?:years?|yrs?)(?:['’]s?)?(?:\s+of)?[^.\n]{0,40}?experience/i)
    ?? text.match(/experience\s*(?:required)?\s*[:\-]?\s*(\d{1,2})\s*\+?\s*(?:years?|yrs?)/i);
  if (one) return { min: +one[1], max: null, text: one[0].trim() };
  const fresh = text.match(/fresh\s*graduates?|no\s+experience\s+required|\btrainee\b|\bentry[\s-]level\b/i);
  if (fresh) return { min: 0, max: null, text: fresh[0] };
  return { min: null, max: null, text: null };
}

export function canonicalUrl(url: string): string {
  try {
    const u = new URL(url.trim());
    for (const k of [...u.searchParams.keys()])
      if (/^(utm_|fbclid|gclid|ref$|refid|trk|trackingid|src$|source$)/i.test(k)) u.searchParams.delete(k);
    u.hash = '';
    u.hostname = u.hostname.toLowerCase().replace(/^www\./, '');
    return u.toString().replace(/\/$/, '');
  } catch { return url.trim(); }
}

export const isHttpUrl = (s: string) => /^https?:\/\/[^\s]+\.[^\s]+/i.test(s.trim());

const clean = (s: string | null) => (s ?? '').toLowerCase()
  .replace(/\b(pvt|private|ltd|limited|inc|llc|smc|co)\b\.?/g, '')
  .replace(/[^a-z0-9]+/g, ' ').trim();

/** Same company + title + city = same vacancy. Unknown company falls back to the URL. */
export function dedupeKey(j: Pick<JobInput, 'title' | 'company' | 'location' | 'apply_url'>): string {
  const company = clean(j.company);
  if (!company) return 'url:' + canonicalUrl(j.apply_url);
  return `${company}|${clean(j.title)}|${(cityOf(j.location) ?? clean(j.location)).toLowerCase()}`;
}

export function stripHtml(html: string): string {
  const decode = (s: string) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'").replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&');
  return decode(decode(html).replace(/<\/(p|li|div|h\d)>|<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, ' '))
    .replace(/[ \t]+/g, ' ').replace(/\n\s*\n+/g, '\n').trim();
}

export const toIsoDate = (v: unknown): string | null => {
  if (v === null || v === undefined || v === '') return null;
  const d = new Date(v as string | number);
  return Number.isNaN(d.getTime()) ? null : d.toISOString().slice(0, 10);
};

/** Build a JobInput from partial data, deriving only what the text actually states. */
export function makeJob(p: Partial<JobInput> & { title: string; apply_url: string; source: string }): JobInput {
  const description = p.description ?? '';
  const text = `${p.title}\n${p.location ?? ''}\n${description}`;
  const exp = parseExperience(`${p.title}\n${description}`);
  return {
    company: null, location: null, employment_type: null, salary_text: null, posted_at: null, expires_at: null,
    ...p,
    title: p.title.trim(),
    description,
    work_mode: p.work_mode && p.work_mode !== 'unknown' ? p.work_mode : detectWorkMode(text),
    experience_text: p.experience_text ?? exp.text,
    exp_min: p.exp_min ?? exp.min,
    exp_max: p.exp_max ?? exp.max,
  } as JobInput;
}

/** Keep Pakistan locations, plus remote roles that do not restrict to another region. */
export function isPakistanEligible(location: string | null, description = ''): boolean {
  const loc = location ?? '';
  if (cityOf(loc) || /pakistan/i.test(loc)) return true;
  if (!/remote|anywhere|worldwide/i.test(loc)) return false;
  const rest = loc.replace(/remote|anywhere|worldwide|global|fully|[^a-z]/gi, '');
  return rest === '' || /pakistan/i.test(description);
}

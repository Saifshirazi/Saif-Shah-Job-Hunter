// One adapter per permitted source. To add a source, add a function returning JobInput[].
import type { JobInput } from './types.ts';
import { isHttpUrl, isPakistanEligible, makeJob, stripHtml, toIsoDate } from './normalize.ts';

type Fetch = typeof fetch;
const SLUG = /^[A-Za-z0-9_-]{1,80}$/;

async function json(f: Fetch, url: string, init?: RequestInit): Promise<any> {
  const res = await f(url, { ...init, signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`); // never echo the URL: it can contain a key
  return res.json();
}

export async function careerjet(f: Fetch, key: string, keywords: string, location: string, user: { ip: string; agent: string; site: string }) {
  const p = new URLSearchParams({ locale_code: 'en_PK', keywords, location, sort: 'date', page_size: '50',
    fragment_size: '600', user_ip: user.ip, user_agent: user.agent });
  const data = await json(f, `https://search.api.careerjet.net/v4/query?${p}`,
    { headers: { Authorization: 'Basic ' + btoa(key + ':'), Referer: user.site } });
  if (data.type !== 'JOBS') throw new Error(data.message ?? 'Unexpected response');
  return (data.jobs ?? []).filter((j: any) => j.title && isHttpUrl(j.url ?? '')).map((j: any) => makeJob({
    title: stripHtml(j.title), company: j.company || null, location: j.locations || null,
    salary_text: j.salary || null, posted_at: toIsoDate(j.date), source: 'Careerjet', apply_url: j.url,
    description: stripHtml(j.description ?? ''),
  })) as JobInput[];
}

export async function jooble(f: Fetch, key: string, keywords: string, location: string, host = 'pk.jooble.org') {
  const data = await json(f, `https://${host}/api/${encodeURIComponent(key)}`,
    { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ keywords, location }) });
  return (data.jobs ?? []).filter((j: any) => j.title && isHttpUrl(j.link ?? '')).map((j: any) => makeJob({
    title: stripHtml(j.title), company: j.company || null, location: j.location || null, salary_text: j.salary || null,
    employment_type: j.type || null,
    posted_at: null, // Jooble's "updated" is not a posting date
    source: 'Jooble', source_id: j.id ? String(j.id) : null, apply_url: j.link, description: stripHtml(j.snippet ?? ''),
  })) as JobInput[];
}

/** Recognise a supported employer board from its careers page address. */
export function parseBoardUrl(url: string): { provider: Board['provider']; slug: string } | null {
  const m = url.match(/^https?:\/\/(?:(?:boards|job-boards)\.greenhouse\.io|(jobs\.lever\.co)|(jobs\.ashbyhq\.com))\/([A-Za-z0-9_-]+)/i);
  return m ? { provider: m[1] ? 'lever' : m[2] ? 'ashby' : 'greenhouse', slug: m[3] } : null;
}

export interface Board { provider: 'greenhouse' | 'lever' | 'ashby'; slug: string; company: string }

/** Official public job-board feeds. Returns every listing plus the Pakistan-eligible subset. */
export async function board(f: Fetch, b: Board): Promise<{ allUrls: string[]; jobs: JobInput[] }> {
  if (!SLUG.test(b.slug)) throw new Error('Invalid board slug');
  let all: JobInput[];
  if (b.provider === 'greenhouse') {
    const d = await json(f, `https://boards-api.greenhouse.io/v1/boards/${b.slug}/jobs?content=true`);
    all = d.jobs.map((j: any) => makeJob({ title: j.title, company: b.company, location: j.location?.name ?? null,
      posted_at: toIsoDate(j.first_published), source_id: j.id ? String(j.id) : null, source: `${b.company} careers`, apply_url: j.absolute_url,
      description: stripHtml(j.content ?? '') }));
  } else if (b.provider === 'lever') {
    const d = await json(f, `https://api.lever.co/v0/postings/${b.slug}?mode=json`);
    all = d.map((j: any) => makeJob({ title: j.text, company: b.company, location: j.categories?.location ?? null,
      employment_type: j.categories?.commitment ?? null, work_mode: j.workplaceType === 'on-site' || j.workplaceType === 'onsite' ? 'onsite'
        : j.workplaceType === 'remote' || j.workplaceType === 'hybrid' ? j.workplaceType : 'unknown',
      posted_at: toIsoDate(j.createdAt), source_id: j.id ?? null, source: `${b.company} careers`, apply_url: j.hostedUrl,
      description: [j.descriptionPlain, ...(j.lists ?? []).map((l: any) => `${l.text}\n${stripHtml(l.content)}`)].join('\n') }));
  } else if (b.provider === 'ashby') {
    const d = await json(f, `https://api.ashbyhq.com/posting-api/job-board/${b.slug}`);
    all = d.jobs.map((j: any) => makeJob({ title: j.title, company: b.company, location: j.location ?? null,
      employment_type: j.employmentType ?? null, work_mode: j.isRemote ? 'remote' : 'unknown',
      posted_at: toIsoDate(j.publishedAt), source_id: j.id ?? null, source: `${b.company} careers`, apply_url: j.jobUrl,
      description: j.descriptionPlain ?? stripHtml(j.descriptionHtml ?? '') }));
  } else throw new Error('Unknown provider');
  all = all.filter((j) => isHttpUrl(j.apply_url ?? ''));
  return {
    allUrls: all.map((j) => j.apply_url),
    jobs: all.filter((j) => isPakistanEligible(j.work_mode === 'remote' && !/remote/i.test(j.location ?? '')
      ? `Remote ${j.location ?? ''}` : j.location, j.description)),
  };
}

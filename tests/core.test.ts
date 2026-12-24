// Fixtures below are test data only; the app ships with no vacancies.
import { describe, expect, it } from 'vitest';
import { DEFAULT_PROFILE } from '../supabase/functions/_shared/defaults';
import { matchJob } from '../supabase/functions/_shared/matching';
import { canonicalUrl, isPakistanEligible, makeJob, parseExperience } from '../supabase/functions/_shared/normalize';
import { board, careerjet, jooble } from '../supabase/functions/_shared/sources';
import { applyFilters, freshness, mergeJobs, parsePasted } from '../src/lib/jobs';
import { parseCv, estimateYears } from '../src/lib/cv';
import { KARACHI_QUICK_SEARCHES, searchLinks } from '../src/lib/links';

const job = (title: string, description: string, location = 'Karachi', url = 'https://example.com/1') =>
  makeJob({ title, description, location, company: 'Test Co', source: 'test', apply_url: url });
const good = job('SAP Business One Functional Consultant', 'SAP B1 implementation, configuration, DTW data migration, Crystal Reports, SQL and end user training. 1-2 years experience. Bachelor in Engineering or IT.');

describe('matching', () => {
  it('scores a core role high and parts add up', () => {
    const m = matchJob(good, DEFAULT_PROFILE);
    expect(m.score).toBeGreaterThanOrEqual(90);
    expect(m.parts.reduce((n, p) => n + p.max, 0)).toBe(100);
  });
  it('scores senior and unrelated roles low', () => {
    expect(matchJob(job('Senior SAP ABAP Architect', 'SAP ABAP, S/4HANA. 8+ years experience.'), DEFAULT_PROFILE).score).toBeLessThan(45);
    expect(matchJob(job('Sales Executive', 'Field sales'), DEFAULT_PROFILE).score).toBeLessThan(45);
  });
  it('reports gaps', () => {
    const m = matchJob(job('Oracle EBS Consultant', 'Oracle EBS R12 and PL/SQL, 3 years experience'), DEFAULT_PROFILE);
    expect(m.missing).toContain('Oracle EBS');
    expect(m.requirements[0]).toMatch(/3\+ years/);
  });
});
describe('normalising', () => {
  it('parses experience only when stated', () => {
    expect(parseExperience('2-4 years')).toMatchObject({ min: 2, max: 4 });
    expect(parseExperience('minimum 3 years of relevant experience').min).toBe(3);
    expect(parseExperience('Great team').min).toBeNull();
  });
  it('strips tracking and filters region', () => {
    expect(canonicalUrl('https://www.x.com/j?id=5&utm_source=a#t')).toBe('https://x.com/j?id=5');
    expect(isPakistanEligible('Remote - US')).toBe(false);
    expect(isPakistanEligible('Remote')).toBe(true);
    expect(isPakistanEligible('Karachi')).toBe(true);
  });
  it('dedupes across sources', () => {
    const a = mergeJobs([], [good]);
    const b = mergeJobs(a.jobs, [{ ...good, source: 'other', apply_url: 'https://other.com/9', company: 'Test Co (Pvt) Ltd.' }]);
    expect([b.added, b.updated, b.jobs.length]).toEqual([0, 1, 1]);
  });
  it('flags expiry and staleness', () => {
    const [j] = mergeJobs([], [good]).jobs;
    expect(freshness({ ...j, expires_at: '2000-01-01' })).toBe('expired');
    expect(freshness(j, new Date(Date.now() + 40 * 864e5))).toBe('stale');
  });
  it('filters by group', () => {
    const { jobs } = mergeJobs([], [good, job('ERP Support Executive', 'ERP support', 'Lahore', 'https://example.com/2')]);
    expect(applyFilters(jobs, ['karachi', 'b1'])).toHaveLength(1);
    expect(applyFilters(jobs, ['pakistan'])).toHaveLength(2);
    expect(applyFilters(jobs, [], 'lahore')).toHaveLength(1);
  });
  it('parses pasted text without inventing fields', () => {
    const f = parsePasted('ERP Consultant\nCompany: Acme\nLocation: Karachi', 'https://www.rozee.pk/x');
    expect(f).toMatchObject({ title: 'ERP Consultant', company: 'Acme', source: 'Rozee.pk', salary_text: '', posted_at: '' });
  });
});
describe('Karachi quick searches', () => {
  it('provides LinkedIn and Rozee searches for every configured target role', () => {
    expect(KARACHI_QUICK_SEARCHES).toEqual(['SAP Business One', 'SAP B1 Support', 'ERP Consultant', 'Oracle EBS', 'Business Analyst']);
    for (const role of KARACHI_QUICK_SEARCHES) {
      const links = searchLinks(role, 'Karachi');
      expect(links.find((link) => link.name === 'LinkedIn Jobs')?.url).toContain(encodeURIComponent('Karachi, Pakistan'));
      expect(links.find((link) => link.name === 'LinkedIn Jobs')?.url).toContain(encodeURIComponent(role));
      expect(links.find((link) => link.name === 'Rozee.pk')?.url).toContain(encodeURIComponent(`site:rozee.pk ${role} Karachi jobs`));
    }
  });
});
describe('cv', () => {
  it('extracts sections and keeps Oracle training out of skills', () => {
    const p = parseCv('EXPERIENCE\nSAP B1 Consultant Jan 2025 - Dec 2025\nSQL, Crystal Reports\nEDUCATION\nBE Electronics, MUET\nCERTIFICATIONS\nSAP Business One\nSKILLS\nOracle EBS training in progress', DEFAULT_PROFILE, 'cv.pdf');
    expect(p.education[0]).toContain('MUET');
    expect(p.skills).toContain('Crystal Reports');
    expect(p.skills).not.toContain('Oracle EBS');
    expect(p.certifications).toEqual(['SAP Business One']);
  });
  it('merges overlapping date ranges', () => {
    expect(estimateYears('', ['Jan 2024 - Jan 2025', 'Jun 2024 - Jan 2025'])).toBe(1);
  });
});
describe('source adapters', () => {
  const fake = (body: unknown) => (async () => new Response(JSON.stringify(body))) as unknown as typeof fetch;
  it('maps API responses and drops entries without a real link', async () => {
    const c = await careerjet(fake({ type: 'JOBS', jobs: [{ title: 'A', url: 'https://a.com/1', locations: 'Karachi' }, { title: 'B' }] }), 'k', 'q', 'Karachi', { ip: '1.1.1.1', agent: 'x', site: 'https://s.com' });
    expect(c).toHaveLength(1);
    expect(c[0].salary_text).toBeNull();
    expect((await jooble(fake({ jobs: [{ title: 'A', link: 'https://a.com/2', updated: '2026-01-01' }] }), 'k', 'q', 'l'))[0].posted_at).toBeNull();
    const g = await board(fake({ jobs: [{ title: 'ERP', absolute_url: 'https://g.com/1', location: { name: 'Karachi' } }, { title: 'X', absolute_url: 'https://g.com/2', location: { name: 'Berlin' } }] }), { provider: 'greenhouse', slug: 's', company: 'C' });
    expect([g.allUrls.length, g.jobs.length]).toEqual([2, 1]);
    await expect(board(fake({}), { provider: 'lever', slug: '../x', company: 'C' })).rejects.toThrow();
  });
});

// Phase 2
import { buildDrafts, unsupportedClaims } from '../supabase/functions/_shared/drafts';
import { dueSlot, nextRun } from '../supabase/functions/_shared/schedule';
import { withRetry } from '../supabase/functions/_shared/http';
import { category } from '../supabase/functions/_shared/matching';
import { parseBoardUrl } from '../supabase/functions/_shared/sources';

describe('phase 2', () => {
  it('schedules in Pakistan time', () => {
    const at = (t: string) => new Date(`2030-01-10T${t}:00Z`);
    expect(dueSlot(['09:00', '14:00'], at('04:10'))).toBe('2030-01-10 09:00'); // 09:10 PKT
    expect(dueSlot(['09:00'], at('03:59'))).toBeNull();
    expect(dueSlot(['09:00'], at('07:00'))).toBeNull(); // too late to catch up
    expect(nextRun({ enabled: true, search_times: ['09:00', '14:00'] }, at('12:00'))).toBe('Tomorrow 09:00');
    expect(nextRun({ enabled: false, search_times: ['09:00'] })).toBeNull();
  });
  it('labels categories', () => {
    expect([85, 70, 55, 54].map(category)).toEqual(['Excellent Match', 'Strong Match', 'Possible Match', 'Low Match']);
  });
  it('retries rate limits and server errors', async () => {
    let n = 0;
    const f = withRetry((async () => new Response('', { status: ++n < 3 ? 429 : 200 })) as unknown as typeof fetch, 3, 1);
    expect((await f('https://x.test')).status).toBe(200);
    expect(n).toBe(3);
  });
  it('drafts from facts only and flags invented claims', () => {
    const oracle = job('Oracle EBS Consultant', 'Oracle EBS, PL/SQL, 5 years experience');
    const d = buildDrafts(oracle, DEFAULT_PROFILE);
    expect(d.cv).not.toMatch(/PL\/SQL|5 years/);
    expect(d.letter).toContain('completing Oracle EBS SCM and Financials training');
    expect(unsupportedClaims(d.cv, DEFAULT_PROFILE, oracle)).toEqual([]);
    expect(unsupportedClaims('I have 6 years of Odoo experience', DEFAULT_PROFILE, oracle)).toEqual(['Skill: Odoo', 'Number: 6']);
  });
  it('reads supported careers links only', () => {
    expect(parseBoardUrl('https://jobs.lever.co/acme')).toEqual({ provider: 'lever', slug: 'acme' });
    expect(parseBoardUrl('https://boards.greenhouse.io/acme/jobs/1')?.provider).toBe('greenhouse');
    expect(parseBoardUrl('https://acme.com/careers')).toBeNull();
  });
});

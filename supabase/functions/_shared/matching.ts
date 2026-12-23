// Transparent, rules-based compatibility score. NOT an employer ATS score.
import type { JobInput, Profile } from './types.ts';
import { stripHtml } from './normalize.ts';
import { TARGET_TITLES } from './defaults.ts';
import { SKILLS, detectSkills } from './skills.ts';
import { cityOf } from './normalize.ts';

export interface Match {
  score: number;
  parts: { label: string; got: number; max: number; note: string }[];
  matched: string[];
  missing: string[];
  requirements: string[];
  limitedInfo: boolean;
}

const norm = (s: string) => s.toLowerCase().replace(/sap\s*b[\s-]?1\b/g, 'sap business one').replace(/[^a-z0-9]+/g, ' ');
const words = (s: string) => new Set(norm(s).split(' ').filter((w) => w && !['junior', 'jr', 'the', 'and', 'of'].includes(w)));

function titleScore(title: string): { got: number; note: string } {
  const t = words(title);
  let best = 0, bestName = '';
  for (const [tier, mult] of [['high', 1], ['medium', 0.85], ['additional', 0.75]] as const) {
    for (const target of TARGET_TITLES[tier]) {
      const w = [...words(target)];
      const v = (w.filter((x) => t.has(x)).length / w.length) * mult;
      if (v > best) { best = v; bestName = target; }
    }
  }
  const n = norm(title);
  const domain = /\b(erp|sap|oracle|ebs|sql|business systems?|application support)\b/.test(n);
  if (!domain) best = Math.min(best, 0.25);
  // B1 titles are core even when worded differently from the target list.
  if (/sap business one/.test(n) && /consultant|support|implement/.test(n)) best = Math.max(best, 0.9);
  let note = best >= 0.3 ? `Closest target role: ${bestName || 'SAP Business One roles'}` : 'Title is not close to your target roles';
  if (/\b(senior|sr|lead|manager|head|architect|principal|director)\b/.test(n)) {
    best *= 0.4; note = 'Senior or lead title, above your current level';
  }
  return { got: Math.round(20 * Math.min(best, 1)), note };
}

export function matchJob(job: JobInput, profile: Profile): Match {
  const text = `${job.title}\n${job.description}`;
  const wanted = detectSkills(text);
  const have = new Set([...profile.skills, ...detectSkills(profile.skills.join('\n'))].map((s) => s.toLowerCase()));
  const matched = wanted.filter((s) => have.has(s.toLowerCase()));
  const missing = wanted.filter((s) => !have.has(s.toLowerCase()));
  const sum = (a: string[]) => a.reduce((n, s) => n + SKILLS[s].weight, 0);
  const coverage = wanted.length ? sum(matched) / sum(wanted) : 0;
  // Little evidence = less confidence: one matching keyword cannot earn all 35 points.
  const evidence = Math.min(1, 0.6 + 0.1 * wanted.length);
  const skillPts = Math.round(35 * coverage * evidence);

  const years = profile.experience_years;
  let expPts = 15, expNote = 'Experience requirement not stated';
  if (job.exp_min !== null) {
    const gap = job.exp_min - years;
    expPts = gap <= 0 ? 25 : gap <= 1 ? 15 : gap <= 2 ? 7 : 0;
    expNote = gap <= 0 ? `Asks ${job.exp_min}+ yrs; you have ${years}` : `Asks ${job.exp_min}+ yrs; you have ${years} (gap ${gap})`;
  }

  const title = titleScore(job.title);

  const city = cityOf(job.location);
  let locPts = 3, locNote = 'Location not stated';
  if (city === 'Karachi') { locPts = 10; locNote = 'Karachi (top priority)'; }
  else if (job.work_mode === 'remote') { locPts = 9; locNote = 'Remote (confirm Pakistan is eligible)'; }
  else if (city) {
    locPts = city === 'Hyderabad' ? 8 : city === 'Lahore' ? 6 : city === 'Islamabad' ? 5 : 4;
    locNote = city;
  } else if (job.location) { locPts = /pakistan/i.test(job.location) ? 4 : 1; locNote = job.location; }

  const d = job.description;
  const degree = /\b(bachelor|b\.?s\.?c?s?|b\.?e\b|degree|graduat|mba|acca|c\.?a\b)/i.test(d);
  const engOrIt = /engineering|computer|\bit\b|information\s+(technology|systems)|electronics|related\s+(field|discipline)/i.test(d);
  const finance = /\b(acca|chartered\s+accountant|ca[\s-]inter|accounting|finance|commerce)\b/i.test(d);
  let eduPts = 7, eduNote = 'No degree requirement detected';
  if (degree && engOrIt) { eduPts = 10; eduNote = 'Engineering/IT degree accepted'; }
  else if (degree && finance) { eduPts = 3; eduNote = 'Asks for a finance/accounting qualification'; }
  else if (degree) { eduNote = 'Degree requested; check the accepted disciplines'; }

  const parts = [
    { label: 'ERP skills', got: skillPts, max: 35, note: wanted.length ? `${matched.length} of ${wanted.length} detected skills` : 'No skills detected in the listing' },
    { label: 'Experience', got: expPts, max: 25, note: expNote },
    { label: 'Job title', got: title.got, max: 20, note: title.note },
    { label: 'Location', got: locPts, max: 10, note: locNote },
    { label: 'Education', got: eduPts, max: 10, note: eduNote },
  ];
  const requirements: string[] = [];
  if (job.exp_min !== null && job.exp_min > years) requirements.push(`${job.exp_min}+ years of experience`);
  if (eduPts === 3) requirements.push('Finance or accounting qualification');
  return {
    score: parts.reduce((n, p) => n + p.got, 0),
    parts, matched, missing, requirements,
    limitedInfo: d.length < 400 || job.exp_min === null,
  };
}
export const HIGH_MATCH = 70;

export const category = (score: number) =>
  score >= 85 ? 'Excellent Match' : score >= HIGH_MATCH ? 'Strong Match' : score >= 55 ? 'Possible Match' : 'Low Match';

/** Sentences in the listing that state a requirement. Quoted, never rewritten. */
export function extractRequirements(description: string): string[] {
  return stripHtml(description).split(/\n|•|▪|(?<=\.)\s+(?=[A-Z])/).map((l) => l.replace(/^[\s\-*]+/, '').trim())
    .filter((l) => l.length > 12 && l.length < 220 && /experience|require|must|degree|bachelor|knowledge|proficien|skill|certif|familiar/i.test(l))
    .slice(0, 8);
}

/** Lines of your own experience that mention a skill the job asks for. */
export function relevantExperience(job: JobInput, profile: Profile): string[] {
  const wanted = detectSkills(`${job.title}\n${job.description}`);
  return profile.experience.filter((l) => wanted.some((s) => SKILLS[s].re.test(l))).slice(0, 6);
}

export function explain(m: Match): string {
  const have = m.matched.length ? `Matches ${m.matched.slice(0, 4).join(', ')}.` : 'No matching skills detected.';
  const gap = m.missing.length ? ` Gaps: ${m.missing.slice(0, 3).join(', ')}.` : '';
  return `${have} ${m.parts[1].note}. ${m.parts[3].note}.${gap}${m.limitedInfo ? ' Based on limited listing details.' : ''}`;
}

// Application drafts built only from facts in the profile. Also checks AI drafts for invented claims.
import type { JobInput, Profile } from './types.ts';
import { matchJob, relevantExperience } from './matching.ts';
import { detectSkills } from './skills.ts';

const list = (a: string[]) => a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} and ${a[a.length - 1]}`;

export function buildDrafts(job: JobInput, p: Profile) {
  const m = matchJob(job, p);
  const emphasise = m.matched.length ? m.matched : p.skills.slice(0, 5);
  const years = `${p.experience_years} year${p.experience_years === 1 ? '' : 's'}`;
  const company = job.company ?? '[Company name]';
  const summary = `Based in ${p.location} with ${years} of experience. Skills include ${list(emphasise.slice(0, 6))}. ${p.education[0] ?? ''}`.trim();
  const relevant = relevantExperience(job, p);
  const experience = [...relevant, ...p.experience.filter((l) => !relevant.includes(l))];
  const skills = [...emphasise, ...p.skills.filter((s) => !emphasise.includes(s))];
  const training = p.training ?? [];

  const tips = p.experience.filter((l) => l.split(' ').length > 3).slice(0, 8).flatMap((l) => {
    const t: string[] = [];
    if (/^(responsible for|worked on|helped|involved in|duties)/i.test(l)) t.push('open with a direct verb such as Configured, Migrated or Trained');
    if (!/\d/.test(l)) t.push('add a count or result only if you know the real figure');
    return t.length ? [`"${l}": ${t.join('; ')}.`] : [];
  });

  const cvSections: [string, string[]][] = [
    ['Professional Summary', [summary]], ['Skills', [skills.join(', ')]], ['Experience', experience],
    ['Education', p.education], ['Certifications', p.certifications], ['Training in Progress', training],
  ];
  const cv = [p.name, `${p.location} | [Phone] | [Email]`, '',
    ...cvSections.filter(([, l]) => l.length).flatMap(([h, l]) => [h.toUpperCase(), ...l, ''])].join('\n');

  const subject = `Application for ${job.title} - ${p.name}`;
  const letter = `Dear Hiring Manager,

I am applying for the ${job.title} position at ${company}. I am based in ${p.location} and have ${years} of experience, with skills in ${list(emphasise.slice(0, 5))}.
${p.education[0] ? `\nI hold a ${p.education[0]}.` : ''}${training.length ? ` I am also completing ${list(training.map((t) => t.replace(/\s*\(in progress\)/i, '')))} training.` : ''}

I would welcome the chance to discuss how my experience fits your needs.

Regards,
${p.name}`;
  const email = `Dear Hiring Manager,

Please find my CV and cover letter attached for the ${job.title} position at ${company}.

Regards,
${p.name}
[Phone]`;
  const answers: [string, string][] = [
    ['Why are you interested in this role?', `The role calls for ${list(emphasise.slice(0, 3))}, which matches my background. [Add one specific reason about ${company}.]`],
    ['How much relevant experience do you have?', `${years}. ${relevant[0] ?? '[Describe your most relevant task.]'}`],
    ['Why should we consider you?', `I bring ${list(emphasise.slice(0, 4))}. [Add one real example from your work.]`],
    ['Notice period', '[Your notice period]'],
    ['Expected salary', '[Your figure]'],
    ['Can you work at this location?', `I am based in ${p.location}. [Say whether you can commute or relocate.]`],
  ];
  return {
    keywords: detectSkills(`${job.title}\n${job.description}`), emphasise, missing: [...m.missing, ...m.requirements],
    summary, tips, cv, subject, letter, email, answers,
  };
}

/** Things an AI draft mentions that your profile and the job title do not support. */
export function unsupportedClaims(draft: string, p: Profile, job: JobInput): string[] {
  const facts = [p.location, ...p.skills, ...p.education, ...p.experience, ...p.certifications, ...(p.training ?? [])].join('\n');
  const have = new Set([...p.skills, ...detectSkills(facts), ...detectSkills(job.title)]);
  const skills = detectSkills(draft).filter((s) => !have.has(s));
  const allowed = new Set(`${facts}\n${job.title}\n${job.company ?? ''}\n${p.experience_years}`.match(/\d+(?:\.\d+)?/g) ?? []);
  const numbers = (draft.match(/\d+(?:\.\d+)?%?/g) ?? []).filter((n) => !allowed.has(n.replace('%', '')));
  return [...new Set([...skills.map((s) => `Skill: ${s}`), ...numbers.map((n) => `Number: ${n}`)])];
}

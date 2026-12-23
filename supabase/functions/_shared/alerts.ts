// Pure message building for alerts and reports.
import type { Application, Job, Profile } from './types.ts';
import { category, explain, matchJob } from './matching.ts';
import { cityOf } from './normalize.ts';
import { karachi } from './schedule.ts';

export function alertText(job: Job, profile: Profile) {
  const m = matchJob(job, profile);
  return {
    title: `${m.score} ${category(m.score)}: ${job.title}`,
    body: [`Job: ${job.title}`, `Company: ${job.company ?? 'Not published'}`, `Location: ${job.location ?? 'Not published'}`,
      `Match score: ${m.score}/100 (${category(m.score)})`, `Experience required: ${job.experience_text ?? 'Not stated'}`,
      `Date posted: ${job.posted_at ?? 'Not published'}`, `Apply: ${job.apply_url}`, `Why: ${explain(m)}`].join('\n'),
  };
}

const addDays = (date: string, n: number) => new Date(Date.parse(date) + n * 864e5).toISOString().slice(0, 10);

export function buildReport(jobs: Job[], profile: Profile, applications: Application[], now = new Date()) {
  const today = karachi(now).date;
  const open = jobs.filter((j) => j.status !== 'expired' && (!j.expires_at || j.expires_at >= today));
  const scored = open.map((j) => ({ j, score: matchJob(j, profile).score }));
  const fresh = scored.filter((x) => now.getTime() - Date.parse(x.j.first_seen_at) < 864e5);
  const byId = new Map(jobs.map((j) => [j.id, j]));
  const label = (j: Job) => `${j.title} (${j.company ?? 'company not published'})`;
  const attention = [
    ...scored.filter((x) => x.score >= 55 && x.j.expires_at && x.j.expires_at <= addDays(today, 3))
      .map((x) => `Closes ${x.j.expires_at}: ${label(x.j)} ${x.j.apply_url}`),
    ...applications.filter((a) => a.interview_on && a.interview_on >= today && a.interview_on <= addDays(today, 2) && byId.has(a.job_id))
      .map((a) => `Interview ${a.interview_on}: ${label(byId.get(a.job_id)!)}`),
    ...applications.filter((a) => a.follow_up_on && a.follow_up_on <= today && !['Offer', 'Rejected'].includes(a.status) && byId.has(a.job_id))
      .map((a) => `Follow up (due ${a.follow_up_on}): ${label(byId.get(a.job_id)!)}`),
  ];
  const counts: [string, number][] = [
    ['New vacancies (24h)', fresh.length],
    ['Karachi', fresh.filter((x) => cityOf(x.j.location) === 'Karachi').length],
    ['Remote', fresh.filter((x) => x.j.work_mode === 'remote').length],
    ['Excellent matches', fresh.filter((x) => x.score >= 85).length],
    ['Strong matches', fresh.filter((x) => x.score >= 70 && x.score < 85).length],
    ['Need immediate attention', attention.length],
  ];
  const top = fresh.sort((a, b) => b.score - a.score).slice(0, 5).map((x) => `${x.score}  ${label(x.j)}\n${x.j.apply_url}`);
  const body = [...counts.map(([k, n]) => `${k}: ${n}`),
    ...(attention.length ? ['', 'IMMEDIATE ATTENTION', ...attention] : []),
    ...(top.length ? ['', 'TOP NEW JOBS', ...top] : ['', 'No new vacancies from connected sources today.'])].join('\n');
  return { title: `Job report ${today}`, body, counts, attention };
}

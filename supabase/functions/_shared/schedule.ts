import type { Settings } from './types.ts';
const TZ = 'Asia/Karachi';

export function karachi(now = new Date()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: TZ, year: 'numeric', month: '2-digit',
    day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(now).map((x) => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, minutes: +p.hour * 60 + +p.minute };
}
export const validTime = (t: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(t);
const mins = (t: string) => +t.slice(0, 2) * 60 + +t.slice(3);
const CATCH_UP = 120; // run a missed slot up to two hours late

/** The latest slot that is due today, or null. The database makes each slot run once. */
export function dueSlot(times: string[], now = new Date()): string | null {
  const { date, minutes } = karachi(now);
  const due = times.filter(validTime).filter((t) => mins(t) <= minutes && minutes - mins(t) < CATCH_UP).sort();
  return due.length ? `${date} ${due[due.length - 1]}` : null;
}

export function nextRun(s: Pick<Settings, 'enabled' | 'search_times'>, now = new Date()): string | null {
  if (!s.enabled) return null;
  const times = s.search_times.filter(validTime).sort();
  if (!times.length) return null;
  const { minutes } = karachi(now);
  const later = times.find((t) => mins(t) > minutes);
  return later ? `Today ${later}` : `Tomorrow ${times[0]}`;
}

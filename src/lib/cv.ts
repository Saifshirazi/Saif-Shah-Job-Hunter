import type { Profile } from '../../supabase/functions/_shared/types';
import { detectSkills } from '../../supabase/functions/_shared/skills';

const HEADINGS: Record<string, RegExp> = {
  education: /^(education|academic(s| background| qualifications?)?|qualifications?)$/i,
  experience: /^((work|professional|employment)\s+(experience|history)|experience|employment)$/i,
  certifications: /^(certifications?|certificates?|licenses? (and|&) certifications?|courses?( and certifications?)?)$/i,
  other: /^(skills|technical skills|core competencies|projects|summary|profile|objective|languages|interests|references|achievements)$/i,
};

export function sections(text: string) {
  const out: Record<string, string[]> = { education: [], experience: [], certifications: [], other: [] };
  let cur = 'other';
  for (const raw of text.split('\n')) {
    const line = raw.replace(/\s+/g, ' ').trim();
    if (!line) continue;
    const head = line.replace(/[:\-–|]+$/, '').trim();
    const found = Object.keys(HEADINGS).find((k) => HEADINGS[k].test(head));
    if (found) { cur = found; continue; }
    out[cur].push(line.replace(/^[•▪●\-*]\s*/, ''));
  }
  return out;
}

const MONTH = '(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\\.?';

/** Years of experience: an explicit statement wins, else the merged date ranges in the experience section. */
export function estimateYears(text: string, experienceLines: string[], now = new Date()): number | null {
  const said = text.match(/(\d{1,2}(?:\.\d)?)\s*\+?\s*years?(?:\s+of)?[^.\n]{0,30}experience/i);
  if (said) return +said[1];
  const re = new RegExp(`(${MONTH})\\s*(\\d{4})\\s*(?:-|–|—|to)\\s*(?:(${MONTH})\\s*(\\d{4})|(present|current|date))`, 'gi');
  const idx = (m: string, y: string) => +y * 12 + 'janfebmaraprmayjunjulaugsepoctnovdec'.indexOf(m.slice(0, 3).toLowerCase()) / 3;
  const nowIdx = now.getFullYear() * 12 + now.getMonth();
  const spans = [...experienceLines.join('\n').matchAll(re)]
    .map((m) => [idx(m[1], m[2]), m[5] ? nowIdx : idx(m[3], m[4])]).sort((a, b) => a[0] - b[0]);
  if (!spans.length) return null;
  let total = 0, end = -1;
  for (const [s, e] of spans) { total += Math.max(0, e - Math.max(s, end)); end = Math.max(end, e); }
  return Math.round((total / 12) * 10) / 10;
}

export function parseCv(text: string, base: Profile, filename: string): Profile {
  const s = sections(text);
  const skills = detectSkills(text);
  return {
    ...base,
    education: s.education.length ? s.education.slice(0, 8) : base.education,
    experience: s.experience.length ? s.experience.slice(0, 30) : base.experience,
    certifications: s.certifications.length ? s.certifications.slice(0, 15) : base.certifications,
    experience_years: estimateYears(text, s.experience) ?? base.experience_years,
    // Oracle mentioned only as training must not become a held skill.
    skills: skills.filter((k) => !(k === 'Oracle EBS' && /oracle[^\n]{0,60}(training|in progress)|training[^\n]{0,40}oracle/i.test(text))),
    cv_filename: filename,
  };
}

export async function extractText(file: File): Promise<string> {
  if (file.size > 5 * 1024 * 1024) throw new Error('CV must be 5 MB or smaller.');
  const name = file.name.toLowerCase();
  if (name.endsWith('.docx')) {
    const mammoth = await import('mammoth');
    return (await mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() })).value;
  }
  if (name.endsWith('.pdf')) {
    const pdfjs = await import('pdfjs-dist');
    pdfjs.GlobalWorkerOptions.workerSrc = (await import('pdfjs-dist/build/pdf.worker.min.mjs?url')).default;
    const doc = await pdfjs.getDocument({ data: await file.arrayBuffer() }).promise;
    let out = '';
    for (let i = 1; i <= doc.numPages; i++) {
      const content = await (await doc.getPage(i)).getTextContent();
      for (const item of content.items) if ('str' in item) out += item.str + (item.hasEOL ? '\n' : ' ');
      out += '\n';
    }
    if (out.trim().length < 50) throw new Error('No readable text found. This looks like a scanned PDF; upload a DOCX or a text-based PDF.');
    return out;
  }
  throw new Error('Upload a PDF or DOCX file.');
}

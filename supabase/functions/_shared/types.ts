export type WorkMode = 'onsite' | 'remote' | 'hybrid' | 'unknown';
export type JobStatus = 'active' | 'expired' | 'unverified';
export const APP_STATUSES = ['Not Applied', 'Applied', 'Assessment', 'Interview', 'Offer', 'Rejected'] as const;
export type AppStatus = (typeof APP_STATUSES)[number];

export interface JobInput {
  title: string;
  company: string | null;
  location: string | null;
  work_mode: WorkMode;
  employment_type: string | null;
  experience_text: string | null;
  exp_min: number | null;
  exp_max: number | null;
  salary_text: string | null;
  posted_at: string | null;   // ISO date, only when published
  expires_at: string | null;  // ISO date, only when published
  source: string;
  apply_url: string;
  description: string;
  source_id?: string | null;  // posting identifier from the source
}
export interface Job extends JobInput {
  id: string;
  dedupe_key: string;
  canonical_url: string;
  first_seen_at: string;
  last_seen_at: string;
  last_verified_at: string | null;
  status: JobStatus;
}
export interface Profile {
  name: string;
  location: string;
  education: string[];
  experience: string[];
  experience_years: number;
  skills: string[];
  certifications: string[];
  cv_filename: string | null;
  training?: string[];        // courses in progress; never counted as held skills
}
export interface Application {
  job_id: string;
  status: AppStatus;
  applied_on: string | null;
  notes: string;
  follow_up_on?: string | null;
  interview_on?: string | null;
}
export interface Settings {
  enabled: boolean;
  search_times: string[];     // HH:MM, Asia/Karachi
  min_score: number;
  queries: string[];
  email_enabled: boolean;
  telegram_enabled: boolean;
  telegram_chat_id: string;
  report_enabled: boolean;
  report_time: string;
  reminders_enabled: boolean;
  last_tick_at?: string | null;
}
export interface Watch { name: string; careers_url: string; last_checked_on?: string | null; notes?: string | null }
export interface Notice {
  id: string; kind: string; channel: 'inapp' | 'email' | 'telegram'; title: string; body: string;
  job_id: string | null; status: 'pending' | 'sent' | 'failed'; error: string | null;
  created_at: string; read_at: string | null;
}

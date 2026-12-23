import type { Profile, Settings } from './types.ts';
export const DEFAULT_PROFILE: Profile = {
  name: 'Saif Ali Shah',
  location: 'Karachi, Pakistan',
  education: ['BE Electronics Engineering, MUET'],
  experience_years: 1,
  experience: ['SAP Business One Functional Consultant'],
  skills: ['SAP Business One', 'ERP Implementation', 'ERP Configuration', 'Requirements Gathering',
    'Business Process Mapping', 'Data Migration', 'DTW', 'Crystal Reports', 'SQL', 'Reporting',
    'End-User Training', 'ERP Troubleshooting', 'Post Go-Live Support'],
  certifications: [],
  cv_filename: null,
  training: ['Oracle EBS SCM and Financials (in progress)'],
};
// Oracle EBS is "training in progress", so it is deliberately not listed as a held skill.
export const TARGET_TITLES = {
  high: ['SAP Business One Functional Consultant', 'SAP B1 Support Consultant', 'Junior ERP Functional Consultant',
    'ERP Implementation Consultant', 'SAP B1 Application Support'],
  medium: ['Oracle EBS Trainee', 'Junior Oracle EBS Functional Consultant', 'Junior Oracle EBS SCM Consultant',
    'ERP Support Executive', 'Junior Business Systems Analyst'],
  additional: ['SQL Reporting Analyst', 'ERP Application Support Specialist', 'SAP B1 Reporting Consultant'],
};
export const DEFAULT_SETTINGS: Settings = {
  enabled: false,
  search_times: ['09:00', '14:00', '19:00'],
  min_score: 70,
  queries: ['SAP B1 Functional Consultant', 'SAP Business One Support', 'Junior ERP Consultant', 'Oracle EBS Trainee',
    'Oracle EBS Functional Consultant', 'ERP Support', 'ERP Implementation', 'Junior Business Systems Analyst'],
  email_enabled: true,
  telegram_enabled: false,
  telegram_chat_id: '',
  report_enabled: true,
  report_time: '20:00',
  reminders_enabled: true,
};

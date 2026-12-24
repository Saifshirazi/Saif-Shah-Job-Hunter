# Saif AI Job Hunter: Handover

Read this whole file before suggesting changes. It holds the context, the setup guide and the source code.

## What it is
A personal job search web app for one user in Karachi, Pakistan, looking for junior SAP Business One, ERP and Oracle EBS roles.
React, TypeScript, Vite, Tailwind, Supabase (database, auth, storage, Edge Functions, pg_cron).

## Status
- Phase 1 (dashboard, CV parsing, match score, filters, saved jobs, tracker, import) and Phase 2 (scheduled search, alerts, daily report, application drafts, watchlist) are written.
- Passed: unit tests, production build, scheduler integration test on local PostgreSQL with faked external services, browser checks.
- NOT yet tested: a live Supabase project, login, pg_cron, and real calls to Careerjet, Jooble, job boards, Resend, Telegram and Anthropic.
- Next: set up Supabase and connect the services (see the setup guide below).

## Rules to keep when changing code
- Never create fake job listings or invent CV experience, qualifications, dates or numbers.
- No scraping or bypassing CAPTCHAs, logins or site restrictions.
- Never submit applications or send application emails automatically.
- API keys stay server-side; keep row level security on every table.
- Extend the database with new migrations; do not edit applied ones or remove user data.
- The match score is this app's own estimate, not an employer's ATS score.
- Code under supabase/functions/_shared/ is used by both the browser and the server.

## File list
- package.json
- supabase/migrations/0001_init.sql
- supabase/migrations/0002_automation.sql
- supabase/functions/_shared/alerts.ts
- supabase/functions/_shared/cors.ts
- supabase/functions/_shared/defaults.ts
- supabase/functions/_shared/drafts.ts
- supabase/functions/_shared/http.ts
- supabase/functions/_shared/matching.ts
- supabase/functions/_shared/normalize.ts
- supabase/functions/_shared/pipeline.ts
- supabase/functions/_shared/schedule.ts
- supabase/functions/_shared/skills.ts
- supabase/functions/_shared/sources.ts
- supabase/functions/_shared/tick.ts
- supabase/functions/_shared/types.ts
- supabase/functions/ai-review/index.ts
- supabase/functions/assistant/index.ts
- supabase/functions/run-automation/index.ts
- supabase/functions/sync-jobs/index.ts
- src/components/JobCard.tsx
- src/index.css
- src/lib/cv.ts
- src/lib/jobs.ts
- src/lib/links.ts
- src/lib/store.tsx
- src/main.tsx
- src/pages/Apply.tsx
- src/pages/Automation.tsx
- src/pages/Dashboard.tsx
- src/pages/Find.tsx
- src/pages/Jobs.tsx
- src/pages/Login.tsx
- src/pages/ProfilePage.tsx
- src/pages/Sources.tsx
- src/pages/Tracker.tsx
- tests/core.test.ts
- tests/integration/phase1-data.sql
- tests/integration/run.sh
- tests/integration/scheduler.test.ts
- tests/integration/supabase-stub.sql
- .env.example
- .gitignore
- index.html
- postcss.config.js
- supabase/.env.example
- supabase/config.toml
- supabase/cron.sql
- tailwind.config.js
- tsconfig.json
- vite.config.ts

---

## Setup guide (README.md)

# Saif AI Job Hunter (Phases 1 and 2)

A personal job search app: React, Tailwind, Supabase. It ships with **no vacancies**. Every job comes from a connected source or from a listing you import.

#### Two modes
| | Local mode (no setup) | Cloud mode (Supabase) |
|---|---|---|
| CV parsing, matching, filters, saved jobs, tracker | Yes | Yes |
| Manual import and direct-search links | Yes | Yes |
| Login, database sync across devices, CV file storage | No | Yes |
| Automatic fetching, AI second opinion | No | Yes, with keys |

Local mode keeps data in one browser. Export a backup from **Sources**. There is no automatic migration from local to cloud.

#### Run locally
Needs Node 22+.

    npm install
    npm run dev        # http://localhost:5173
    npm test
    npm run build

#### Environment variables
Frontend (`.env`, copied from `.env.example`):

| Name | Meaning |
|---|---|
| VITE_SUPABASE_URL | Project URL |
| VITE_SUPABASE_ANON_KEY | Public anon key (safe in the browser; row level security applies) |

Server (`supabase/.env`, copied from `supabase/.env.example`; never put these in the frontend):

| Name | Meaning |
|---|---|
| ALLOWED_ORIGIN | Exact address of your site, no trailing slash |
| OWNER_USER_ID | Your user ID. **Required** for search, AI and scheduling |
| CAREERJET_API_KEY, CAREERJET_SITE_URL | Careerjet publisher key and the site registered with it |
| JOOBLE_API_KEY, JOOBLE_HOST | Jooble key and the country host it was issued for |
| ANTHROPIC_API_KEY, ANTHROPIC_MODEL | Optional paid AI second opinion |

`SUPABASE_URL` and `SUPABASE_ANON_KEY` are provided to functions automatically.

#### Supabase setup
1. Create a project at supabase.com.
2. SQL Editor: run `supabase/migrations/0001_init.sql` (creates tables, row level security and the private `cvs` bucket).
3. Put the project URL and anon key in `.env`.
4. Authentication > URL Configuration: set the Site URL to your app address.
5. Start the app, create your account, then turn off new sign-ups in Authentication settings.
6. Copy your user ID from Authentication > Users into `OWNER_USER_ID`.
7. Deploy the functions (run migration 0002 first, see **Phase 2**):

       npx supabase login
       npx supabase link --project-ref YOUR_REF
       npx supabase secrets set --env-file supabase/.env
       npx supabase functions deploy sync-jobs
       npx supabase functions deploy ai-review   # optional

#### Deploy the site (Vercel or Netlify)
Push the folder to a private GitHub repository, import it, and use build command `npm run build`, output folder `dist`. Add the two `VITE_` variables, deploy, then set `ALLOWED_ORIGIN` and the Supabase Site URL to the new address. Routing uses `#`, so no rewrite rules are needed.

#### Connecting job sources
| Source | How it works | What you do |
|---|---|---|
| Careerjet | Publisher API, locale en_PK | Open a publisher account, register your deployed site, copy the key |
| Jooble | REST API | Request a key at jooble.org/api/about. Third parties report a small lifetime request limit; check your terms |
| Company careers | Public Greenhouse, Lever and Ashby feeds | Add the company's board code under **Sources** |
| LinkedIn, Indeed, Rozee.pk, Mustakbil, BrightSpyre | Search links plus manual import | Open the search, copy the link and job text into **Find** |

The app does not scrape any site. Follow each API's terms, including attribution rules.
If Careerjet asks you to register fixed server IP addresses, note that Supabase functions do not provide one.

#### How the score works
ERP skills 35, experience 25, title 20, location 10, education 10. It is keyword and rule based, explainable, and **not an employer's ATS score**. Missing information gets partial points and the card says "limited details"; API excerpts are short, so open the listing before judging. Edit `supabase/functions/_shared/` (`skills.ts`, `defaults.ts`, `matching.ts`) to tune it.

#### Data quality
- Duplicates: same link, or same company, title and city.
- Verified: only an employer's own feed, or your "still open" button.
- Expired: closing date passed, removed from the employer's feed, or marked by you. Listings unseen for 30 days are flagged.
- Missing fields show as "Not published" or "Not stated".
- CV parsing is rule based and needs your review. Scanned PDFs are not supported.

#### Extending
New source: add an adapter in `_shared/sources.ts` and call it from `_shared/pipeline.ts`.

#### Layout
    src/                      app (pages, components, lib)
    supabase/migrations/      database schema
    supabase/functions/       server code; _shared/ is used by app and server
    tests/                    unit tests

#### Phase 2: automation

### What runs automatically
| Source | Scheduled | Notes |
|---|---|---|
| Company boards (Greenhouse, Lever, Ashby) | Yes | All boards, every run |
| Jooble | Yes | One search term per run, rotating, capped by JOOBLE_DAILY_LIMIT. Third parties report a lifetime cap per key: at 3 calls a day, 500 calls last about 5 months |
| Careerjet | **Off by default** | Its API asks for the searching visitor's IP and browser, which a timer does not have. It runs on "Run now". Enable scheduled use only if Careerjet confirms it is allowed |
| LinkedIn, Indeed, Rozee.pk, Mustakbil, BrightSpyre | No | Use each site's own email job alerts where offered, then import good listings under **Find** |

So automated coverage is narrower than the whole Pakistan market. An empty report does not mean there are no vacancies.

### Upgrade from Phase 1
1. Export a backup (Sources page) and keep it.
2. SQL Editor: run `supabase/migrations/0002_automation.sql` once. It only adds columns and tables.
3. SQL Editor: run `supabase/migrations/0003_company_watch_details.sql` once to add target-company notes and checked dates.
4. Fill the new values in `supabase/.env`. `CRON_SECRET` is a random string of 24+ characters.
5. Deploy:

       npm install
       npx supabase secrets set --env-file supabase/.env
       npx supabase functions deploy sync-jobs
       npx supabase functions deploy run-automation
       npx supabase functions deploy assistant      # optional AI drafts

6. Edit the two placeholders in `supabase/cron.sql` and run it in the SQL Editor.
7. Redeploy the website, open **Automation**, press **Enable automation**.

n8n is not needed. A Supabase cron job ticks every 15 minutes and the app's settings decide what is due, so changing times needs no redeploy. A run missed by up to 2 hours is caught up.

### Notifications
- **In-app:** always on.
- **Email:** create a Resend account and set `RESEND_API_KEY`. Mail goes only to your login email. The default sender is for testing and normally delivers only to your Resend account's own address; verify a domain otherwise.
- **Telegram (optional):** create a bot with @BotFather, set `TELEGRAM_BOT_TOKEN`, send your bot any message, open `https://api.telegram.org/bot<TOKEN>/getUpdates`, and put `chat.id` in Automation settings.
- Alerts go out for new jobs at or above your minimum score (default 70), once per vacancy per channel. Imported jobs do not alert. Failed sends retry up to 5 times.
- The daily report (default 20:00) covers jobs first seen in the past 24 hours.

### Application assistant
Template drafts work without any key and use only your profile. "Rewrite with AI" needs `ANTHROPIC_API_KEY` (paid, capped by AI_DAILY_LIMIT) and sends your profile and the listing to Anthropic. It flags some unsupported skills and numbers, but **cannot catch every invented claim: read each line**. The app never sends or submits anything. Email opens in your own mail app after you tick the approval box.

### Monitoring
The Automation page shows status, last success, next run, failures, API calls, notification history and logs. "Scheduler not responding" means no tick for 45 minutes: check the queries at the bottom of `cron.sql` and whether your Supabase project is paused. If the scheduler itself stops, it cannot email you about it, so a missing 8 PM report is your warning.

### Testing
    npm test                                   # unit tests
    PGBIN=/usr/lib/postgresql/16/bin POSTGREST=/path/to/postgrest tests/integration/run.sh

The second runs the scheduler against a real local database with faked external services, including Phase 1 data surviving the migration.

Live checklist after deploying:
1. Automation > **Run search now**: each source shows a result, a skip reason or an error.
2. Set a search time a few minutes ahead: a "scheduled" run appears within 15 minutes of it.
3. Set the report time the same way and confirm the email arrives.
4. Add a follow-up date of today and check for the reminder.

**Not tested:** your live Supabase project, pg_cron, login, and real Careerjet, Jooble, job board, Resend, Telegram and Anthropic calls.


---


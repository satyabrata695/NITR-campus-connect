# Supabase Setup & Local Development Guide — NITR Campus Connect

Step 11 private-image migrations are **local only**, not approved for
production. See [STORAGE_ARCHITECTURE.md](STORAGE_ARCHITECTURE.md) and
[STEP_11_REPORT.md](STEP_11_REPORT.md). Never use Step 10's fixture approval
as authorization for production Storage tests.

Step 10's policy migration is applied to the linked production project. Broader
authenticated and privileged production verification remains; see
[DATABASE_SECURITY.md](DATABASE_SECURITY.md). Do not push new migrations without
review and authorization.

This guide explains how to create your Supabase project, configure local environment variables safely, verify connectivity, and manage future database migrations.

---

## 1. Create a Supabase Project

1. Sign in to the official [Supabase Dashboard](https://supabase.com/dashboard).
2. Click **New project** under your organization.
3. Configure the project settings:
   - **Project name**: `nitr-campus-connect` (or `nitr-campus-connect-dev` for development)
   - **Database Password**: Generate a strong random password and store it in a password manager (never commit it to Git).
   - **Region**: Select **South Asia (Mumbai) — `ap-south-1`** for lowest latency to NIT Rourkela / India.
   - **Plan**: Free tier is sufficient for initial development.
4. Wait for provisioning to complete (~1–2 minutes).

---

## 2. Obtain Your Project Credentials

In your Supabase project dashboard, open **Project Settings → API** (or **API Keys**):

1. **Project URL** → copy into `NEXT_PUBLIC_SUPABASE_URL` (format: `https://<project-ref>.supabase.co`).
2. **Public Client Key** (`anon` public key or `sb_publishable_...` key) → copy into `NEXT_PUBLIC_SUPABASE_ANON_KEY`.
   - This key is safe for browser exposure **only** when PostgreSQL Row Level Security (RLS) is enabled on all tables (implemented in Step 7).
3. **Server-Only Key (Optional for Step 6, needed later for admin workflows)**:
   - `service_role` secret key (or `sb_secret_...`) → copy into `SUPABASE_SERVICE_ROLE_KEY`.
   - **NEVER** prefix this with `NEXT_PUBLIC_`, never use it in Client Components, and never commit it to Git.

---

## 3. Configure `.env.local`

1. Copy `.env.example` to `.env.local` in the project root:
   ```powershell
   Copy-Item .env.example .env.local
   ```
2. Replace the placeholder values in `.env.local` with your real Supabase Project URL and public key:
   ```env
   NEXT_PUBLIC_APP_NAME="NITR Campus Connect"
   NEXT_PUBLIC_APP_URL="http://localhost:3000"

   NEXT_PUBLIC_SUPABASE_URL="https://<your-project-ref>.supabase.co"
   NEXT_PUBLIC_SUPABASE_ANON_KEY="<your-anon-or-publishable-key>"

   # Leave blank until server-only admin workflows are needed:
   SUPABASE_SERVICE_ROLE_KEY=""
   DATABASE_URL=""
   ```
3. Confirm `.env.local` is ignored by Git (`.gitignore` already excludes `.env`, `.env.local`, and `.env.*.local`).

---

## 4. Start the App & Verify Connection

1. Start the Next.js development server:
   ```powershell
   npm run dev
   ```
2. Open the safe Supabase health endpoint in your browser or terminal:
   - `http://localhost:3000/api/health/supabase`
3. Expected response when configured correctly (even with **zero tables** created yet):
   ```json
   {
     "status": "connected",
     "configured": true,
     "urlValid": true,
     "clientInitialized": true,
     "reachable": true,
     "apiKeyAccepted": true,
     "serviceRoleConfigured": false,
     "message": "Successfully connected to Supabase project. Ready for Step 7 schema and migrations.",
     "timestamp": "..."
   }
   ```
   The endpoint never returns your URL, API keys, or database credentials.

---

## 5. Common Configuration Errors & Fixes

| Status | Cause | Fix |
| --- | --- | --- |
| `unconfigured` (`503`) | `.env.local` missing or still contains placeholder text | Create `.env.local` from `.env.example`, paste real values, and restart `npm run dev`. |
| `invalid_config` (`500`) | `NEXT_PUBLIC_SUPABASE_URL` is missing `https://` or malformed | Copy the exact Project URL from Supabase Dashboard → Project Settings → API. |
| `auth_failed` (`401`) | `NEXT_PUBLIC_SUPABASE_ANON_KEY` is wrong or truncated | Re-copy the full public anon/publishable key without extra spaces or quotes. |
| `unreachable` (`500`) | Network blocked, project paused, or wrong project ref | Verify the project is active in Supabase Dashboard and your machine has internet access. |

---

## 6. Supabase CLI & Migration Workflow (Step 7)

The initial migration is now `supabase/migrations/20261220000100_campus_foundation.sql`.
It was manually applied remotely and migration history reconciled. Its rollback-only
SQL tests subsequently passed in isolated PostgreSQL during Step 8. All 14 tables deny anon/authenticated
reads and writes; frontend sample data remains in use until Step 12.
Read [DATABASE_SCHEMA.md](DATABASE_SCHEMA.md) for the exact schema, preflight,
isolated local tests, limitations and required remote authorization.
Do not create another initial migration or assume the remote database is empty.

Using the **Supabase CLI** (`npx supabase`) is recommended so all SQL schema changes and RLS policies are version-controlled in `supabase/migrations/`.

1. **Authenticate & link** (once your Supabase project is created):
   ```powershell
   npx supabase login
   npx supabase link --project-ref <your-project-ref>
   ```
2. **Create a new migration** (Step 7+):
   ```powershell
   npx supabase migration new initial_campus_schema
   ```
   This generates a timestamped SQL file inside `supabase/migrations/`.
3. **Inspect the confirmed target and compatible history before applying**:
   Run `supabase/preflight.sql` read-only against the target and review any existing
   objects. Validate on an isolated local database first. Remote writes require
   explicit authorization; never reset the remote database.
   ```powershell
   npx supabase migration list --remote
   npx supabase db push --dry-run
   # Only after target/history review and authorization:
   npx supabase db push
   ```
4. **Regenerate TypeScript database types** after every schema change:
   ```powershell
   npx supabase gen types typescript --remote --schema public > database.generated.tmp
   if ($LASTEXITCODE -ne 0) { throw "Type generation failed; preserve existing types." }
   ```
   Review the temporary output before replacing `src/types/database.generated.ts`. The
   current types are CLI-generated from the verified remote public schema in
   `src/types/database.generated.ts`, re-exported through `src/types/database.ts`.

## 7. Step 8 authentication deployment gate

Read [AUTHENTICATION.md](AUTHENTICATION.md) for exact confirmation/recovery templates,
redirect URLs, session behavior and testing. Email/password and confirmation are enabled
on the linked project (read-only settings check); templates, SMTP and redirect settings
still require verification. Do not overwrite existing `.env.local`.

`20261220000200_auth_profile_provisioning.sql` was applied remotely after explicit
approval. Migration history and read-only trigger/profile checks passed. Do not reapply
either migration or reset the database. The local server-only
`AUTH_PROFILE_PROVISIONING_READY=true` gate is enabled; configure it separately in
each deployment only after confirming that deployment points to this verified project.

Docker is only needed for the selected isolated local database tests, not for using
the hosted Supabase project or running this Next.js app. A full local Supabase stack
was not required for the completed SQL tests. Real email flows remain unverified.

# AGENTS.md — NITR Campus Connect

Permanent repository, version-control, security, and workflow rules for all AI coding agents and contributors working on **NITR Campus Connect**.

---

## 1. Single Source of Truth (GitHub & Infrastructure)

- **GitHub Repository:** `https://github.com/satyabrata695/NITR-campus-connect.git`
- **Primary Branch:** `main`
- **Production Vercel Deployment:** `https://campus-connect-teal-eta.vercel.app` (connected to `origin/main` on the repository above)
- **Production Supabase Project:** `NITR-campus-connect` (project ref: `ngfnzvtzlwimpspfsjzi`)

### Strict Repository Rules

- **NEVER** create a new GitHub repository for this project or for individual development steps.
- **NEVER** initialize another `.git` repository inside the project workspace.
- **NEVER** rename the repository or repoint `origin` away from `https://github.com/satyabrata695/NITR-campus-connect.git`.
- **NEVER** create another Vercel project or another Supabase project without explicit user authorization.
- Work exclusively inside this existing project folder and maintain continuous Git history on `main`.
- Treat `https://github.com/satyabrata695/NITR-campus-connect.git` (`main`) and the verified database schema as the single source of truth for all completed and upcoming development steps.

---

## 2. Mandatory Development & Version-Control Workflow

Follow these steps in order for every development step:

1. **Verify repository identity:** Run `git rev-parse --show-toplevel`, `git remote -v`, `git branch -vv`, and `git status` to confirm you are on `main` pointing to `https://github.com/satyabrata695/NITR-campus-connect.git`.
2. **Synchronize safely:** Fetch remote updates (`git fetch origin`) and inspect differences before editing. Never discard or overwrite existing uncommitted or remote work; reconcile conflicts carefully and ask before any destructive action.
3. **Implement only the requested step:** Preserve all existing working features, design tokens, reusable UI components, authentication, authorization, RLS, and private Storage protections.
4. **Verify thoroughly before committing:** Run all unit tests, local Supabase integration tests, `npm run typecheck`, `npm run lint`, and `npm run build` (plus responsive light/dark visual verification where UI changes apply).
5. **Review changes & run a secret scan:** Inspect `git status` and `git diff`, confirm `.env.local` and build/temp artifacts remain untracked and gitignored, and scan all tracked and new files to verify zero live credentials or tokens are present.
6. **Write a clear commit message:** Identify the development step and summary clearly (e.g., `feat(step-21): ...`).
7. **Commit verified changes locally** on `main` (never mix unverified work into a production push).
8. **Obtain explicit approval before production changes:**
   - Obtain explicit user approval before applying any new migration in `supabase/migrations/` to production (`ngfnzvtzlwimpspfsjzi`).
   - Apply and verify compatible database migrations **before** pushing/deploying application code that depends on them.
   - Obtain explicit user approval before pushing to `origin/main` (which triggers Vercel production deployment).
9. **Confirm deployment:** Verify the pushed commit on `origin/main`, live Vercel deployment at `https://campus-connect-teal-eta.vercel.app`, and `GET /api/health/supabase` (`"status": "connected"`).
10. **Update documentation:** Record verified implementation and deployment results in `docs/STEP_<N>_REPORT.md` and keep `docs/ARCHITECTURE.md`, `docs/DATABASE_SCHEMA.md`, and `docs/AUTHORIZATION.md` synchronized.

---

## 3. Security & Secret Hygiene

**NEVER** commit, push, print in logs/reports, or embed in client bundles:

- `.env.local`, `.env`, `.env.*.local`, or any file containing live credentials
- `SUPABASE_SERVICE_ROLE_KEY` or any `sb_secret_*` key
- Live `NEXT_PUBLIC_SUPABASE_ANON_KEY` / `sb_publishable_*` keys or JWTs in committed source files
- Database passwords or non-local PostgreSQL connection strings
- Authentication tokens, cookies, or personal API tokens
- `node_modules/`, `.next/`, `out/`, `build/`, `supabase/.temp/`, or `supabase/.branches/`
- Private test fixtures containing real credentials

Additional security invariants:

- Keep `.env.example` strictly populated with placeholder values only.
- Never modify previously applied migration files in `supabase/migrations/`; create a new timestamped migration for schema changes.
- Preserve `RLS` + `FORCE RLS` on all public application tables, least-privileged column grants, private Storage (`campus-images`, `public = false`), and server-side authorization checks.
- Never create production test users, test shops, or unapproved production data writes.

---

## 4. Prohibited Operations

Do **NOT** run any of the following without explicit user authorization:

- Force pushes (`git push --force`, `git push --force-with-lease`)
- Destructive resets (`git reset --hard`, `git checkout -- .`, `git clean -fd`)
- History rewrites on pushed commits (`git rebase`, `git commit --amend` on pushed commits, `git filter-repo`)
- Automatic repository deletion or creation
- Any command that discards uncommitted user or agent work
- Major framework upgrades not requested by the user

---

## 5. Key Project References

- **Architecture:** `docs/ARCHITECTURE.md`
- **Database Schema & Security:** `docs/DATABASE_SCHEMA.md`, `docs/DATABASE_SECURITY.md`
- **Auth & Authorization:** `docs/AUTHENTICATION.md`, `docs/AUTHORIZATION.md`
- **Private Media Storage:** `docs/STORAGE_ARCHITECTURE.md`
- **Step Reports:** `docs/STEP_7_REPORT.md` through `docs/STEP_20_REPORT.md` (and subsequent step reports as completed)
- **Migrations:** `supabase/migrations/`
- **Automated Tests:** `tests/`

# CareerPilot

Career platform for people moving into tech: profile and skill evidence, role and job matching, learning plans, assessments, mock interviews (text, voice and video), CV builder and application tracking. Everything shares one data model. Overview and module list: [README.md](README.md). System design and scoring rules: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

npm workspaces monorepo:
- `apps/api`: Fastify 5, TypeScript (ESM, `nodenext`, so relative imports end in `.js`), Drizzle ORM on PostgreSQL or PGlite.
- `apps/web`: React 19, Vite, Tailwind v4, React Router, TanStack Query, react-hook-form with Zod, React Flow, Recharts.
- `e2e`: Playwright suite.

## Commands

Run from the repo root.

| Task | Command |
|---|---|
| Dev (API :4000, web :5173; Vite proxies `/api`) | `npm run dev` |
| Type-check API and web | `npm run typecheck` |
| Lint web (oxlint) | `npm run lint -w apps/web` |
| API tests (Vitest, real Postgres engine via PGlite) | `npm test` |
| One API test file | `npm test -w apps/api -- engines` |
| E2E suite | `npm run test:e2e` |
| Some E2E files | `npm run test:e2e -- 07-interviews.spec.ts 13-search.spec.ts` |
| New migration after editing `schema.ts` | `npm run db:generate -w apps/api` |

Before calling a change done, run `npm run typecheck`, `npm test`, and the E2E files that cover the screens you changed.

## Architecture rules

**AI handles language; the backend owns numbers and rules.** The AI parses JDs and CVs, writes questions, grades open answers against rubrics, and rewrites text. Scores, skill status, schedules, state transitions and permissions are computed deterministically in `apps/api/src/services/`. Never let model output set a score or a verification status directly.

- **Skill evidence** (`services/evidence.ts`) is an append-only trail. Status is derived from it on every write. Interview observations and heuristic-graded answers can never make a skill *App-verified*. Course completion never raises a skill above self-reported.
- **Unknown is not zero.** Matching excludes a requirement with no evidence from the score and reports it as coverage. Keep that distinction in new scores and in the UI (show "—", not 0%).
- **AI workflows** live in `ai/service.ts`. A new workflow must:
  - wrap user or external text with `untrusted()`;
  - validate the output with a Zod schema;
  - post-check it against the source text;
  - return `meta.mode` (`'ai'` or `'heuristic'`) and fall back to a heuristic when no AI is configured or the call fails.

  The UI shows that mode with `AiMetaNote`.
- **Per-user AI settings:** build the context with `userContext(ctx, userId)` so the workflow uses the user's own provider and key.
- **Demo data must always look like demo data:**
  - demo jobs have `is_demo = true`, fictional "(Demo)" companies and a Demo badge, and are left out of market statistics;
  - the sample profile marks its entries "(sample)".

## API conventions (`apps/api/src`)

- **Route files:**
  - `routes/core.ts`: auth, me, meta, profile, atlas, career map, roadmaps, matching, jobs, market.
  - `routes/work.ts`: dashboard, learning, assessments, interviews, resumes, applications.
  - `routes/assist.ts`: onboarding, settings, suggestions, AI next actions.
- **Every handler:**
  - uses `requireUser(req)`;
  - validates input with `parse(zodSchema, req.body)`;
  - reads IDs with `idParam(req)`.
- **Ownership:** scope every private query by `user_id`. Another user's resource returns 404, not 403.
- **Errors:** throw the helpers in `lib/errors.ts` (`badRequest`, `notFound`, …). The error handler turns them into `{ error: { code, message, details } }`.
- **Mutating requests** pass a same-origin check (`app.ts`). Requests from another origin need `APP_ORIGIN`.

## Database

- **Engine:** with no `DATABASE_URL`, the API uses PGlite in `apps/api/.data/pglite`. Migrations in `apps/api/drizzle/` run automatically on start, and seeding is idempotent.
- **Schema changes:** edit `src/db/schema.ts`, run `db:generate`, then read the generated SQL and commit it together with `drizzle/meta/*`. A change to a TypeScript-only `$type<>()` needs no migration.
- **Gotcha:** `0003_learning_format.sql` was written by hand and has no `meta/0003_snapshot.json`. The next `db:generate` may try to add `learning_plans.learning_format` again. Remove that statement from the generated SQL.

## Web conventions (`apps/web/src`)

- **UI primitives** come from `components/ui.tsx`: `Button`, `Card`, `PageHeader`, `Section`, `Field`/`Input`/`Select`, `Pill`, `Modal`, `Drawer`, `EmptyState`, `ErrorState`, `Loading`, and others. Use them before writing new markup.
- **Data:**
  - calls go through `api` in `lib/api.ts`, which uses relative `/api` URLs with cookies;
  - reads use `useQuery`;
  - writes use `useAction(fn, [queryKeys to invalidate])` from `lib/hooks.ts`.
- **Shared types** are in `lib/types.ts`.
- **Theme** ("Pilot") is defined in `index.css`:
  - use the semantic Tailwind colors (`bg-canvas`, `bg-surface`, `text-ink`, `text-muted`, `border-line`, `bg-primary`, `text-primary-ink`, …), never raw hex, so dark mode works;
  - dark mode is set by `data-theme` on `<html>`;
  - `DESIGN.md` is the original style reference, but `index.css` decides the current look.
- **Forms** use react-hook-form with Zod. If a `<select>`'s options arrive asynchronously, call `setValue(name, getValues(name))` once they have loaded. Otherwise the browser shows the first option while the form still submits the default value. See `pages/InterviewNew.tsx`.
- **Accessibility:** E2E tests find elements by role and accessible name, so give interactive elements and regions real labels. Renaming a visible label can break tests; search `e2e/tests` for it first.
- **Recordings and per-browser defaults:** interview recordings stay in the browser (IndexedDB, `lib/recordings.ts`) and are never uploaded. Only answer text goes to the API.

## E2E tests

- **Isolation:**
  - `e2e/playwright.config.ts` starts its own mock AI and job-data server (`e2e/mock-server.mjs`, :4199), the API (:4100) and Vite (:5174);
  - each run uses its own PGlite folder `apps/api/.data/e2e-<runId>`;
  - it never touches the dev database, so it can run while `npm run dev` is up.
- **Browser:** it uses the locally installed Chrome. To use the bundled Chromium, run `npx playwright install chromium` and set `PW_CHANNEL=`.
- **Helpers** in `e2e/tests/helpers.ts`: `signUp(page, { sample: true, open })`, `api()`, `demoAiJobId()`, `finishInterview()`, `trackErrors()`.
- **The mock AI** answers by matching phrases in the system prompt, such as "You are a fair, professional interviewer". If you change a workflow's system prompt, update `mock-server.mjs` too.
- **Known flaky on Windows:** "video can keep the camera preview without recording" in `07-media-interviews.spec.ts` fails with Chrome's fake camera on Windows. The app code is not the cause.

## Trying the app without touching dev data

To click through the app with mock AI on a throwaway database, start three processes:

```bash
MOCK_PORT=4399 node e2e/mock-server.mjs
# in apps/api:
PORT=4300 DATABASE_URL= PGLITE_DATA_DIR=<temp dir> APP_SECRET=x AI_PROVIDER=openai-compatible AI_API_KEY=mock \
  AI_BASE_URL=http://localhost:4399/v1 AI_MODEL=mock-model CERT_TRENDS_BASE_URL=http://localhost:4399/data \
  APP_ORIGIN=http://localhost:5180 npx tsx src/server.ts
# in apps/web:
API_URL=http://localhost:4300 npx vite --port 5180 --strictPort
```

Then sign up, and either click "Load sample profile" on `/welcome` or `POST /api/profile/sample`.

## Environment notes

- **Platform:** development happens on Windows. Git Bash and PowerShell are both available.
- **Line endings:** Git prints LF→CRLF warnings on every diff. They are harmless.
- **Secrets:** never commit `apps/api/.env` or `apps/api/.data/` (including `app-secret`). Both are gitignored.
- **Git workflow:** work on a feature branch and open a PR into `main`.

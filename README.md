# Agentic Support Orchestrator

Agentic Support Orchestrator is a multi-tenant customer-support operations platform. The Phase 2 working tree adds a real Supabase-authenticated customer support portal, a staff case inbox, and minimal tenant membership administration on top of the reviewed Phase 1 foundation.

Refund handling remains a future workflow. Phase 2 only records a customer-reported category and supports manual triage; it does not classify with AI, authorize or execute refunds, call providers, create jobs, or simulate external integrations. The locked product and architecture contract is indexed at [docs/phase-0/README.md](docs/phase-0/README.md).

## Prerequisites

- Node.js 24.18.0 and npm 11.8.0 (`.nvmrc` and `.node-version` are committed)
- Docker Desktop or another Docker-compatible runtime
- At least 7 GB of memory available to the local Supabase stack
- Playwright's pinned browsers for cross-browser verification

The Supabase CLI, TypeScript, Vitest, Playwright, and axe are exact development dependencies. No global Supabase installation is required.

## Installation

```bash
nvm use
npm ci
cp .env.example .env.local
npx playwright install chromium firefox webkit
```

`.env.local` is ignored. Never commit local Supabase credentials, fixture passwords, access tokens, cookies, or production secrets.

## Environment variables

| Variable                                   | Exposure            | Purpose                                                                                                                                                                                |
| ------------------------------------------ | ------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `APP_ENV`, `NEXT_PUBLIC_APP_ENV`           | Server/public label | Must describe the same environment.                                                                                                                                                    |
| `APP_ORIGIN`                               | Server              | Canonical origin used by redirects and write-origin enforcement.                                                                                                                       |
| `APP_VERSION`, `APP_REVISION`              | Server              | Safe build metadata returned by health routes.                                                                                                                                         |
| `LOG_LEVEL`                                | Server              | Structured-log level; sensitive values remain redacted.                                                                                                                                |
| `NEXT_PUBLIC_SUPABASE_URL`                 | Browser-safe        | Supabase project/API URL.                                                                                                                                                              |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY`            | Browser-safe        | Publishable/anon key; authorization still depends on RLS.                                                                                                                              |
| `SUPABASE_SERVICE_ROLE_KEY`                | Server secret       | Narrowly used by membership invitation administration. Never expose it to browser modules or ordinary case paths.                                                                      |
| `HOSTNAME`, `PORT`                         | Web server          | Web bind address and port.                                                                                                                                                             |
| `WORKER_HEALTH_HOST`, `WORKER_HEALTH_PORT` | Worker              | Internal health-server bind address and port.                                                                                                                                          |
| `WORKER_SHUTDOWN_TIMEOUT_MS`               | Worker              | Graceful shutdown deadline.                                                                                                                                                            |
| `PHASE2_FIXTURE_PASSWORD`                  | Test process only   | Disposable local/CI identity password; must be 8+ characters with an uppercase letter, number, and special character; keep it random, unprinted, uncommitted, and remove it after use. |

For local development, `npm run dev:web` reads `.env.local`. If the three Supabase values are absent, it obtains the local URL and keys from the running CLI without printing them.

## Local Supabase and authentication

Start the stack before the web app:

```bash
npm run db:start
npm run db:verify
npm run dev:web
```

The local configuration enables email/password sign-in, recovery and invitation emails, and TOTP enrollment/challenge. Production Supabase configuration must use the deployed application origin and allow these application redirects:

- `/auth/callback`
- `/auth/accept-invite`
- `/auth/reset-password`
- tenant staff destinations supplied through the internal `next` parameter

Passwords must contain at least 8 characters, including an uppercase letter, a number, and a special character. They go directly from the browser to Supabase. Ordinary application requests use the server session client and RLS. The service-role client is isolated to the administrator invitation module.

Useful database commands:

```bash
npm run db:start   # start local Supabase
npm run db:reset   # destructively rebuild only the local database
npm run db:verify  # clean reset, DB lint, migration list, pgvector check
npm run db:types   # regenerate the checked-in public database contract
npm run db:stop
```

Schema and policy changes are committed as immutable SQL migrations. Phase 2 migrations add identity profiles, tenants, memberships, customer accounts, cases, messages, information requests, audit events, idempotency keys, rate-limit records, RLS policies, grants, and atomic command RPCs. Composite tenant foreign keys, forced RLS, role checks, AAL2 checks, optimistic state versions, append-only audit triggers, and transaction-scoped audit writes protect the trust boundaries.

## Fictional local fixtures

Fixtures create disposable `@fixtures.example.test` users only. Generate one process-only password and run fixture/security commands in the same process without printing it:

```bash
node -e 'const {randomBytes}=require("node:crypto");const {spawnSync}=require("node:child_process");const password=`Aa1!${randomBytes(32).toString("base64url")}`;const env={...process.env,PHASE2_FIXTURE_PASSWORD:password};for(const script of ["fixtures:phase2","test:security"]){const result=spawnSync("npm",["run",script],{env,stdio:"inherit"});if(result.status!==0)process.exit(result.status??1)}'
```

The deterministic identities cover two tenants, two Northstar workflow customers, a dedicated Northstar recovery customer, a Harbor customer, two Northstar agents, an approver, an administrator, and an inactive agent. They are local/CI evidence—not production users or external integrations. Rerunning `fixtures:phase2` deletes and recreates only fixture-domain Auth users and Phase 2 fixture rows.

## Roles and permissions

| Role          | Phase 2 capability                                                                                                                                                                                     |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Customer      | Read only their tenant/customer case data; create drafts or submitted cases; edit/cancel eligible cases; send customer-visible messages; answer information requests.                                  |
| Agent         | With active membership and AAL2, read the tenant queue, claim unassigned submitted cases, add customer messages/internal notes, request information, and close a case with a manual no-action outcome. |
| Approver      | No inherited agent or case access in Phase 2. Reserved for later controlled workflows.                                                                                                                 |
| Administrator | With AAL2, list tenant memberships, invite customer/agent memberships, and disable eligible memberships. Does not inherit customer case or case-audit access.                                          |
| Service role  | Auth invitation administration only. Ordinary case-table grants remain revoked.                                                                                                                        |

Disabled membership revokes current Auth sessions in the same transaction. Staff case access requires both a live session and AAL2. User-editable metadata never grants roles or tenant access.

## Local development

Run web and worker together:

```bash
npm run dev
```

Or independently:

```bash
npm run dev:web
npm run dev:worker
```

The web app is at `http://127.0.0.1:3000`. The worker exposes only its internal health server at `http://127.0.0.1:8081`.

| Service | Liveness               | Readiness               |
| ------- | ---------------------- | ----------------------- |
| Web     | `GET /api/health/live` | `GET /api/health/ready` |
| Worker  | `GET /health/live`     | `GET /health/ready`     |

## Verification

Run the deterministic source gates:

```bash
npm ci
npm audit --audit-level=moderate
npm run format:check
npm run lint
npm run typecheck
npm run test
npm run build
npm run verify
```

With Docker and local Supabase running, execute the Phase 2 gates:

```bash
npm run db:verify
npm run db:types
# Confirm regeneration made no diff:
git diff --exit-code -- apps/web/src/types/database.generated.ts

# Seed and test with one runtime-only password as shown above.
npm run fixtures:phase2
npm run test:security
npm run test:e2e

npm run docker:build
npm run db:stop
```

`test:security` covers authentication, TOTP/AAL2, revoked sessions, role and tenant isolation, ownership, idempotency, stale versions, concurrent claims, rate limits, internal-message separation, audit immutability, audit rollback, composite tenant constraints, and forbidden future workflow states. Playwright runs the complete Chromium customer/staff workflow plus Chromium mobile, Firefox, WebKit, axe, keyboard, overflow, controlled-error, and API-boundary checks with zero retries.

## Docker

Build the pinned, multi-stage, non-root images:

```bash
npm run docker:build
```

`NEXT_PUBLIC_*` values are embedded into the browser bundle, so a deployable web image must receive the production public URL/key as build arguments. The same values, plus the server-only service key, must be supplied to the runtime:

```bash
docker build --file apps/web/Dockerfile --tag aso-web:phase-2 \
  --build-arg NEXT_PUBLIC_SUPABASE_URL=https://your-project.supabase.co \
  --build-arg NEXT_PUBLIC_SUPABASE_ANON_KEY=your-publishable-key .

docker run --rm -p 3000:3000 \
  -e NEXT_PUBLIC_SUPABASE_URL=https://your-project.supabase.co \
  -e NEXT_PUBLIC_SUPABASE_ANON_KEY=your-publishable-key \
  -e SUPABASE_SERVICE_ROLE_KEY=your-server-secret \
  aso-web:phase-2

docker run --rm -p 8081:8081 aso-worker:phase-2
```

The web health check uses `/api/health/ready`; the worker uses `/health/ready`. Both images use `SIGTERM`; the worker stops readiness before closing its server.

## Repository structure

```text
apps/
  web/                  Next.js help center, auth, customer, staff and admin UI/API
  worker/               Independent Node.js worker and health server
packages/
  config/               Shared strict environment contracts
  logging/              Shared structured logging and redaction
supabase/
  migrations/           Immutable schema, RLS and command migrations
docs/
  phase-0/              Locked product and architecture contract
  phase-1/              Reviewed foundation evidence
  phase-2/              Local Phase 2 completion and browser evidence
scripts/                Local runtime, fixture, type and database verification helpers
tests/e2e/              Chromium, Firefox and WebKit behavior/security coverage
```

# Agentic Support Orchestrator

Agentic Support Orchestrator is a multi-tenant customer-support operations platform. Its primary customer experience is a governed conversational support agent: customers ask naturally, the agent gathers only relevant context, and the platform creates or updates a durable case behind the conversation when tracking or human work is needed. `My cases` remains the persistent history and follow-up surface.

Refund handling is the first complete controlled workflow, not the entire product. The agent may classify intent, retrieve allowlisted evidence, explain next steps, and recommend a refund, but it cannot authorize or execute one. Consequential actions require deterministic policy, independent human approval, exact non-model execution, and an audit trail. Other topics remain guidance, intake, or human routing until their workflow contracts are approved.

The active customer-experience contract is [docs/phase-2/product-direction.md](docs/phase-2/product-direction.md). The locked product and architecture contract remains indexed at [docs/phase-0/README.md](docs/phase-0/README.md).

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

| Variable                                   | Exposure            | Purpose                                                                                                                                              |
| ------------------------------------------ | ------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| `APP_ENV`, `NEXT_PUBLIC_APP_ENV`           | Server/public label | Must describe the same environment.                                                                                                                  |
| `APP_ORIGIN`                               | Server              | Canonical origin used by redirects and write-origin enforcement.                                                                                     |
| `APP_VERSION`, `APP_REVISION`              | Server              | Safe build metadata returned by health routes.                                                                                                       |
| `LOG_LEVEL`                                | Server              | Structured-log level; sensitive values remain redacted.                                                                                              |
| `NEXT_PUBLIC_SUPABASE_URL`                 | Browser-safe        | Supabase project/API URL.                                                                                                                            |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY`            | Browser-safe        | Publishable/anon key; authorization still depends on RLS.                                                                                            |
| `SUPABASE_SERVICE_ROLE_KEY`                | Server secret       | Narrowly used by membership invitation administration. Never expose it to browser modules or ordinary case paths.                                    |
| `HOSTNAME`, `PORT`                         | Web server          | Web bind address and port.                                                                                                                           |
| `WORKER_HEALTH_HOST`, `WORKER_HEALTH_PORT` | Worker              | Internal health-server bind address and port.                                                                                                        |
| `WORKER_SHUTDOWN_TIMEOUT_MS`               | Worker              | Graceful shutdown deadline.                                                                                                                          |
| `PHASE2_FIXTURE_PASSWORD`                  | Local/CI secret     | Persistent ignored local fixture password, or disposable CI password. Configure locally with `npm run fixtures:configure`; never commit or print it. |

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
npm run db:verify  # non-destructive DB lint, exact migration parity, pgvector check
npm run db:types   # regenerate the checked-in public database contract
npm run db:stop
```

Clean migration verification runs only in an isolated CI job through `npm run db:verify:clean`.
That command fails closed outside CI so a routine verification cannot reset a developer's data.

Schema and policy changes are committed as immutable SQL migrations. Phase 2 migrations add identity profiles, tenants, memberships, customer accounts, cases, messages, information requests, audit events, idempotency keys, rate-limit records, RLS policies, grants, and atomic command RPCs. Composite tenant foreign keys, forced RLS, role checks, AAL2 checks, optimistic state versions, append-only audit triggers, and transaction-scoped audit writes protect the trust boundaries.

## Fictional local fixtures

Fixtures create fictional local identities only. Stable demo accounts use `@fixtures.example.test`; repeated fixture and browser-test setup preserves those Auth identities, sessions, memberships, and passwords. Disposable browser and security automation identities use the isolated `@browser.fixtures.example.test` and `@security.fixtures.example.test` domains and are recreated to keep password, MFA, revocation, and invitation tests deterministic.

Configure one private local password interactively; the command stores it with owner-only permissions in ignored `.env.local` and immediately seeds all local identities with that same value:

```bash
npm run fixtures:configure
```

Subsequent local fixture, security, and browser commands reuse `.env.local`. They fail closed if the file is missing or a shell value attempts to rotate the password. Stable fixture users are checked against the stored password with a parameterized local PostgreSQL comparison; only mismatched hashes are reconciled through the server-only Supabase Admin API. User IDs, memberships, cases, conversations, and already-valid sessions remain unchanged. Both reconciliation entry points reject non-loopback Supabase and PostgreSQL URLs, so this local fixture mechanism cannot target staging or production. CI remains able to inject a disposable runtime-only password when `CI=true`.

Normal `npm run dev` performs the same non-destructive authentication preflight before starting the web and worker processes. It repairs password drift automatically and fails with an actionable message if stable fixtures are missing or local Supabase is unavailable. The preflight never prints passwords, hashes, API keys, database URLs, sessions, or tokens.

Automated browser and security checks must enroll MFA only on their disposable `@browser.fixtures.example.test` and `@security.fixtures.example.test` users. If a stable local demo user was enrolled by a test or its authenticator is no longer available, reset only that fixture's factors and sign in again to scan the new QR code:

```bash
npm run fixtures:mfa:reset -- northstar.agent@fixtures.example.test
```

The reset command accepts only an identity from the stable fixture catalog and only the loopback Supabase stack. It logs out that local identity, does not change its password, membership, cases, or conversations, and cannot target a hosted environment. Production MFA recovery is administrator-controlled; it must never expose a self-service factor bypass to an AAL1 session.

The deterministic identities cover two tenants, two Northstar workflow customers, a dedicated Northstar recovery customer, a Harbor customer, two Northstar agents, an approver, an administrator, and an inactive agent. They are local/CI evidence—not production users or external integrations. Rerunning `fixtures:phase2` resets only browser/security automation workflow data and disposable automation identities; stable demo sessions, cases, conversations, and audit history are preserved.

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

Local startup enables the durable pg-boss consumer with the visibly labelled fixture support-agent
and commerce providers. Explicit values in `.env.local` still override these local defaults. A
worker started with job processing disabled remains live for diagnostics but reports unavailable on
its readiness endpoint so queued conversations cannot be mistaken for a healthy agent path.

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

# Configure once locally, then all commands reuse the ignored password.
npm run fixtures:configure
npm run fixtures:phase2
npm run test:fixture-auth
npm run test:fixture-mfa-reset
npm run test:fixture-sessions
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

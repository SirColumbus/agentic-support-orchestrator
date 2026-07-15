# Agentic Support Orchestrator

Agentic Support Orchestrator is a multi-tenant customer-support operations platform. The repository currently contains the Phase 1 reproducible engineering foundation: separate web and worker processes, validated configuration, structured redacted logging, local Supabase migrations, production Dockerfiles, and CI.

Refund handling remains the first planned production workflow, but no support workflow, authentication flow, AI integration, provider adapter, portal, or operations dashboard is implemented in Phase 1. The approved architecture contract is indexed at [docs/phase-0/README.md](docs/phase-0/README.md).

## Prerequisites

- Node.js 24.18.0 and npm 11.8.0 (`.nvmrc` and `.node-version` are committed)
- Docker Desktop or another Docker-compatible runtime
- At least 7 GB of memory available to the local Supabase stack

The Supabase CLI is installed as an exact development dependency; no separate global install is required.

## Installation

```bash
nvm use
npm ci
cp .env.example .env.local
```

`.env.local` is ignored. Phase 1 variables are non-secret runtime/build settings only; do not add real credentials to the example file or repository.

## Local development

Start the web and worker processes together:

```bash
npm run dev
```

Or run them independently:

```bash
npm run dev:web
npm run dev:worker
```

The web app is available at `http://127.0.0.1:3000`. The worker has no product API; its internal health server defaults to `http://127.0.0.1:8081`.

| Service | Liveness               | Readiness               |
| ------- | ---------------------- | ----------------------- |
| Web     | `GET /api/health/live` | `GET /api/health/ready` |
| Worker  | `GET /health/live`     | `GET /health/ready`     |

Health responses contain only service status, application version, and revision.

## Supabase database

Docker must be running. The reset and verification commands destroy and rebuild the local database only.

```bash
npm run db:start
npm run db:reset
npm run db:verify
npm run db:stop
```

`db:verify` applies all committed migrations to a clean local database, runs the Supabase database linter, lists migration state, and verifies that pgvector exists. Schema changes must be made through new immutable files in `supabase/migrations`; dashboard-only schema changes are forbidden.

## Verification

```bash
npm run format:check
npm run lint
npm run typecheck
npm run test
npm run build
npm run verify
```

`npm run verify` covers formatting, linting, strict type checking, deterministic tests, and both application builds. Database and Docker checks remain explicit because they require Docker:

```bash
npm run db:start
npm run db:verify
npm run db:stop
npm run docker:build
```

## Docker

Build both pinned, multi-stage, non-root production images:

```bash
npm run docker:build
```

Run them independently using their safe production defaults:

```bash
docker run --rm -p 3000:3000 aso-web:phase-1
docker run --rm -p 8081:8081 aso-worker:phase-1
```

The web image health check uses `/api/health/ready`; the worker image uses `/health/ready`. Both images receive `SIGTERM`, and the worker stops accepting readiness traffic before closing its health server.

## Repository structure

```text
apps/
  web/                  Next.js identification page and web health API
  worker/               Independent Node.js worker and health server
packages/
  config/               Shared Zod startup configuration contracts
  logging/              Shared Pino logger, redaction, and correlation support
supabase/
  migrations/           Immutable SQL migrations
docs/
  phase-0/              Approved product and architecture contract
  phase-1/              Phase completion evidence
scripts/                Local development and database verification helpers
```

The two shared packages exist because both runtime applications use them. No future-feature package or Phase 2 product behavior is present.

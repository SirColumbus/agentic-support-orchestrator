# Tool and dependency audit

## Audit scope and status

The repository has no package manifest, lockfile, application code, container file, or installed project dependency in Phase 0. Therefore the exhaustive audit of **current dependencies is: none**.

The tables below are the admission decision for the shared platform foundation and refund Vertical Slice 1. `KEEP` means approved to add in Phase 1 with an exact lockfile-pinned version after compatibility/security/license checks. It does not mean the dependency has been installed in Phase 0. `DEFER` means the boundary is fixed but no implementation/package may be added until its named gate. `REJECT` means it must not be introduced without a superseding ADR and updated tests.

Any dependency not in this audit is rejected by default until this document is updated. Transitive dependencies are reviewed through the lockfile, provenance/license/security scan, and production bundle/container inventory rather than treated as invisible.

## Kept runtime and application choices

| Tool/package | Status | Why it is kept | Boundary / admission check |
|---|---|---|---|
| Node.js 24 LTS | `KEEP` | Current LTS as of this baseline; one runtime for web and worker | Pin major/minor Docker digest; upgrade only after build/test/provider compatibility. [Node recommends production use of LTS lines.](https://nodejs.org/en/about/previous-releases) |
| npm + npm workspaces | `KEEP` | Bundled, sufficient for one repo with web/shared/worker packages; avoids another package-manager bootstrap | Committed lockfile; `npm ci`; install scripts reviewed/disabled where feasible |
| TypeScript strict | `KEEP` | Shared domain types, exhaustive state unions, generated DB types, safer gateways | `strict`, no `any` escape without justification, typecheck all workspaces |
| Next.js App Router | `KEEP` | One framework for customer portal, operations console, SSR protection, and HTTP Route Handlers | Web only; no provider SDK/policy in UI; exact stable version pinned. [Official App Router docs.](https://nextjs.org/docs/app) |
| React / React DOM | `KEEP` | Next.js peer runtime for the two web experiences | Versions follow supported Next.js peer range; accessible server-first components |
| `server-only` | `KEEP` | Build-time guard against importing server secret/client modules into browser code | Required on service-role and server env clients; bundle inspection test |
| `@supabase/supabase-js` | `KEEP` | Typed Auth/data/storage client and user-JWT RLS path | Separate browser/server/admin factories; service role never in shared/browser module |
| `@supabase/ssr` | `KEEP` | Supported cookie/session integration for protected Next.js server paths | Server verifies current user; auth redirect/refresh regression suite |
| Zod | `KEEP` | Runtime validation for HTTP, env, provider, job, AI, and form boundaries with TypeScript inference | Schemas live at boundaries; domain invariants remain domain types/DB constraints. [Zod is TypeScript-first and requires strict mode.](https://zod.dev/) |
| `pg` | `KEEP` | Narrow parameterized PostgreSQL access for worker transactions, pg-boss integration, and SQL features not exposed by user Supabase client | Worker/release roles only; repository modules; no string-built SQL |
| pgvector extension | `KEEP` | Tenant/version-filtered knowledge retrieval in existing PostgreSQL; no second vector datastore | Managed migration/version; exact search for baseline, HNSW only after recall/scale proof. [pgvector supports exact and approximate indexes.](https://github.com/pgvector/pgvector) |
| `pg-boss` | `KEEP` | Durable PostgreSQL-backed AI and controlled-action jobs, atomic enqueue with domain transaction, retries/dead letters without Redis | IDs-only workflow schemas, private DB role, pinned schema version, migration/recovery/concurrency tests. [pg-boss uses PostgreSQL `SKIP LOCKED` and supports transactional job creation.](https://timgit.github.io/pg-boss/) |
| `@langchain/langgraph` | `KEEP` | Explicit resumable nodes for the AI recommendation workflow | AI workflow only; never case/action authority or direct provider execution. [LangGraph provides durable execution and human-in-the-loop primitives.](https://docs.langchain.com/oss/javascript/langgraph/overview) |
| `@langchain/core` | `KEEP` | Required peer interfaces for LangGraph without adopting high-level agent abstractions | Keep imports inside `ai/`; no LangChain provider coupling in domain |
| `@anthropic-ai/sdk` | `KEEP` | Supported Claude API transport for initial `ModelGateway` adapter | Adapter-only; no client tools in v1; model ID configurable/pinned; local schema validation. [Anthropic states the model emits tool requests and application code executes them.](https://platform.claude.com/docs/en/agents-and-tools/tool-use/how-tool-use-works) |
| `voyageai` | `KEEP` | Supported TypeScript embedding client for the `EmbeddingGateway` | Adapter-only; `voyage-4`, 1024 dimensions baseline; record model/version; re-embed on model change. [Official embedding docs.](https://docs.voyageai.com/docs/embeddings) |
| `@js-temporal/polyfill` | `KEEP` | Exact tenant-timezone/calendar calculations are safer than hand-written `Date` arithmetic | Isolate behind domain `Clock`/calendar adapter; remove only after native-runtime equivalence tests |
| React Hook Form | `KEEP` | Predictable accessible client form state for auth/intake/evidence flows while server remains authoritative | Zod boundary; no policy logic; verify loading/error/disabled and screen-reader behavior |
| Pino | `KEEP` | Structured high-throughput server logs with field redaction | Allowlisted event schemas, recursive redaction, canary scan; no raw object/error serialization |
| OpenTelemetry API + Node SDK | `KEEP` | Vendor-neutral request/job/provider traces and metrics | Server-side traces/metrics only initially; logs stay Pino because OTel JS logs are not stable. [OTel JS marks traces/metrics stable and logs development.](https://opentelemetry.io/docs/languages/js/) |

## Kept development, test, and delivery choices

| Tool/package | Status | Why it is kept | Boundary / admission check |
|---|---|---|---|
| Supabase CLI (`supabase` dev dependency) | `KEEP` | Local Auth/Postgres stack, SQL migrations, generated types, RLS/migration CI | Stable pinned CLI; local stack bound to localhost; no dashboard-only changes. [Official CLI uses Docker and supports migrations.](https://supabase.com/docs/guides/local-development/cli/getting-started) |
| Docker + Docker Compose | `KEEP` | Clean-checkout parity and separate local web/worker services | Multi-stage non-root images, pinned bases, health checks, secret-free layers; clean build gate |
| Railway | `KEEP` | Locked deployment target for separate web/worker Docker services | Config-as-code, scoped variables, readiness and rollback evidence. [Railway maps Docker services to separate Railway services.](https://docs.railway.com/guides/docker-compose) |
| `tsx` | `KEEP` dev-only | Fast local TypeScript worker/scripts without becoming production runtime | Production worker is compiled; no `tsx` in final runtime image |
| ESLint + `typescript-eslint` + `eslint-plugin-jsx-a11y` | `KEEP` dev-only | Type-aware correctness, boundary restrictions, and accessibility linting | Zero-warning CI; custom restricted-import rules for env/SDK/layers |
| Prettier | `KEEP` dev-only | Deterministic formatting and lower review noise | CI check only; does not replace lint/type/test |
| Vitest + V8 coverage | `KEEP` dev-only | Fast TypeScript unit/property/contract tests for domain, gateway, and transitions | Deterministic CI `run`, no retries/skips; mutation/property tests for policy/state |
| Testing Library + `user-event` + `jest-dom` | `KEEP` dev-only | User-observable component/form/accessibility behavior rather than implementation details | Accessible-role queries; no shallow-snapshot-as-behavior claims |
| Playwright | `KEEP` dev-only | Cross-browser E2E, auth, tenant isolation, responsive/accessibility flows with trace evidence | Chromium required per PR; Firefox/WebKit required before release; zero retries-to-green. [Playwright provides auto-waiting and isolated browser contexts.](https://playwright.dev/docs/actionability) |
| `@axe-core/playwright` | `KEEP` dev-only | Automated accessibility checks within real core flows | Complements, never replaces, keyboard/screen-reader/manual checks |
| GitHub Actions + dependency update/security scanning | `KEEP` | Clean-checkout gate, evidence artifacts, migration/build/test/container audit | Actions pinned to commit SHA; least permissions; untrusted PR secrets withheld |

## Deferred choices

These do not change the application structure because a named gateway/standard already fixes the boundary. The relevant feature remains disabled or visibly non-real until its gate passes.

| Candidate | Status | Why deferred | Decision gate and safe behavior meanwhile |
|---|---|---|---|
| Concrete commerce/refund provider and SDK | `DEFER` | No provider was specified; choosing one now would invent a business integration | Select before integration implementation based on sandbox, idempotency, reconciliation, webhooks, tenant mapping, DPA/cost. Only `FixtureCommerceGateway`/explicit sandbox labels before then; no real-integration claim. |
| Notification provider/SDK | `DEFER` | Provider, channel, deliverability, region, and cost are not specified | Select before external notification slice; in-app timeline is source of truth and fixture notifications are labelled. |
| Attachment object store and malware scanner | `DEFER` | Evidence storage/scanning vendor and residency are not selected | Upload feature stays disabled in real environments until storage, quarantine, scan, deletion, DPA, and failure contract pass. Adapter boundary is fixed. |
| Exact Claude model ID | `DEFER` | Model quality/cost changes; architecture is provider/model-neutral | Pin a stable Claude model only after AI eval/cost run. Manual workflow works with AI disabled. |
| Observability backend (Grafana/Datadog/etc.) | `DEFER` | Exporter destination and cost/DPA depend on environment | Keep OTel interface and local redacted sink; production gate requires canary-redaction proof and retention/cost approval. |
| Error tracking service (for example Sentry) | `DEFER` | OTel may be sufficient; raw exception capture can leak customer content | Add only after field allowlist, scrubbing, sampling, DPA, retention, and canary test. |
| LangSmith | `DEFER` | Useful for graph/model debugging but introduces sensitive trace/cost surface and is not needed for correctness | Local eval records and redacted OTel first; require tenant consent/DPA/redaction and explicit non-production trial. |
| Feature-flag service | `DEFER` | DB configuration and deployment flags are enough initially | Add only when independent targeting/rollout need is proven; no flag may bypass auth/policy. |
| Product analytics | `DEFER` | Event schema/consent/DPA not defined; risk of customer-data leakage | Use aggregate operational metrics only; select after privacy review. |
| UI component kit / Tailwind CSS | `DEFER` | Visual system is not part of Phase 0; Next/CSS Modules are sufficient foundation | Decide in UI implementation phase using accessibility/bundle/design needs; does not affect backend structure. |
| Internationalization framework | `DEFER` | Initial locales/content governance not specified | Keep user-facing strings centralized and reason codes stable; select before a second locale. |
| Approximate pgvector HNSW index | `DEFER` | Small initial knowledge corpus can use exact search with perfect recall; approximate search trades recall for speed | Add only from measured p95/recall benchmark with tenant-filter behavior and migration evidence. |

## Rejected choices

| Candidate | Status | Why rejected for this architecture |
|---|---|---|
| Prisma, Drizzle, Kysely, or another ORM/query builder | `REJECT` initial | Supabase user-JWT/RLS access, generated types, reviewed SQL migrations, and narrow parameterized worker queries are sufficient. Adding an ORM creates a second migration/type model and makes RLS/privileged connection behavior easier to misunderstand. Reconsider only with measured query-maintenance evidence. |
| Auth.js, Clerk, Auth0, custom password auth | `REJECT` | Supabase Auth is locked; a second identity/session authority adds attack and support surface. |
| Redis + BullMQ | `REJECT` | pg-boss supplies durable PostgreSQL jobs and atomic enqueue without another datastore. |
| Temporal, Inngest, Trigger.dev, or managed workflow engine | `REJECT` initial | LangGraph handles advisory AI progression and pg-boss handles jobs; domain state machines are explicit. A third orchestrator adds cost/operational/state duplication. |
| High-level LangChain agents/prebuilt autonomous agent | `REJECT` | The platform needs deterministic workflow authority and controlled action execution, not an autonomous credentialed tool loop. |
| Model tools that mutate case/action/provider data directly | `REJECT` | Violates deterministic workflow authorization, provider-credential isolation, and separation-of-duty contracts. Future model-recommended actions still enter normal authorized commands. |
| Direct Anthropic/Voyage SDK imports outside adapters | `REJECT` | Breaks provider-neutral gateways, testability, data-control review, and model migration. |
| Pinecone, Weaviate, Elasticsearch vector store | `REJECT` initial | pgvector meets the planned scale and keeps tenant/RLS/data operations in PostgreSQL. |
| OpenAI SDK/model in initial implementation | `REJECT` initial provider | Claude is the locked initial model behind `ModelGateway`; another provider is unnecessary until an evaluated fallback need exists. |
| GraphQL or tRPC | `REJECT` initial | Route Handlers plus typed schemas cover limited commands/queries; another API protocol/codegen layer is unjustified. |
| Microservices, Kafka, service mesh | `REJECT` | Two-process modular monolith plus PostgreSQL job queue meets isolation/reliability needs with far lower operational complexity. |
| Vercel/serverless split deployment | `REJECT` | Railway Docker web/worker deployment is locked and supports long-running workers. |
| Axios | `REJECT` | Node/Next standard `fetch` plus small gateway timeout/error wrappers is sufficient. |
| `uuid` package | `REJECT` | Runtime `crypto.randomUUID()` is sufficient. |
| `dotenv` in production | `REJECT` | Railway injects env and validated modules parse it; local tooling can use supported env-file mechanisms. |
| Redux/global client store | `REJECT` initial | Server-first data and local form/UI state are sufficient; domain/server state must not be duplicated client-side. |
| Jest | `REJECT` | Vitest is the selected unit/contract runner; two runners duplicate configuration. |
| Puppeteer/Cypress | `REJECT` initial | Playwright is selected for cross-browser E2E; overlapping runners create cost and inconsistent evidence. |
| Runtime auto-migrations/dashboard-only schema changes | `REJECT` | Production runtime has no DDL; every migration must be versioned, reviewed, tested, and evidenced. |
| Raw customer/model/provider payload logging | `REJECT` | Violates the data and logging contract regardless of debug convenience. |
| Generic workflow/plugin/marketplace framework | `REJECT` in Phase 0 | Real variation from a second workflow is not known. Use explicit compiled workflow modules and extract only proven shared mechanics. |

## Dependency admission checklist

Before the first or any later install:

1. Confirm it appears as `KEEP`, exact package name/purpose match, and no standard-library/already-kept tool suffices.
2. Pin exact direct versions and commit the lockfile; do not use pre-release versions without ADR.
3. Review license, maintainer/provenance, release cadence, known advisories, install scripts, transitive count, bundle/runtime footprint, Node compatibility, and data/network behavior.
4. Add boundary and failure tests, environment documentation, cost/licensing impact, and removal/migration plan.
5. Record generated schemas/migrations and prevent runtime DDL.
6. Re-run clean install, audit, typecheck, lint, tests, build, Docker, secret scan, and software inventory.

## Cost posture

Phase 0 changes recurring cost by **$0** because nothing is provisioned or installed. Before any paid service is enabled, the phase evidence must record unit pricing, expected low/target/high usage, hard budget/alert, retention/egress costs, and degraded/off switch. AI and embeddings always have per-tenant usage ceilings and cannot block the manual support workflow.

# Architecture, integration boundaries, threat model, and data classification

## Architecture style

One TypeScript repository implements a modular monolith with two independently deployed processes:

- **Web service:** Next.js customer portal, operations console, Route Handlers, server-side authorization/orchestration, and authenticated webhooks.
- **Worker service:** pg-boss consumers for AI recommendations, controlled actions, reconciliation, notifications, retention, and operational jobs. Refund execution is the first controlled action. LangGraph is used only for the AI recommendation graph; domain workflow and action authority remain deterministic code.

Both are built as pinned, non-root Docker images and deployed as separate Railway services from the same commit. Supabase provides managed Auth, PostgreSQL, RLS, and pgvector. This minimizes distributed-system surface while keeping public HTTP and privileged background credentials/processes separate.

The repository has two explicit architectural regions:

- `platform/*`: workflow-neutral case intake, authorized customer context, knowledge retrieval, policy envelopes, approval controls, action-job controls, escalation, audit, identity, and observability.
- `workflows/refunds/*`: refund intent/evidence, eligibility, amount/reservation, refund approval conditions, refund states, and `CommerceGateway.refund` behavior.

`case.workflow_type` is a compiled discriminated union, initially `UNCLASSIFIED | REFUND`. `UNCLASSIFIED` permits intake, information requests, escalation, and resolution through manual support but cannot create/execute an action. Adding a future automated type requires an explicit module, migration, authorization rows, states, integrations, threats, and tests. There is no runtime plugin loader, universal tool registry, or generic workflow DSL in this phase.

## System context

```mermaid
flowchart LR
    Customer["Customer"] -->|HTTPS| Web["Web service\nCustomer portal + operations console + API"]
    Staff["Agent / Approver / Administrator"] -->|HTTPS + MFA| Web
    Web -->|Auth/session; user JWT data access| Supabase["Supabase\nAuth + PostgreSQL + RLS + pgvector"]
    Web -->|Atomic command + pg-boss job| Supabase
    Worker["Worker service\npg-boss + controlled-action workers + LangGraph AI"] -->|Restricted DB roles| Supabase
    Worker -->|ModelGateway; redacted context| Claude["Claude API"]
    Worker -->|EmbeddingGateway; redacted chunks| Voyage["Voyage API"]
    Web -->|Read-only CommerceGateway| Commerce["Commerce / refund provider"]
    Worker -->|Authorized action; refund first + reconcile| Commerce
    Commerce -->|Signed webhook| Web
    Worker -->|NotificationGateway| Notify["Email / notification provider"]
    Web -->|Redacted telemetry| Observability["OpenTelemetry collector / approved backend"]
    Worker -->|Redacted telemetry| Observability
```

## Container and trust-boundary view

```mermaid
flowchart TB
    subgraph Public["Untrusted public network"]
      Browser["Browser"]
      ProviderHooks["Provider webhooks"]
    end

    subgraph RailwayWeb["Railway web-service boundary"]
      UI["Next.js UI"]
      Routes["Route Handlers / server entrypoints"]
      Orchestration["Authorization + command orchestration"]
      Domain["Policy engine + state machines"]
      ReadGateway["Read-only integration adapters"]
      AdminAuth["Server-only Supabase admin client\ninvite/disable only"]
    end

    subgraph RailwayWorker["Railway worker-service boundary"]
      Boss["pg-boss consumers"]
      RefundWorker["Controlled action worker\nrefund + reconciliation first"]
      AIGraph["LangGraph advisory workflow"]
      Gateways["Model / Embedding / Commerce / Notification gateways"]
    end

    subgraph SupabaseBoundary["Supabase project boundary"]
      Auth["Supabase Auth"]
      DB["PostgreSQL\nRLS + constraints + audit"]
      Vector["Tenant/version-filtered pgvector"]
      Jobs["pg-boss private schema"]
    end

    Browser -->|password direct over HTTPS| Auth
    Browser -->|session cookie + validated input| UI
    UI --> Routes --> Orchestration --> Domain
    Orchestration -->|user JWT / narrow privileged function| DB
    AdminAuth -->|service role; named admin flow only| Auth
    ReadGateway -->|bounded read| ExternalRead["Commerce read API"]
    ProviderHooks -->|signature + replay validation| Routes
    Domain -->|state + audit + job atomically| Jobs
    Boss --> RefundWorker --> Gateways
    Boss --> AIGraph --> Gateways
    RefundWorker -->|restricted worker role| DB
    AIGraph -->|tenant/version function| Vector
```

Trust boundaries are the browser/public network, each Railway service, Supabase, and each external provider. Nothing crossing a boundary is trusted because it came from a known vendor; identity, schema, correlation, tenant, size, and replay properties are validated.

## Module boundaries

| Layer/module | Owns | Must not own/import |
|---|---|---|
| `apps/web` UI | Presentation, accessible interaction state, client validation, safe status copy | Policy decisions, database access, provider/model SDKs, role truth |
| Web entrypoints | Session verification, request schema, CSRF/rate limit, correlation, controlled response | Provider mechanics, direct status assignment, hidden admin bypass |
| `modules/*/application` | Authorization, product commands, transition choice, transaction scope, audit intent, error classification | Browser state, provider SDK details, free-form SQL |
| `platform/*/domain` | Workflow-neutral case lifecycle, policy/approval/action envelopes, audit and shared invariants | Workflow-specific eligibility, network, framework, Supabase, LangGraph, model output |
| `workflows/refunds/*` | Refund intent, reason/evidence rules, money/reservation, refund policy/state, provider outcome mapping | Other future workflow rules, shared identity/session mechanics, direct model authority |
| `modules/*/repositories` | Typed query shapes and persistence; user-token/RLS access | Product policy decisions, UI errors, provider calls |
| `integrations/*` | Small gateway interfaces and provider-specific adapters, timeouts, typed provider errors | Case/refund state transitions, permissions, approval rules |
| `apps/worker` | Job lease, revalidation, idempotent mechanics, retry/reconciliation, graceful shutdown | Inventing tenant/amount/approval; accepting raw job facts as authority |
| `ai/*` | Tenant-scoped retrieval, prompt assembly, `ModelGateway`, schema validation, eval instrumentation | Refund/provider write credentials or domain command functions |

The initial Claude request is not given client-executed tools. LangGraph performs retrieval through typed application nodes before the model call. `ModelGateway` accepts a redacted, delimited input and returns a candidate structured recommendation. Domain code validates it and a human reviews it. This makes prompt-injected “tool calls” inert text. A later workflow may propose lower-risk automation only after its own deterministic authorization contract is approved; the model will still never hold provider credentials or bypass the action-command boundary.

## Conceptual data model and source of truth

| Entity | Key facts | Source of truth |
|---|---|---|
| `tenants` | Tenant identity, status, timezone, configuration pointers | Application DB |
| `profiles`, `memberships`, `membership_changes` | Supabase user link, tenant role/capability, two-person changes | Auth identity in Supabase Auth; authorization in application DB |
| `cases`, `case_messages`, `attachments`, `case_links` | Workflow-neutral `workflow_type`, generic case lifecycle, assignment, safe/internal content, linked history; no refund row required | Application DB; object storage for scanned attachments |
| `commerce_transaction_snapshots` | Provider reference hash, status, amount, currency, ownership, fetched time | Provider is authoritative; local immutable snapshots evidence decisions |
| `refund_proposals`, `proposal_evidence`, `amount_reservations` | Vertical Slice 1 versioned refund intent and policy result | Application DB; deliberately workflow-specific |
| `approval_events`, `refunds`, `refund_attempts`, `reconciliations` | Shared approval controls applied to refund-specific authorization and provider lifecycle | Application DB for workflow/audit; provider for money status |
| `escalations` | Trigger, owner, SLA, frozen version, resolution | Application DB |
| `policy_versions`, `knowledge_documents`, `knowledge_chunks` | Immutable tenant rules, publications, embeddings, citations | Application DB; original approved documents retained per class |
| `ai_runs`, `ai_recommendations`, `ai_dispositions` | Source versions, structured candidate, safety result, reviewer disposition | Application DB; model is never source of truth |
| `audit_events`, `security_events`, `command_keys` | Append-only accountability, detection, idempotent command results | Application DB with restricted append/query privileges |
| `pgboss.*` | Durable job lease/schedule/dead-letter metadata | Private PostgreSQL schema; payloads contain identifiers only |

All tenant-owned primary/foreign keys include `tenant_id`. Provider IDs are scoped by tenant/integration and are never globally trusted. Authorization snapshots store hashes/versions so later edits cannot change historical meaning. Physical abstractions shared by a second workflow are extracted only when real duplication/variation is known; Phase 0 fixes capability boundaries without inventing a generic plugin schema.

## Integration contracts

| Boundary | Data and direction | Authentication / validation | Timeout, idempotency, failure | Mode/evidence |
|---|---|---|---|---|
| Supabase Auth | Browser credentials -> Supabase; JWT/session -> web | Direct HTTPS password flow; server verifies user; allowlisted callbacks; staff MFA | 5s interactive timeout; controlled generic error; no credential logging | Local/staging/prod Supabase project and auth QA evidence |
| Supabase PostgreSQL/RLS | Web/worker commands and reads | User JWT + RLS for ordinary web; narrow DB roles/functions for worker/admin; schema validation + constraints | Short DB transactions; optimistic version + command keys; rollback on audit/job failure | SQL migrations, RLS policy tests, empty/upgrade DB evidence |
| Commerce read API | Web/worker fetch customer/order/transaction facts | Separate read-only key; tenant integration mapping; response schema and ownership correlation | 5s timeout; at most 2 safe reads with jitter; cache only as timestamped snapshot | Adapter labelled fixture/sandbox/live; contract fixture plus sandbox evidence for real claim |
| Commerce refund API | Worker sends exact approved amount/currency/idempotency intent; receives status/ref | Refund/write credential exists only in worker; refresh facts; strict response correlation | 15s overall timeout; policy retry schedule; any possible dispatch timeout -> reconciliation, not blind retry | Real integration requires recorded sandbox API contract and idempotency/reconcile test |
| Commerce webhook | Provider -> public web -> domain command | Signature over raw body, timestamp tolerance 5m, unique event ID, schema, tenant/integration and intent correlation | Respond after durable receipt; duplicate returns prior result; invalid/replay no mutation | Signed provider sandbox event evidence; synthetic events labelled fixture |
| Claude via `ModelGateway` | Worker sends minimized case/policy context; gets structured candidate | Server-side key; provider allowlist; no refund tools; strict local schema/citation/safety validation | 15s model timeout; AI retry budget only; failure -> manual path | Model ID, prompt version, provider mode, token/cost metrics; no raw content logs |
| Voyage via `EmbeddingGateway` | Redacted tenant policy chunks/query -> vectors | Server-side key; input size/type; tenant/version metadata never inferred from vector | 10s timeout; bounded batch retry; ingestion failure leaves version unpublished/unsearchable | Model/dimension recorded; golden retrieval suite and cost evidence |
| pgvector retrieval | Query vector + mandatory tenant/policy version -> chunk IDs/text | Restricted DB function; caller tenant re-derived from case; result IDs checked | 2s DB budget; zero results explicit; no cross-tenant fallback | Northstar/Harbor direct isolation and recall tests |
| pg-boss | Transaction creates IDs-only AI/action job; worker leases/result | Private schema, restricted producer/consumer roles, explicit queue names and workflow payload schemas | Queue-specific singleton/idempotency; bounded retries/dead letter; graceful lease handling | Queue migration/version and recovery/concurrency evidence |
| Notification provider | Worker sends templated customer-safe message | Server-side key; allowlisted template/recipient derived from case; no internal note/fraud detail | 10s timeout; bounded independent retries; no domain rollback | Sandbox/live label and delivery event contract test |
| Observability exporter | Web/worker emit redacted metrics/traces/logs | TLS; server-side exporter key; redaction before export; bounded cardinality | Non-blocking bounded buffer; exporter outage cannot block domain command | Canary-secret/PII scan and backend query evidence |

## Deployment and operational boundaries

- Railway `web` is public and has only web/session, read-only commerce, webhook, observability, and narrowly scoped Supabase admin-invite secrets.
- Railway `worker` has no public application route. It has restricted worker DB, Claude, Voyage, commerce-refund, notification, and observability secrets.
- Secrets are scoped per service/environment; preview environments use disposable sandbox/fixture credentials and never production customer data.
- Web and worker share a commit and generated domain types but have different Docker targets, runtime users, commands, health/readiness checks, and secret sets.
- Worker readiness is false until DB connectivity, expected schema version, queue version, and required configuration validate. External provider degradation affects health metrics, not process liveness.
- Graceful shutdown stops new leases, completes/cancels safely within the platform grace period, and leaves unfinished jobs recoverable.
- No persistent local filesystem is assumed. Attachments use approved object storage with malware scanning; temp files are encrypted/ephemeral and deleted.
- Production runtime roles lack schema DDL. A release migration job applies reviewed SQL and required pg-boss schema changes before services start against the new version.

## Environment variable contract

No real value belongs in Git, Docker image layers, logs, screenshots, test snapshots, or documentation. Implementation must use three validated modules with a browser import boundary:

| Scope | Planned names/categories | Rules |
|---|---|---|
| Public browser-safe | `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `NEXT_PUBLIC_APP_ENV`, `NEXT_PUBLIC_PROVIDER_MODE` | Explicitly safe to bundle; the Supabase anon key is not a secret and is safe only with correct RLS. No other variable may use public prefix without review. |
| Web server-only | Supabase service-role key for invite/disable, read-only commerce key, webhook secret, observability exporter auth, CSRF/session configuration | Parsed in `env.server`; `server-only` import; never returned/logged. Service role is absent from ordinary data access. |
| Worker server-only | Restricted worker DB URL, commerce refund key, Anthropic key, Voyage key, notification key, observability auth | Parsed in `env.worker`; absent from web/browser build; separate values per environment. |
| Shared non-secret server config | Timeouts, queue names, safe limits, deployed revision, provider mode | Validated ranges/enums; policy values remain versioned DB data, not hidden env behavior. |

Startup fails before accepting traffic/leases when a required value is absent, malformed, contradictory, or present in the wrong service. `.env.example` contains placeholders only; `.env*` real files are ignored; CI uses disposable/fake values. Secret rotation supports overlapping credentials where providers permit and records actor/time/name, never value.

## Data classification and handling

| Class | Examples | Storage/access | Logs/AI/retention |
|---|---|---|---|
| `PUBLIC` | Published help, generic status copy, public policy summary | Normal integrity controls | May be logged/cached; no customer context |
| `INTERNAL` | Source code, non-secret config, queue names, aggregate metrics, published policy structure | Staff need-to-know; tenant policy still tenant-scoped | Logs allowed when no IDs/content; retain per engineering policy |
| `CONFIDENTIAL` | Name/email, customer/order/provider reference, case text, transaction amount/status, internal notes, policy drafts, knowledge text, AI recommendation, embeddings | Encryption in transit/at rest; tenant RLS; minimum-role access; exports encrypted/expiring | Bodies excluded from logs. AI only after minimization/tenant permission. Cases/messages default 24 months after terminal; AI recommendations 12 months. |
| `RESTRICTED` | Sessions/tokens/keys, MFA data, raw auth headers, fraud/security flags, sensitive evidence/attachments, raw webhook bodies, exports, unredacted model input/output | Secret manager or tightly restricted encrypted storage; step-up/purpose/read audit; never browser-wide | Never log/trace/analytics. Secrets never sent to AI. Attachments default 12 months after terminal; raw webhook bodies 30 days; exports 24h; security records 24 months. |
| `PROHIBITED` | Full PAN, CVV, bank password, private key submitted by customer, malware, unrelated government ID where not required | Do not persist in application data. Quarantine/drop, redact safely, alert as required. | Never log or send to any model. |

Financial/audit events and approval/execution records are retained seven years by baseline policy; legal hold suspends deletion. Tenant/jurisdiction configuration may require longer retention. Shortening the baseline requires privacy/legal approval and a versioned retention migration plan. Deletion jobs are auditable and preserve tombstones/hashes needed for idempotency and financial integrity without retaining deleted content.

### Logging allow/deny contract

Allowed: timestamp, severity, deployed revision, service, event/action code, correlation ID, pseudonymous tenant ID, case/refund/job UUID, from/to state, duration, attempt number, provider mode, typed error code, HTTP class, and safe counts.

Forbidden: names/emails/addresses, message/note/evidence text, order numbers, raw provider IDs/payloads, amounts combined with customer identity, prompts/responses, retrieved chunks, embeddings, passwords, cookies, JWT/session/token/header values, database URLs, keys/secrets, signed URLs, webhook raw bodies, and stack-local variables that may contain them.

Structured logging applies an allowlist first and recursive redaction second. A seeded unique canary for each forbidden class is exercised in failure paths and scanned across app, Railway, and observability outputs before release.

## Threat model

Severity definitions:

- **Critical:** plausible unauthorized money movement, cross-tenant bulk/restricted disclosure, reusable secret compromise, remote code execution, or undetected audit destruction.
- **High:** authorization/approval bypass, targeted confidential disclosure, forgery/replay, persistent workflow corruption, or failure likely to cause duplicate/wrong refunds.
- **Medium/Low:** contained availability/usability/metadata risk without the above impact.

No phase passes with an unresolved Critical or High defect. Threat risk is not “closed” by documentation; the listed tests are required implementation evidence.

| ID | Threat / STRIDE | Initial | Prevent/detect/recover controls | Planned proof | Residual target |
|---|---|---:|---|---|---:|
| TH-001 | Cross-tenant IDOR/read/write (Information disclosure/Elevation) | Critical | Tenant composite keys, API authz, forced RLS, opaque 404, Northstar/Harbor canary | SEC-001, SEC-002, E2E-003 | Low |
| TH-002 | Customer reads another customer's case in same tenant | High | `customer_user_id = auth.uid()` plus server ownership, safe projections | SEC-003 | Low |
| TH-003 | Service-role/BYPASSRLS used in ordinary web path | Critical | Separate server-only admin client, import boundary, key scan, narrow functions, runtime role review | SEC-004, SEC-020 | Low |
| TH-004 | User edits JWT metadata/request role/tenant to elevate | High | DB membership authority, ignore user metadata, exact tenant derivation | SEC-005 | Low |
| TH-005 | Session theft/fixation/stale high-risk session | High | Supabase secure SSR flow, MFA staff, secure cookies, session revoke, step-up for restricted reads | SEC-006, E2E-002 | Medium |
| TH-006 | CSRF/replay/rate abuse on cookie-authenticated commands | High | SameSite/CSRF token, origin checks, command idempotency, action rate limits | SEC-007 | Low |
| TH-007 | Proposer self-approves or one person supplies two approvals | Critical | Identity-based SOD, DB uniqueness/checks, material-investigator audit | POL-020, SEC-008 | Low |
| TH-008 | UI-only authorization/direct API mutation | Critical | Server command checks + RLS/privileges; no generic status endpoint | SEC-009, E2E-004 | Low |
| TH-009 | Duplicate refund from retry/concurrency/replayed job | Critical | Reservation lock, unique intent/key, pg-boss atomic job, provider idempotency, concurrency suite | REL-001, REL-002, INT-004 | Low |
| TH-010 | Provider timeout causes blind duplicate retry | Critical | Pre-dispatch marker, unknown outcome state, query-before-retry reconciliation | REL-003, INT-005 | Low |
| TH-011 | TOCTOU: balance/policy/evidence changes after approval | High | Immutable/fresh snapshot, reservations, worker refresh, no amount adjustment, new version approvals | POL-018, REL-004 | Low |
| TH-012 | Forged/replayed/misrouted provider webhook | High | Raw-body signature, timestamp/event uniqueness, schema, tenant/intent correlation | INT-006, SEC-010 | Low |
| TH-013 | Queue/job payload injection or worker over-privilege | High | Explicit queue/workflow schema, IDs-only jobs, re-derive tenant/facts, restricted DB/network creds | SEC-011, REL-005 | Low |
| TH-014 | Direct/indirect prompt injection causes action/data exfiltration | High | Treat content as data, no model tools/domain credentials, delimit sources, output validation, human review | AI-006, AI-007, SEC-012 | Low |
| TH-015 | Poisoned cross-tenant knowledge/vector result | Critical | Two-person publication, injection scan, mandatory tenant/version filter before ranking, citation ownership check | RET-002, SEC-013, AI-008 | Low |
| TH-016 | Hallucinated policy/amount accepted as fact | High | Deterministic policy/math, citations, unsupported-claim flags, advisory label, SOD approval | AI-002, AI-003, POL-001 | Low |
| TH-017 | Sensitive customer data sent unnecessarily to Claude/Voyage | High | Classification/minimization, redaction, tenant AI setting, provider contract review, content-free telemetry | SEC-014, AI-010 | Medium |
| TH-018 | Secrets/PII/prompts appear in logs/traces/errors | Critical | Allowlist structured logs, recursive redaction, no raw payloads, canary scan | SEC-015, OPS-003 | Low |
| TH-019 | Attachment malware, decompression bomb, unsafe parser/SSRF | High | Size/type limits, object quarantine, malware scan, no remote URL fetch, sandboxed parsing, safe filenames | SEC-016 | Medium |
| TH-020 | SQL injection / unsafe security-definer function | High | Parameterized typed queries, schema validation, explicit search path, revoked public grants, DB review | SEC-017 | Low |
| TH-021 | Audit deletion/tampering or audit failure ignored | High | Append-only role, state+audit atomic, immutable export, monitoring, fail closed | SEC-018, REL-006 | Low |
| TH-022 | Admin self-grant/policy relaxation/collusion | High | Two-person changes, no self-confirm, immutable versions, emergency only restrictive, access review/alerts | SEC-019, POL-021 | Medium |
| TH-023 | Model/provider/queue outage blocks core support | Medium | Manual AI path, bounded retries, health/circuit visibility, pg-boss durable jobs, runbooks | REL-007, E2E-006 | Low |
| TH-024 | Dependency/build/supply-chain compromise | High | Minimal audited deps, lockfile, pinned runtime/images/actions, provenance/audit, no install scripts by default | SUP-001, SUP-002 | Medium |
| TH-025 | Denial-of-service/cost exhaustion via cases, AI, attachments | Medium | Per-principal/tenant limits, quotas, size caps, queue backpressure, AI budgets/circuit | SEC-021, OPS-004 | Low |
| TH-026 | Fixture/sandbox result represented as live provider behavior | High | Runtime mode type/badge, environment guard, evidence must include real sandbox contract; fixture cannot pass gate | INT-001, E2E-007 | Low |
| TH-027 | Undocumented/dashboard-only migration disables RLS or loses data | Critical | SQL-only migrations, immutable history, empty/upgrade tests, RLS diff/review, runtime no DDL | MIG-001, MIG-002, SEC-022 | Low |

## Migration contract

Every migration record must include:

1. Purpose and linked requirement/ADR.
2. Forward SQL and expected schema/data version.
3. Backward plan when safe, or explicit roll-forward/restore plan when irreversible.
4. Data volume, lock/downtime, backfill, and partial-failure analysis.
5. RLS, grants, security-definer, tenant-key, audit, and pgvector effects.
6. pg-boss schema/version impact when its package version changes.
7. Empty-database, prior-release upgrade, rollback/restore rehearsal, and Northstar/Harbor isolation evidence.
8. Production application record: environment, migration checksum, actor/job, start/end, result.

Applied migration files are never edited/deleted. Supabase dashboard schema changes and automatic production startup DDL are forbidden. A dedicated release principal applies migrations; web/worker runtime principals have no DDL.

## Future-workflow boundary

Billing clarification, delivery/order issues, account/security escalation, bug reports, feature requests, and later subscription/return/exchange workflows reuse platform capabilities but are not designed here. They must not reuse refund tables or states as a shortcut. Each is a thin, explicit vertical module added only when its contract is approved; see [10-future-workflow-roadmap.md](10-future-workflow-roadmap.md).

## Architecture references (primary sources)

- [Supabase Auth](https://supabase.com/docs/guides/auth) and [Row Level Security](https://supabase.com/docs/guides/database/postgres/row-level-security)
- [Next.js App Router](https://nextjs.org/docs/app) and [Route Handlers](https://nextjs.org/docs/app/getting-started/route-handlers)
- [LangGraph overview](https://docs.langchain.com/oss/javascript/langgraph/overview) and [persistence](https://docs.langchain.com/oss/javascript/langgraph/persistence)
- [pg-boss documentation](https://timgit.github.io/pg-boss/)
- [Voyage embeddings](https://docs.voyageai.com/docs/embeddings)
- [Anthropic tool-use contract](https://platform.claude.com/docs/en/agents-and-tools/tool-use/how-tool-use-works) and [handling untrusted tool results](https://platform.claude.com/docs/en/agents-and-tools/tool-use/handle-tool-calls)
- [pgvector reference](https://github.com/pgvector/pgvector)
- [Railway Dockerfiles](https://docs.railway.com/builds/dockerfiles) and [service deployment model](https://docs.railway.com/guides/docker-compose)

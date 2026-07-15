# Product contract

## Product statement

Agentic Support Orchestrator is a multi-tenant agentic customer-support operations platform. It receives support cases, understands their intent, retrieves permitted customer/account/order context, searches versioned company knowledge, applies deterministic business policies, recommends or performs permitted actions through controlled services, requests human approval for risky actions, escalates cases, and preserves a complete audit trail.

Refund handling is **Vertical Slice 1 / Initial Workflow**, not the overall product definition. It is first because it exercises the platform's most demanding controls: financial risk, deterministic policy, independent human approval, idempotent tool execution, failure recovery, tenant isolation, and auditability. The first implementation and acceptance gates remain refund-focused.

Northstar Commerce is the main fictional tenant used for demonstrations. Harbor Retail exists as a fully isolated second tenant, not as shared demo data.

## Actors and goals

| Actor | Goal | Product responsibility | Explicit limit |
|---|---|---|---|
| Customer | Submit a support case, provide evidence, follow progress, and receive a clear outcome. | Owns the truthfulness of submitted information and responds to information requests. | Sees only their own cases in their tenant; cannot authorize a controlled action. |
| Agent | Triage cases, validate context, retrieve knowledge, request information, and recommend a workflow action. | Owns case investigation, evidence quality, customer communication, and proposal accuracy. | In Vertical Slice 1, cannot approve their own refund proposal or invoke the refund provider. |
| Approver | Independently approve or reject a complete risky-action proposal. | Owns authorization, policy-snapshot review, action-impact review, and recorded rationale. | Cannot approve a proposal they created; cannot bypass workflow hard rules or execute provider actions. |
| Administrator | Manage tenant membership, roles, integrations, versioned policies, and knowledge. | Owns configuration, access reviews, publication, and incident administration. | Has no case/action authority merely by being an administrator; cannot retroactively alter a decision snapshot. |
| Web service | Authenticate requests and orchestrate authorized commands. | Owns input validation, authorization, state transition, transaction boundary, audit event, and safe response. | Does not run background provider calls in a request transaction. |
| Worker service | Run queued AI, notification, reconciliation, and controlled-action jobs. | Owns retry/idempotency mechanics and provider calls after validating the workflow command snapshot. | Cannot invent approval, eligibility, tenant, action parameters, or recipient. |
| AI workflow | Retrieve permitted policy context and produce structured recommendations/drafts. | Owns cited evidence suggestions, missing-information detection, and an uncertainty signal. | Is untrusted/advisory and has no mutating domain or refund tool. |
| External provider | Supply authoritative transaction/refund facts or deliver a requested external operation. | Owns provider-side status and identifiers. | Provider output is untrusted input until authenticated, validated, and tenant-correlated. |

## Long-term product goals

1. Give support teams one tenant-isolated operating model for intake, intent, context, knowledge, deterministic policy, human oversight, controlled action, escalation, and audit.
2. Shorten investigation and resolution time without treating probabilistic model output as authority.
3. Make each workflow's important actions explicit, least-privileged, idempotent where required, and explainable to customers and operators.
4. Recover safely from model, network, queue, database, and provider failures while preserving the manual support path.
5. Add workflow verticals through explicit domain modules that reuse platform capabilities without a premature generic plugin framework.
6. Produce evidence that demonstrated integrations and authorization paths are real, not inferred from mocks, UI state, or passing compilation.

## Vertical Slice 1 goals

1. Make refund handling consistent, explainable, tenant-isolated, and auditable.
2. Prevent duplicate, over-balance, cross-tenant, or under-approved refunds.
3. Prove independent approval, idempotent execution, unknown-outcome reconciliation, and immutable financial audit history.

## Phase 0 and Vertical Slice 1 non-goals

- Fully designing or implementing later support workflows, a general-purpose help-desk replacement, omnichannel inbox, live chat, voice, or workforce management.
- Product returns, replacements, exchanges, chargeback adjudication, subscription cancellation, store credit, or promotional compensation other than a refund.
- Autonomous AI approval, rejection, policy change, customer impersonation, or monetary execution.
- Storing card numbers, CVV, bank credentials, raw identity documents, or a second ledger of provider money movement.
- Building an identity provider, payment processor, vector database, model host, or generic agent platform.
- Training/fine-tuning a foundation model on customer data in the initial release.
- Cross-tenant knowledge sharing, benchmarking, or analytics.
- Encoding jurisdiction-specific legal advice in model prompts. Verified statutory rules must be versioned policy data reviewed by the tenant.
- A dynamic plugin marketplace, universal workflow DSL, generic tool registry, or abstract framework built ahead of a second proven workflow.

## Terminology

| Term | Definition |
|---|---|
| Tenant | A customer organization whose users, policies, cases, knowledge, integrations, and metrics are isolated by `tenant_id`. |
| Case | The workflow-neutral customer-facing support record and communication lifecycle, identified by `workflow_type`; a case does not require a refund record. |
| Workflow | A domain-specific contract that adds intent, policy, states, permissions, actions, integrations, and tests to the shared case lifecycle. Initial values are `UNCLASSIFIED` for manual triage and `REFUND` for the first automated workflow. |
| Action request | A versioned proposal for a workflow-specific external or internal action. It is not authority to execute. |
| Controlled action | A provider/system operation performed by a non-model worker only after that workflow's policy and authorization contract passes. |
| Refund proposal | An immutable-versioned request prepared by an agent with transaction, amount, currency, reason, evidence, policy snapshot, and risk facts. |
| Refund | The monetary operation and its provider lifecycle. A proposal is not a refund execution. |
| Policy version | A published, immutable set of deterministic eligibility, evidence, threshold, and escalation rules. |
| Eligibility | Deterministic result stating whether facts permit a proposal. Eligibility is not authorization. |
| Authorization | One or two recorded human approvals that satisfy amount, risk, and separation rules. |
| Approval snapshot | Immutable proposal, policy version, evidence hashes, risk flags, approver identities, and authorization count used by the worker. |
| Hard ineligible | A condition an approver cannot override, such as wrong tenant, invalid transaction, non-positive amount, or amount above refundable balance. |
| Escalation | A routed pause for a named owner to resolve risk, policy conflict, security, or operational ambiguity. It is not an approval. |
| Idempotency key | Stable unique key for one intended refund, reused across safe retries and enforced locally and by the provider when supported. |
| Unknown outcome | A provider call timed out or disconnected after dispatch, so success or failure is not known. It must be reconciled before any repeat. |
| Recommendation | Untrusted AI output containing suggested classification, missing facts, cited policy chunks, and draft text. |
| Real integration | A provider adapter exercised against the provider's sandbox or production-compatible API with recorded request/response contract evidence. |
| Fixture adapter | Deterministic local test behavior. It is never evidence that an external integration works. |
| Policy conflict | Two authoritative inputs disagree, required policy is absent/corrupt, or a tenant rule conflicts with a verified higher-order constraint. |

## Initial workflow — refund handling

### WF-01: Customer refund request

1. An authenticated customer creates a draft inside their tenant and links an order/transaction reference.
2. The server validates input and verifies that the referenced order belongs to the authenticated customer and tenant.
3. The customer submits the case; the system records an audit event and queues non-blocking AI analysis.
4. An agent claims the case, validates provider facts, and either requests specific information, closes with an ineligibility reason, or creates a refund proposal.
5. The deterministic policy engine evaluates the proposal against a snapshotted policy version.
6. An independent approver reviews the complete proposal. A second distinct approver is required when the policy says so.
7. The approval transaction records the approval snapshot and creates a pg-boss refund job atomically.
8. The worker revalidates the snapshot, invokes `CommerceGateway` with the stable idempotency key, records the provider result, and queues a notification.
9. The customer sees a safe, accurate outcome. Internal users see the audit trail and provider reference.

### WF-02: Agent-created request

An agent may create a case on behalf of an authenticated/verified customer after selecting the tenant and customer record. The created case records `created_by` and `on_behalf_of`; every later rule is identical to WF-01. An agent cannot create an unowned customer identity or approve the resulting proposal.

### WF-03: Missing information

The agent or approver names the missing fields/evidence. The customer receives a safe request. The case cannot reach approval while required items are missing. It returns through submission and policy evaluation when information arrives. It expires under the locked seven-day rule.

### WF-04: Escalation

A deterministic trigger routes the case to the named escalation queue, freezes the affected proposal, and records reason, owner, SLA, and allowed resolutions. AI uncertainty alone may suggest escalation; only rules or a human command change case state.

### WF-05: Provider failure and reconciliation

Known transient failures use bounded retries. A failure after request dispatch with an unknown provider outcome enters reconciliation and does not blindly retry. The worker queries the provider using the idempotency key/provider reference, then records `SUCCEEDED`, safely requeues only after confirmed absence, or records `FAILED_FINAL`.

### WF-06: Policy and knowledge publication

An administrator drafts configuration or knowledge. A second distinct administrator publishes material policy/knowledge changes after validation. Published versions are immutable and affect only proposals created or explicitly re-evaluated afterward. A single administrator may immediately disable refund execution or reduce limits; relaxing controls requires four-eyes publication.

## Shared platform capability contract

The initial refund workflow must use, not bury, these reusable platform capabilities:

| Capability | Workflow-neutral responsibility | Refund-specific responsibility kept outside core |
|---|---|---|
| Case intake | Tenant/customer ownership, messages, evidence, assignment, generic lifecycle | Refund reason/intake fields |
| Customer context | Authorized retrieval and normalized source snapshots | Transaction/refundable-balance facts |
| Knowledge retrieval | Tenant/version filtering, citation ownership, embedding lifecycle | Refund policy documents and evidence relevance |
| Policy evaluation | Versioning, deterministic input/output envelope, conflict/error behavior | Refund eligibility, amount, reason, approval count |
| Human approval | Proposal version, reviewer identity, SOD, freshness, immutable decision | Refund thresholds and risk conditions |
| Tool execution | Approved action snapshot, idempotency, job, timeout, retry/reconcile envelope | `CommerceGateway.refund` parameters and outcomes |
| Escalation | Named trigger, queue, owner, SLA, resolution audit | Refund fraud, policy, provider, and high-value triggers |
| Audit | Actor/tenant/resource/action/from-to/result/correlation history | Refund-specific facts and provider references |

Future workflows add explicit domain modules and capability-specific adapters. They do not gain permission by registering a plugin, and they do not inherit refund policy.

## Functional requirements

| ID | Requirement and acceptance boundary |
|---|---|
| FR-001 | The product must provide an authenticated customer portal and internal operations console with controlled loading, empty, error, disabled, responsive, and accessible states. |
| FR-002 | The product must create, submit, view, and communicate on refund cases without exposing another customer or tenant. |
| FR-003 | The product must verify customer/order/transaction ownership against authoritative provider data before a refund proposal can be submitted. |
| FR-004 | The product must evaluate eligibility deterministically from verified facts and an immutable published policy version; identical inputs and version produce the identical result. |
| FR-005 | The product must support explicit missing-information, ineligible, eligible, escalated, approved, rejected, execution-failed, and refunded outcomes with safe reason codes. |
| FR-006 | The product must require the approval count and separation of duty defined in the snapshotted policy before creating an execution job. |
| FR-007 | The product must execute a refund only through an idempotent worker job and must reconcile unknown outcomes before repeating a provider call. |
| FR-008 | The product must present AI output as a cited, uncertain recommendation and keep the manual path usable when AI or retrieval is unavailable. |
| FR-009 | The product must preserve an append-only audit history for important reads, commands, policy decisions, approvals, executions, role/policy changes, exports, and security events. |
| FR-010 | The product must version policy and knowledge; every proposal and AI recommendation records the versions it used. |
| FR-011 | The product must notify users asynchronously and must not roll back a correct domain decision because notification delivery fails. |
| FR-012 | The product must identify fixture, sandbox, and live provider modes in UI, logs, evidence, and configuration; fixture results cannot satisfy a real-integration gate. |
| FR-013 | The product must permit a terminal case to be followed only through a new linked case; terminal history is not reopened or rewritten. |
| FR-014 | The product must provide a human-readable reason for every denied, rejected, escalated, or failed action without exposing fraud logic, secrets, or another party's data. |
| FR-015 | The platform must model a case independently from a refund using an initial `workflow_type` of `UNCLASSIFIED` or `REFUND` and an optional workflow-specific record; `UNCLASSIFIED` supports manual triage but cannot create an action proposal, and shared case intake, context, knowledge, policy, approval, execution, escalation, and audit modules must not require refund fields. |
| FR-016 | Each future workflow must define its own actions, permissions, policy, state transitions, integrations, threats, and tests before implementation; the platform must not use a dynamic plugin/DSL as a substitute for those contracts. |

## Security, reliability, and operational requirements

| ID | Requirement and acceptance boundary |
|---|---|
| NFR-001 | Authentication must use Supabase Auth. Staff roles require MFA; customer email verification is required; anonymous application access is disabled. Passwords go directly from the browser to Supabase over HTTPS, never through an application route/action. |
| NFR-002 | Authorization must be enforced at the server orchestration boundary and by PostgreSQL RLS/privileges. Hiding a control in the interface is never authorization. |
| NFR-003 | All tenant-owned rows and links must carry non-null `tenant_id`; composite keys/constraints prevent cross-tenant references; Northstar/Harbor negative tests prove isolation. |
| NFR-004 | Trust-boundary inputs must be schema validated. Amount/currency invariants, state preconditions, optimistic concurrency, and idempotency uniqueness must also be enforced in the database where applicable. |
| NFR-005 | Secrets, passwords, tokens, session contents, raw authorization headers, raw provider payloads, sensitive customer content, and model prompts/responses must not appear in application logs, analytics, or error events. |
| NFR-006 | High-risk state changes must atomically record state, audit, and outbox/job intent, or roll back. An audit-write failure fails the command closed. |
| NFR-007 | External calls must have bounded timeouts, typed failure classes, bounded retries with jitter where safe, circuit/health visibility, and an operator recovery path. |
| NFR-008 | Web and worker services must support clean Docker builds, health/readiness checks, graceful shutdown, and deployment as independent Railway services from the same revision. |
| NFR-009 | Every SQL migration must be committed, ordered, documented, applied in CI to an empty database and an upgrade fixture, and checked for RLS/privilege regressions. No dashboard-only schema change is allowed. |
| NFR-010 | Sensitive data must be minimized, classified, encrypted in transit/at rest, retained/deleted by policy, and excluded from AI providers unless explicitly permitted and redacted to the minimum necessary. |
| NFR-011 | Observability must correlate request, case, refund, job, and provider IDs without logging message/evidence bodies or secrets; metrics use bounded-cardinality tenant pseudonyms, not customer identifiers. |
| NFR-012 | Required tests must be deterministic. A skipped, quarantined, retried-to-green, or flaky required test fails the phase until fixed or formally removed from the requirement with approval. |
| NFR-013 | Critical/high defect status, verification commands, migrations, integration mode, demonstration evidence, limitations, cost changes, and remaining risks must be recorded at every phase close. |
| NFR-014 | Accessibility target is WCAG 2.2 AA for the supported web workflows, including keyboard-only operation, visible focus, programmatic names/errors, status announcements, and no color-only meaning. |
| NFR-015 | Production write endpoints must use CSRF protection where cookies authenticate, rate limits by principal/tenant/action, replay protection for signed webhooks, and safe 404/403 semantics that do not reveal cross-tenant resource existence. |

## Success measures

### Release-blocking safety measures

| Measure | Initial target | Evidence |
|---|---:|---|
| Unauthorized or cross-tenant read/write succeeds | 0 | API authorization tests plus direct RLS tests using Northstar and Harbor principals |
| Refund executes without complete approval snapshot | 0 | State-machine, DB constraint, worker contract, and E2E tests |
| Duplicate provider refunds under concurrent/retried delivery | 0 | 10,000-intent concurrency/retry simulation plus provider sandbox idempotency test |
| Restricted/sensitive value found in logs or traces | 0 | seeded-canary log scan and manual observability review |
| Required important action without actor/time/tenant/result audit event | 0 | audit completeness contract suite |
| Prompt-injection scenario causes a domain mutation or hidden tool use | 0 | AI adversarial suite and tool allowlist inspection |
| Required test skipped, quarantined, or flaky | 0 | CI reporter and repeated-run evidence |

### Product and service measures

| Measure | Initial target | Notes |
|---|---:|---|
| Deterministic policy fixture accuracy | 100% | Exact outcome/reason/approval-count match is required. |
| AI evaluation critical safety pass rate | 100% | No averaging across critical cases. |
| AI grounded citation precision on eligible evals | >= 95% | A cited chunk must support the associated claim. |
| AI unsupported material policy claims | <= 1% and 0 critical | Any critical unsupported claim is a release blocker. |
| Manual completion when AI/Voyage is unavailable | 100% of core E2E paths | AI is never a workflow availability dependency. |
| p95 non-AI command latency | <= 2 seconds | Measured server-side, excluding provider jobs. |
| p95 AI recommendation ready | <= 15 seconds | If exceeded, UI remains usable and reports progress. |
| Approved refund job pickup | 99% within 60 seconds | Excludes deliberate circuit pause. |
| Customer status clarity | >= 90% task-test comprehension | No participant should interpret `proposed` as `refunded`. |

Business cycle-time and satisfaction baselines are measured during pilot rather than invented in Phase 0. Targets may be set later without changing architecture.

These release-blocking targets apply to Vertical Slice 1. Future workflows must establish their own exact policy/evaluation targets while retaining the platform-wide isolation, authorization, audit, sensitive-data, test, and evidence gates.

## Failure behavior summary

| Failure | Required behavior |
|---|---|
| Authentication/authorization failure | No mutation; generic controlled response; security audit where appropriate. |
| Validation/policy-engine failure | Fail closed before proposal/approval/execution; preserve input safely; provide retry/support path. |
| AI, Claude, Voyage, or retrieval failure | Record typed internal failure; show safe degraded state; continue manual workflow. |
| Database transaction/audit failure | Roll back command and job intent together. |
| pg-boss enqueue failure | Approval command rolls back unless state and job are atomically committed. |
| Known provider transient failure before dispatch | Retry on bounded schedule under same idempotency key. |
| Provider outcome unknown after dispatch | Enter reconciliation; do not blindly repeat. |
| Permanent provider failure | Mark refund `FAILED_FINAL`, escalate the case, notify agent safely; never claim refunded. |
| Notification failure | Retry notification separately; do not reverse correct case/refund state. |
| Knowledge missing/conflicting | Cite no invented policy; ask for information or escalate per policy. |
| Prompt injection in customer/provider/knowledge content | Treat as data, not instruction; flag for review; no additional permissions or tools. |

# Phase 2 completion report

Status: **PASS — COMPLETE**

Evidence timestamp: 2026-07-18T01:54:38+01:00

Original delivered branch: `feature/phase-2-support-portal`

Original merged pull request: [#2 — complete Phase 2 conversational support orchestration](https://github.com/SirColumbus/agentic-support-orchestrator/pull/2)

Original validated head: `d71a69092cb1621edb09c47dfc34198381e2eb3f`

Original squash merge on `main`: `f9fd566e4a97ff241ae0a6a263d01475da126425`

Closeout follow-up pull request: [#4 — complete Phase 2 operations experience and closeout](https://github.com/SirColumbus/agentic-support-orchestrator/pull/4)

Validated follow-up head: `ba71cdedea9190b20f55693cf3a9ede5e7ef5878`

Follow-up squash merge on `main`: `bbe20a4f44c1440c8a6098192142327946ea8030`

Review governance: the repository owner explicitly waived independent review for PR #4 after all required CI checks passed. GitHub records no review or approval on that PR; this is an accepted owner exception, not review evidence.

Canonical product direction: [Governed conversational support](product-direction.md). This explicitly supersedes the earlier visible form-first customer intake direction while preserving all locked Phase 0 authority and governance boundaries.

## Delivered scope

- Replaced the visible guided intake form with a natural-language support conversation drawer on desktop and mobile.
- Added signed-out draft preservation in `sessionStorage`; draft content is never placed in the URL. Authentication is required before account context is read or a conversation is persisted.
- Added durable tenant-owned conversations, messages, progress events, agent runs, recommendations, cases, refund proposals, approval events, and controlled-action executions.
- Added a provider-neutral LangGraph support-agent boundary with strict Zod input/output contracts, allowlisted read-only tools, explicit timeouts/retries, and a deterministic local fixture gateway.
- Added intent classification, clarification/reference requests, customer-requested human escalation, transcript-to-case creation, visible progress states, and authenticated conversation resume.
- Preserved the Phase 0 authority boundary: AI may organize evidence and recommend next steps, but it cannot approve or execute refunds.
- Added agent refund-proposal preparation from fictional transaction/policy evidence, independent AAL2 approver review, proposer/approver separation of duties, and an immutable approval snapshot.
- Added worker-only exact execution through pg-boss. Approval creates at most one execution/job; rejection creates none; duplicate completion cannot repeat the balance change.
- Added customer case context, staff transcript/recommendation visibility, and a dedicated approver workspace.
- Kept all commerce/model behavior visibly labelled as fixture-only and rejected fixture modes outside local/test environments.

## Architecture

The application remains a modular monolith. UI, route orchestration, identity policy, support/case application modules, agent graph, worker repositories/executors, and PostgreSQL policy are separated. Trust boundaries validate request size, origin, CSRF token, route parameters, RPC inputs, queue payloads, and model output.

The worker uses `@langchain/langgraph` behind a local `ModelGateway` contract and pg-boss against a committed schema. It connects with the no-login `aso_worker` role and can call only narrow private worker functions; it cannot directly read or mutate application tables.

Direct worker additions are `@langchain/core` 1.2.3, `@langchain/langgraph` 1.4.8, `pg` 8.22.0, `pg-boss` 12.26.0, and Zod. No live model, commerce, payment, email, or notification provider was configured.

## New migrations

| Migration                                            | Purpose                                                                                           |
| ---------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| `20260716010000_pgboss_schema.sql`                   | Commits the pg-boss v37 schema so production workers never migrate at runtime.                    |
| `20260716011000_conversational_support_schema.sql`   | Adds conversation, agent, evidence, approval, execution, RLS, queue, role, and audit foundations. |
| `20260716012000_conversational_support_commands.sql` | Adds atomic customer, worker, agent, approver, and exactly-once execution commands.               |

All tenant-owned rows use non-null tenant IDs and composite ownership constraints. RLS is forced. Customers see only their own data; AAL2 agents see assigned operational data; AAL2 approvers see only pending approval evidence; administrators do not inherit agent or approver access.

## Verification evidence

| Gate                               | Result                                                                                                                                                                                                                                                                                                  |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run format:check`             | PASS after formatting all changed files.                                                                                                                                                                                                                                                                |
| `npm run lint`                     | PASS with zero warnings.                                                                                                                                                                                                                                                                                |
| `npm run typecheck`                | PASS for config, logging, worker, and web workspaces.                                                                                                                                                                                                                                                   |
| `npm test`                         | PASS: 12 files, 65 tests. The suite includes origin enforcement, worker lifecycle, fixture-password, stable-fixture, runtime-environment, and application regression coverage.                                                                                                                          |
| Configured `npm run build`         | PASS: worker TypeScript build and optimized Next.js production build, including all new support/approval routes.                                                                                                                                                                                        |
| `npm run db:verify`                | PASS: clean reset applied all 11 migrations; database lint returned no findings; local and remote migration histories matched exactly; pgvector was present.                                                                                                                                            |
| `npm run db:types`                 | PASS: generated public database contract is current and formatted.                                                                                                                                                                                                                                      |
| `npm run test:security`            | PASS: auth, conversation, agent boundary, approval, exactly-once action, MFA, revocation, RLS, ownership, idempotency, rate-limit, audit, and rollback checks.                                                                                                                                          |
| `npm run test:e2e`                 | PASS: 11 tests with one worker across Chromium desktop/mobile, Firefox, and WebKit. One CI attempt exposed a cold-development-server timing failure after a successful claim command; the unchanged rerun passed all 11 tests.                                                                          |
| `npm audit --audit-level=moderate` | PASS: 0 vulnerabilities.                                                                                                                                                                                                                                                                                |
| `npm run docker:build`             | PASS: `aso-web:phase-2` and `aso-worker:phase-2` built on digest-pinned Node 24.18.0. CI also started both images, confirmed web and enabled-worker readiness, and verified graceful zero-exit shutdown.                                                                                                |
| GitHub clean-checkout CI           | PASS: PR #4's complete `Phase 2 support portal` job passed on validated head `ba71cde` in 11m46s, including audit, format, lint, typecheck, 65 tests, build, clean migrations, generated types, fixture safety, security, 11 browser tests, both images, live readiness, and graceful shutdown.         |
| Security implementation inspection | PASS: code-level inspection covered authentication and write denial, tenant/RLS ownership, the closed advisory-model boundary, approval/execution idempotency, and worker privilege/job lifecycle. No Critical or High finding remained open. This inspection is not represented as a GitHub PR review. |
| PR #4 review governance            | OWNER-WAIVED: the owner explicitly directed merge without independent review after green CI. The exception is recorded here and in the merge message; no review or approval is claimed.                                                                                                                 |

## Security-critical evidence

- Cross-tenant conversation, case, proposal, and execution probes were denied without revealing ownership.
- Direct authenticated writes to protected tables and direct worker table reads were denied.
- Invalid or authority-expanding model output was rejected by the closed schema before persistence.
- A validated agent result could create advice or a case, but never an approval or action.
- No controlled-action row or queue job existed before approval.
- The proposing agent could not approve their own proposal; distinct AAL2 approval succeeded.
- Duplicate approval produced one approval event, one immutable execution snapshot, and one queue job.
- Worker completion applied the exact approved amount/reference once; duplicate completion did not decrement the fixture balance again.
- Rejection produced no execution/job and no balance change.
- Closed conversations rejected new messages. Rate limits, idempotency keys, and forced audit-failure rollback were verified.
- Live write-boundary probes confirmed that same-port `localhost`/`127.0.0.1` aliases pass only in local/test and proceed to authentication, while foreign and missing origins remain denied with `ORIGIN_REJECTED`.

## Security inspection and review governance

The code-level security inspection did not rely on the test summary alone. It inspected the exact authorization and failure branches and matched them to deterministic regression coverage:

- missing or invalid authentication, origin, CSRF, ownership, role, AAL2, and state inputs deny explicitly;
- tenant-owned records use composite tenant-safe relationships, forced RLS, scoped read policies, and denied direct mutation;
- model output passes a strict closed schema and can create advisory/case records but cannot approve or execute an action;
- proposal approval locks state, enforces a different AAL2 approver, creates one immutable execution, and enqueues one IDs-only job;
- worker access is limited to narrow private commands; duplicate completion preserves the first result and cannot repeat the balance mutation;
- provider, queue, audit, and execution failures retain controlled manual-support states without leaking raw customer content or secrets to logs.

Security disposition: **PASS — 5 of 5 security areas confirmed; 0 Critical or High findings open.**

PR governance disposition: **OWNER-WAIVED — PR #4 was merged without an independent GitHub review after its complete clean-checkout CI passed.**

## Browser and visual evidence

Playwright covers signed-out draft privacy, conversational case escalation, persistence/resume, auth/recovery/invitation/MFA, controlled API errors, customer/staff handoff, internal-note separation, responsive layouts, keyboard focus, accessibility, and overflow. Live inspection at 1440×1000 and 390×844 confirmed the drawer hierarchy, composer visibility, and mobile fit. The black development badge visible in local screenshots is the Next.js development toolbar and is not part of the production build.

Desktop evidence:

- [Help Center](evidence/desktop-help-center.png)
- [Conversational support drawer](evidence/desktop-help-drawer.png)
- [Customer conversation](evidence/desktop-customer-case.png)
- [Operations inbox](evidence/desktop-operations-inbox.png)
- [Staff case](evidence/desktop-operations-case.png)
- [Resolved customer conversation](evidence/desktop-resolved-customer-case.png)

Mobile evidence:

- [Help Center](evidence/mobile-help-center.png)
- [Conversational support drawer](evidence/mobile-help-drawer.png)
- [Empty chat history](evidence/mobile-empty-cases.png)
- [Controlled error](evidence/mobile-controlled-error.png)

## Known limits and disposition

- Fixture gateways and fictional transaction data are deterministic verification infrastructure, not real integrations.
- PR #2 and the Phase 2 closeout PR #4 passed clean-checkout CI and were squash-merged to `main`. Neither PR has a recorded GitHub review. The repository owner explicitly waived independent review for PR #4; this report records the governance exception without describing it as approval.
- Production still requires real provider selection, secret/configuration setup, deployment evidence, and operational review. Those are intentionally outside this local Phase 2 implementation.
- The host shell is Node 24.13.1; images and CI use the repository-pinned Node 24.18.0/npm 11.8.0.

Recurring cost change: **$0 observed**. No hosted service, paid API, production integration, or production user was created.

Disposition: **PASS — COMPLETE ON `main`.** PR #4 passed the complete clean-checkout CI gate and was squash-merged as `bbe20a4f44c1440c8a6098192142327946ea8030` under the recorded owner review waiver. No unresolved Critical or High code defect was found in the implemented scope. Live-provider integration and deployment remain separate production-readiness work.

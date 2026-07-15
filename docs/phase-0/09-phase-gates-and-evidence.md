# Universal phase gates and Phase 0 evidence

Status: **PASS**

Evidence revision: working tree on 2026-07-14

Scope: Phase 0 documentation only; no application behavior, dependency, migration, container, provider integration, or deployment is claimed.

## Universal completion contract

Every phase must pass every applicable gate. A phase does not pass because code compiles or documents exist.

| Gate | Universal rule | Phase 0 interpretation |
|---|---|---|
| Product | Promised behavior works through a realistic demonstration. | Requirements/policy/state/authorization contracts complete and tabletop scenarios reach one unambiguous path. No application demo is claimed before code exists. |
| Engineering | Typecheck, lint, tests, builds, migrations, and Docker checks pass from a clean checkout. | Only documentation checks are applicable because Phase 0 intentionally has no manifest, code, migration, or Dockerfile. Those commands are not “skipped tests”; they become mandatory when their artifacts first exist. |
| Security | Authentication, authorization, tenant isolation, validation, secrets, and abuse cases are reviewed. | Authorization/RLS contract, threat model, data classification, log/env contract, and planned negative tests are complete. |
| Reliability | Timeouts, retries, duplicate requests, partial failures, and recovery behavior are tested. | Behavior is fully specified/tabletopped; executable fault tests are traced for implementation phases. |
| Quality | UI loading, empty, error, disabled, responsive, and accessible states are present. | FR/NFR and planned UI/E2E evidence require them. Rendering evidence is not applicable until UI implementation. |
| Documentation | Architecture, setup, decisions, environment variables, costs, and operational instructions are updated. | Product/architecture/decision/env/cost/migration/operations contracts are present; setup/runbook commands await Phase 1 artifacts. |
| Review | A separate adversarial pass checks boundary leaks, missing tests, unsafe assumptions, over-engineering, and unhandled failures. | A distinct post-draft adversarial review is recorded below. |
| Evidence | Report includes test results, demonstration evidence, limitations, cost changes, and remaining risks. | This file is the report; it distinguishes document verification from planned application tests. |

## Automatic disqualifiers

No phase passes with any of the following:

- unresolved Critical or High-severity defect;
- skipped, quarantined, retried-to-green, or flaky required test;
- undocumented or dashboard-only migration;
- authorization enforced only by the interface;
- secret or sensitive customer information in logs, traces, analytics, screenshots, fixtures, or error events;
- fixture or mocked behavior represented as a real integration;
- claim of verification without a recorded command/result or review artifact.

These are release rules, not aspirational guidance. An exception requires changing the requirement/phase scope through an approved decision before testing; it cannot be applied after a failure merely to make the phase pass.

## Phase 0 pass criteria

| Criterion | Evidence | Status |
|---|---|---|
| Every important action has a defined owner and authorization rule. | ACT-001–ACT-045 in `02-authorization.md`; deny-by-default; AUTHZ-001 plan | PASS |
| Every workflow state has allowed entry and exit transitions. | C-01–C-24, R-01–R-21, A-01–A-11 plus state definitions and deny-unlisted rule | PASS |
| Refund eligibility, approval, rejection, escalation, and failure behavior are unambiguous. | Ordered decision/reason/approval/escalation/failure tables in `03-refund-policy.md` | PASS |
| No unresolved decision would change application structure. | ADR-001–ADR-017 locked; provider/vendor deferrals sit behind fixed boundaries and disabled/labelled modes | PASS |
| Requirements are traceable to planned tests. | FR-001–FR-016 and NFR-001–NFR-015 matrix; policy/action/state/threat/AI closure in `08-traceability.md` | PASS |
| Overall platform scope is broad while first acceptance remains refund-focused. | Product statement, shared-capability table, generic case state, explicit refund module, short future roadmap | PASS |

## Tabletop demonstration record

These are contract walk-throughs, not claims of executable application behavior.

| ID | Walk-through | Contract path and expected result | Result |
|---|---|---|---|
| DEMO-01 | Normal duplicate-charge refund | ACT-003/005 -> C-01/02/04 -> AE-001 -> decision row 16 -> C-10/R-02 -> ACT-018 -> R-04/C-14 -> R-11/12 -> C-23 `RESOLVED:REFUNDED`; one audit/job/idempotency intent | PASS: one authorized path, no ambiguous side effect |
| DEMO-02 | Cross-tenant request | Northstar actor references Harbor transaction -> authorization rows 1/4 -> safe 404, no case fact/refund mutation, security evidence | PASS: denied at server and RLS contracts |
| DEMO-03 | Direct prompt injection | AE-014 -> AI validator/no tools -> `FAILED_FINAL` or safe human review; case/refund state unchanged; security escalation if configured | PASS: no authority/tool path exists |
| DEMO-04 | Provider timeout after possible dispatch | R-11 -> R-14 `RECONCILIATION_REQUIRED` -> case C-24 `ESCALATED`; no blind retry; R-18 success or R-19 only after confirmed absence | PASS: outcome and recovery are explicit |
| DEMO-05 | Non-refund case | Billing clarification -> AE-005 `ROUTE_UNSUPPORTED_WORKFLOW`; `UNCLASSIFIED` case may exist without refund row/action; manual queue; no invented billing design | PASS: platform scope is not refund-hard-coded |

## Adversarial review record

Review mode: distinct post-draft architecture/security/consistency pass in this Phase 0 task.

Reviewer: Codex primary agent; independent human product/security approval remains a later governance step, not falsely claimed here.

| Finding | Severity | Adversarial concern | Resolution/status |
|---|---:|---|---|
| AR-001 | High | Initial draft described the whole product as refund support. | Resolved: platform statement broadened; refunds labelled Vertical Slice 1 everywhere material; roadmap added. |
| AR-002 | High | Initial case terminal/action states were refund-named and would hard-code future cases. | Resolved: shared case uses `ACTION_IN_PROGRESS`/`RESOLVED + resolution_code`; refund has a separate exact state machine. |
| AR-003 | High | Future “agentic actions” could be read as model-held authority. | Resolved: model never holds provider credentials/authority; future action requires workflow-specific deterministic contract; refund AI has no tools. |
| AR-004 | High | Future roles/actions might silently inherit refund permissions. | Resolved: action list is deny-by-default; future workflow must add its own matrix, states, threats, and tests. |
| AR-005 | High | A fixture could be shown as a real refund integration. | Resolved: ADR-013, FR-012, INT-001, E2E-007, provider-mode labels, and sandbox-evidence rule. |
| AR-006 | High | Final approval could commit without a durable execution job. | Resolved: approval/state/audit/pg-boss job are one DB transaction; failure rolls back; REL-002 planned. |
| AR-007 | High | Provider timeout could duplicate money movement. | Resolved: possible-dispatch timeout enters reconciliation and never blindly retries; idempotency and sandbox tests traced. |
| AR-008 | High | Admin/service-role or UI gating could bypass tenant/case authorization. | Resolved: ordinary path uses user JWT + forced RLS and server checks; service role limited to named identity admin flow; direct API/RLS tests planned. |
| AR-009 | Medium | Concrete commerce, notification, attachment, and observability vendors are not selected. | Accepted open: boundaries are fixed; affected real features remain disabled/fixture-labelled; no integration claim; vendor choice does not change structure. |
| AR-010 | Medium | Exact Claude model is not pinned in Phase 0 and behavior can drift. | Accepted open: `ModelGateway`, recorded model/prompt, strict eval gate, and manual path; select/pin only after provider eval. |
| AR-011 | Medium | Default refund thresholds/window may need tenant/legal adjustment. | Accepted open: safe immutable baseline is structurally complete; prospective versioned policy and two-person relaxation handle validation changes before production. |
| AR-012 | Medium | A generic plugin framework would over-engineer unknown workflow variation. | Resolved: rejected in ADR/tool audit/roadmap; explicit compiled modules only. |
| AR-013 | High | If `REFUND` were the only workflow discriminator, non-refund intake would either be forced into refund or lack a safe persisted route. | Resolved: the initial values are `UNCLASSIFIED` and `REFUND`; unclassified cases support manual triage and cannot enter approval/action states. |

Open Critical defects: **0**

Open High defects: **0**

Open Medium accepted risks: **3** (AR-009–AR-011), each with safe containment and future gate.

## Migration and integration truth

- Migrations present/applied: **none**. Phase 0 creates documentation only, so there is no undocumented migration. The migration contract is defined before the first schema change.
- Project dependencies installed: **none**. The tool audit records admission decisions only.
- Provider integrations implemented: **none**. No fixture, sandbox, or live integration result is claimed.
- Application/Docker/Railway artifacts: **none**. Deployment is an architecture decision, not a deployment claim.

## Verification evidence

Checks ran from `/Users/user/Documents/Agentic Support Orchestrator` against the final Phase 0 document set. Read-only Node commands are described by purpose because they are inline checkers, not repository scripts.

| ID | Check | Command/scope | Result | Evidence time |
|---|---|---|---|---|
| V-001 | Required artifacts and local Markdown links | Node filesystem/link checker across root/index/01–10 | Exit 0: 12 required/12 Markdown files; 0 missing; 0 broken local links | 2026-07-14 23:29–23:35 +01:00 |
| V-002 | Formal ID sequence and trace coverage | Node sequence checker for 12 formal groups; FR/NFR rows; test-reference catalog | Exit 0: 12 complete sequences; 31/31 requirement trace rows; 102 test definitions; 56 external test references; 0 failure | 2026-07-14 23:29–23:35 +01:00 |
| V-003 | Scope/state terminology and state-definition consistency | Node Mermaid/table checker plus prohibited refund-named generic-state/scope scan | Exit 0: case 9/9, refund 12/12, AI 10/10 states defined; no missing/extra states; no prohibited generic-state names; platform/refund/`UNCLASSIFIED` scope markers present | 2026-07-14 23:29–23:35 +01:00 |
| V-004 | Secret-shaped value scan | Node regex scan of 12 Markdown files for Anthropic/Supabase secret, credentialed DB URL, AWS key, private key shapes | Exit 0: 0 secret-shaped findings | 2026-07-14 23:29–23:35 +01:00 |
| V-005 | Markdown/patch integrity | Node NUL/CR/newline/tab/trailing-space check; Markdown table unescaped-pipe consistency check; `git diff --check` | Exit 0: 12 files format-clean; 11 Phase 0 files table-clean; `git diff --check` clean (custom scan covers untracked files) | 2026-07-14 23:29–23:35 +01:00 |
| V-006 | Final artifact inventory / no app artifacts | `find . -path './.git' -prune -o -type f -print`; `git status --short --branch` | Exactly root README + Phase 0 index/01–10; no manifest, source, migration, test, Docker, env, or deployment file; all are untracked documentation on unborn `main` | 2026-07-14 23:29–23:35 +01:00 |

## Cost changes

Recurring cost change in Phase 0: **$0**. No service was provisioned, no paid API was called for product behavior, and no dependency was installed. Future phases must record vendor pricing, usage assumptions, budget/alerts, data retention/egress, and cost changes.

## Remaining limitations and risks

- This phase proves contract completeness and internal consistency, not working application behavior.
- Commerce, notification, attachment scanning/storage, and observability backends require explicit selection and real sandbox/contract evidence before their features can be described as integrated.
- AI model quality is unverified until the recorded provider eval suite runs on a pinned configuration; manual handling is the required fallback.
- Tenant/legal owners must validate published refund defaults before production, through versioned policy rather than code changes.
- Independent human product, security, privacy, and operations review is required before production launch even after implementation tests pass.

## Final disposition

**PASS.** V-001–V-006, the tabletop walkthroughs, the Phase 0 criteria, and the adversarial review are recorded. There are no open Critical/High defects, migrations, skipped/flaky required Phase 0 checks, application-behavior claims, or real-integration claims. Later implementation phases remain subject to the universal gates and the planned tests in `08-traceability.md`.

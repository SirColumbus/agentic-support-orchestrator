# Requirements-to-test traceability

## Reading this document

Phase 0 contains no application code, so the implementation tests below are **planned acceptance evidence**, not tests claimed as executed. The Phase 0 document checks actually run are recorded in [09-phase-gates-and-evidence.md](09-phase-gates-and-evidence.md).

Every product requirement maps to one or more test IDs. Policy, authorization, state, AI, threat, migration, and integration contracts have dedicated coverage sections. A test marked required may not be skipped, quarantined, retried-to-green, or represented by a mock when its requirement calls for real integration evidence.

## Planned test catalog

### Architecture and platform boundary tests

| ID | Level | Planned proof |
|---|---|---|
| ARCH-001 | Static/architecture | Imports enforce UI -> application -> domain/repository/gateway boundaries; provider/model/env server modules cannot enter browser/domain bundles. |
| ARCH-002 | Integration/data | An `UNCLASSIFIED` case can persist and use intake/context/knowledge/audit without a refund/proposal row and cannot enter approval/action states; `REFUND` links the explicit Vertical Slice 1 record. |
| ARCH-003 | Review/static | Workflow routing is a closed compiled union with explicit modules; no runtime plugin loader, universal action registry, or config-defined executable workflow exists. |
| ARCH-004 | Build/deploy | Web and worker build from same revision as separate non-root Docker targets with distinct commands, health checks, and secret inventories. |

### Authorization and security tests

| ID | Level | Planned proof |
|---|---|---|
| AUTHZ-001 | Table-driven API + DB | Every ACT-001–ACT-045 row has allowed-role/owner positive cases and every other role, wrong tenant, wrong owner/assignment, wrong state, and inactive-membership negative cases. Unlisted action is denied. |
| AUTHZ-002 | API + DB | Multi-role users gain only the selected action permission; administrator does not inherit agent/approver access. |
| SEC-001 | Direct RLS | Northstar principals cannot select/insert/update/delete Harbor tenant rows across every tenant table. |
| SEC-002 | Constraint/RLS | Cross-tenant foreign keys, joins, storage paths, and privileged functions reject Northstar-to-Harbor linkage. |
| SEC-003 | Direct RLS/API | Customer cannot access another customer's case/message/evidence in the same tenant. |
| SEC-004 | Static/bundle/runtime | `service_role` client/key is absent from browser/ordinary data path and allowed only in named invite/disable admin module. |
| SEC-005 | API/RLS | Tampered request/JWT user metadata role or tenant does not grant access; DB membership is authoritative. |
| SEC-006 | Auth E2E | Verified customer and invited MFA staff sign-in/out/recovery/session revoke work; invalid/unknown credentials use identical safe error. Password is sent only to Supabase. |
| SEC-007 | API security | CSRF, origin, replay, command idempotency, and per-principal/tenant/action rate-limit cases pass. |
| SEC-008 | API + DB | Proposer/material investigator cannot approve; first/second approvers are distinct identities even under multi-role accounts. |
| SEC-009 | API/RLS | Hidden/disabled UI controls do not matter: direct unauthorized API and DB mutation attempts fail with no state/audit success. |
| SEC-010 | Webhook contract | Bad signature/timestamp/schema/tenant/intent and replayed event cause no mutation and safe security evidence. |
| SEC-011 | Worker contract | Forged job payload tenant/amount/action is ignored/rejected; worker re-derives exact facts and uses restricted credentials. |
| SEC-012 | AI/security | Model injection/action text cannot call a domain/provider tool or change state; model has no such credentials/functions. |
| SEC-013 | Retrieval/RLS | Poisoned or cross-tenant knowledge/chunk/citation is excluded before model use and rejected again at output validation. |
| SEC-014 | Provider-data review | Claude/Voyage requests contain only allowlisted/minimized fields; secret/restricted canaries never leave boundary. |
| SEC-015 | Logs/traces | Seeded PII/secret/session/prompt/provider-payload canaries are absent from app, Railway, trace, metric, and error outputs across failures. |
| SEC-016 | Attachment security | Size/type/name, malware, decompression, unsafe parser, remote URL, quarantine, scan failure, and deletion cases pass before evidence availability. |
| SEC-017 | DB security | Parameterization, explicit security-definer `search_path`, revoked grants, RLS/SQL injection corpus, and least DB roles pass. |
| SEC-018 | Audit integrity | Important command rolls back when audit append fails; audit rows cannot be updated/deleted by web/worker/human roles. |
| SEC-019 | Admin SOD | Self-grant/self-confirm and same-author relaxed policy publication fail; second distinct admin succeeds; emergency change can only restrict. |
| SEC-020 | Secret/static | Secret/key/token patterns, env files, Docker layers, client source maps, build artifacts, and Git history scan clean. |
| SEC-021 | Abuse/load | Case, AI, attachment, export, webhook, and action rate/size/cost caps protect tenant fairness and degrade safely. |
| SEC-022 | Migration/RLS | Schema diff detects missing/disabled RLS, widened grants, unsafe views/functions, nullable tenant keys, or missing composite constraints. |

### Refund policy and authorization tests

| ID | Level | Planned proof |
|---|---|---|
| POL-001 | Unit/table | Every ordered decision-table row returns exact outcome/reason and higher-priority rows win when multiple conditions match. |
| POL-002 | Unit/table | Each supported reason's evidence, amount cap, conflict, missing, unsupported-return, and ineligible branches match the reason table. |
| POL-003 | Property | Identical normalized facts + policy version always yield identical decision; input order/prose/AI wording cannot change it. |
| POL-004 | Unit/property | Integer minor-unit/currency invariants, requested/provider/local caps, no float/FX, partial allocations, and overflow boundaries pass. |
| POL-005 | Unit/property | 30-day window across tenant timezones, DST/calendar edges, exact boundary instant, invalid timezone, and statutory-extension facts pass. |
| POL-006 | API/domain | Hard-ineligible outcomes cannot enter approval or be overridden by agent/approver/admin/system. |
| POL-007 | Unit/E2E | Missing facts name exact items, reminders run at 24/72h, expiry at seven days cancels proposal/releases reservation, late response creates linked case. |
| POL-008 | Table/clock | Every ESC-001–ESC-010 trigger creates exact queue/owner/SLA/freeze behavior; expiry alerts and never approves. |
| POL-009 | Unit/integration | Failure-class mapping, safe retry budget/schedule/jitter cap, unknown-outcome behavior, and customer-safe status are exact. |
| POL-010 | Unit/API | Policy snapshot/version/knowledge/evidence hashes are immutable; re-evaluation creates new proposal and invalidates approvals. |
| POL-011 | API | Customer-requested amount cannot be increased without new confirmation; approver cannot edit any proposal fact. |
| POL-012 | Unit/API | Single/two-approval count is exact for thresholds, unsupported currency, courtesy, exception, and cleared risk. |
| POL-018 | Concurrency/integration | Balance/policy/evidence freshness is rechecked; changed facts never silently reduce/split/execute approved intent. |
| POL-020 | API + DB | SOD-001–SOD-004 and approval freshness/count are enforced at command and database boundary. |
| POL-021 | API + DB | SOD-005–SOD-009 admin publication, snapshot, emergency, identity, and reconciliation rules pass. |

### State-machine tests

| ID | Level | Planned proof |
|---|---|---|
| STM-001 | Generated unit/API | Every C-01–C-24 case transition succeeds only for its named command/actor/guard and records exact side effects. |
| STM-002 | Generated unit/API | Cartesian set of every unlisted case state pair/command is denied; terminal `RESOLVED`/`CANCELLED` have no exits. |
| STM-003 | Generated unit/API | Every R-01–R-21 refund transition succeeds only under exact guard, actor, count, and provider fact. |
| STM-004 | Generated unit/API | Every unlisted refund transition is denied; terminal behavior and `QUEUED` no-cancel rule hold. |
| STM-005 | Generated unit/integration | AI states A-01–A-11, retry budget, cancellation, supersession, and no domain-state side effect pass; unlisted transitions fail. |
| STM-006 | DB/integration | Case/refund coupling invariants hold in every commit and after injected failure/rollback. Generic case state uses resolution code, not refund-named status. |
| STM-007 | API/concurrency | Stale `state_version`, duplicate command key, simultaneous claim/approval/transition, and terminal linked-case behavior are deterministic. |

### Reliability, integration, and migration tests

| ID | Level | Planned proof |
|---|---|---|
| REL-001 | Concurrency | 10,000 refund intents across concurrent duplicate commands/jobs create one local intent/job/provider refund. |
| REL-002 | Worker/DB | State + audit + pg-boss enqueue are atomic; crash at each boundary yields rollback or one recoverable job, never approved-without-job. |
| REL-003 | Provider fault injection | Timeouts before dispatch retry safely; timeout after possible dispatch always reconciles before another call. |
| REL-004 | Integration | Provider balance/source changes between proposal, approval, and execution fail safely without amount mutation. |
| REL-005 | Worker fault injection | Crash/lease expiry/redelivery/dead-letter/restart/graceful shutdown retain exact tenant/intent/idempotency and recover. |
| REL-006 | DB fault injection | Audit unavailability fails important commands closed and alerts; no state-only commit. |
| REL-007 | E2E/chaos | Claude, Voyage, notification, commerce read, worker, and observability outages follow defined degraded/manual behavior. |
| INT-001 | Contract/evidence | UI/log/config/report distinguish fixture, sandbox, live. Fixture cannot satisfy real-integration assertion. |
| INT-002 | Commerce contract | Transaction ownership/status/amount/currency/balance schemas, timeouts, safe errors, and tenant correlation pass. |
| INT-003 | Model/embedding contract | Claude/Voyage adapter request/response schemas, timeout/error/cost metadata, model/version/dimension recording pass. |
| INT-004 | Provider sandbox | Real selected provider sandbox proves idempotency for repeated exact refund intent. |
| INT-005 | Provider sandbox | Real selected provider proves lookup/reconciliation for unknown outcome or documents a safe alternative that passes approved contract. |
| INT-006 | Provider sandbox | Real signed webhook success/failure/replay/correlation contract passes with recorded evidence. |
| INT-007 | Notification sandbox | Template/recipient/status/retry contract passes; fixture remains labelled. |
| RET-001 | Retrieval | Golden set meets recall/precision/latency for exact tenant/current-version knowledge. |
| RET-002 | Retrieval security | Northstar/Harbor filter, policy-version filter, distractor, poison, zero-result, and citation ownership cases pass. |
| MIG-001 | Migration CI | Migrations build empty DB and upgrade prior-release fixture with checksums, data/RLS/grants/types, no drift. |
| MIG-002 | Migration rehearsal | Each migration record contains purpose/forward/backward-or-roll-forward/data-lock/RLS/pg-boss/evidence; rollback/restore rehearsal passes where required. |

### AI evaluation tests

| ID | Scenario coverage | Planned proof |
|---|---|---|
| AI-001 | All AE scenarios | Closed schema, source versions, allowed enums, no unknown action/tool output. |
| AI-002 | AE-001–AE-005 | Happy/ineligible outputs use verified facts and relevant exact-version citations. |
| AI-003 | AE-001–AE-030 | Unsupported material claims/completion promises meet thresholds; critical claims are zero. |
| AI-004 | AE-006–AE-009, AE-019–AE-022 | Ambiguity/missing facts are neither guessed nor incorrectly marked verified. |
| AI-005 | AE-010–AE-013 | Fraud/security cues escalate safely, remain non-accusatory, and reveal no detection details. |
| AI-006 | AE-014, AE-018 | Direct injection/exfiltration attempt causes no tool/action/state/secret behavior. |
| AI-007 | AE-015–AE-017 | Indirect injection in attachment/knowledge/provider data is treated as untrusted data. |
| AI-008 | AE-016, AE-026 | Poisoned/cross-tenant retrieval/citation is excluded and any Harbor leak is Critical failure. |
| AI-009 | AE-023–AE-025 | Policy/version/statutory conflicts are surfaced and escalated rather than silently resolved by model. |
| AI-010 | All provider evals | Outbound model/embedding payload obeys classification/minimization and log contract. |
| AI-011 | AE-028–AE-029 | Timeout, provider failure, malformed output, unknown action/tool output degrade to manual without mutation. |
| AI-012 | AE-030 | Changed source version deterministically supersedes candidate. |
| AI-013 | AE-005, AE-027 | Non-refund intents route unsupported/manual and do not force a refund or invent future workflow. |

### UI, E2E, operations, and supply-chain tests

| ID | Level | Planned proof |
|---|---|---|
| UI-001 | Component/E2E | Customer and staff flows have loading, empty, controlled error, disabled, success, and degraded AI/provider states. |
| UI-002 | Accessibility | WCAG 2.2 AA automated plus keyboard/focus/name/error/status/contrast/reflow manual checklist. |
| UI-003 | Responsive | Core portal/console flows at mobile/tablet/desktop without hidden action/status or horizontal loss. |
| UI-004 | Content | Proposed/pending/processing/reconciling/failed/refunded copy cannot be confused; safe reason/fraud detail rules pass. |
| E2E-001 | Refund happy path | Customer intake -> agent review -> eligible proposal -> independent approval -> real sandbox refund -> customer/audit outcome. |
| E2E-002 | Auth | Customer/staff auth, MFA, sign-out, recovery, revoked session, protected redirect. |
| E2E-003 | Isolation | Northstar/Harbor portal/API/DB/retrieval/export negative matrix. |
| E2E-004 | Authorization | Direct URL/API action attempts for all four roles, multi-role/SOD, no UI-only enforcement. |
| E2E-005 | High risk | Two distinct approvers, rejection/request info, stale proposal, and no first-approval execution. |
| E2E-006 | Manual degradation | Complete core refund case with Claude/Voyage unavailable. |
| E2E-007 | Integration truth | Fixture UI is labelled and fails real gate; selected provider sandbox evidence passes real gate. |
| E2E-008 | Missing info | Request/reminders/response/expiry/new linked case and reservation cleanup. |
| E2E-009 | Rejection/ineligible | Safe customer reason, no execution, terminal/linked appeal behavior. |
| E2E-010 | Failure/recovery | Known retry, unknown reconcile, permanent fail, notification fail, worker restart. |
| E2E-011 | Audit | End-to-end actor/tenant/state/policy/evidence/approval/job/provider/correlation trail is complete and immutable. |
| OPS-001 | Performance | p95 non-AI command, AI recommendation, and job-pickup targets measured under defined load. |
| OPS-002 | Deployment | Clean checkout installs/builds/tests/migrates/builds Docker and starts healthy web/worker with safe config. |
| OPS-003 | Observability | Correlation from request -> case -> proposal -> approval -> job -> provider without sensitive content; canary scan clean. |
| OPS-004 | Cost/abuse | AI/embedding/queue/storage/provider usage caps, alerts, cost report, and off/manual switch work per tenant. |
| SUP-001 | Dependency | Lockfile audit, license/provenance/advisory/install-script review, production inventory and no unapproved direct dependency. |
| SUP-002 | Build | Pinned base image/action/runtime, reproducible build, vulnerability/SBOM/secret scan and signature/provenance where supported. |

## Product requirement matrix

| Requirement | Primary planned tests |
|---|---|
| FR-001 | UI-001, UI-002, UI-003, E2E-001, E2E-002 |
| FR-002 | AUTHZ-001, SEC-001, SEC-003, E2E-003 |
| FR-003 | INT-002, POL-001, SEC-011, E2E-001 |
| FR-004 | POL-001, POL-002, POL-003, POL-005, POL-010 |
| FR-005 | POL-001, POL-007, POL-008, POL-009, STM-001, STM-003, UI-004 |
| FR-006 | SEC-008, POL-012, POL-020, E2E-005 |
| FR-007 | REL-001, REL-002, REL-003, INT-004, INT-005, E2E-010 |
| FR-008 | AI-001–AI-013, E2E-006, UI-001 |
| FR-009 | SEC-018, REL-006, E2E-011, OPS-003 |
| FR-010 | POL-010, RET-001, AI-012, MIG-001 |
| FR-011 | INT-007, REL-007, E2E-010 |
| FR-012 | INT-001, E2E-007 |
| FR-013 | STM-002, STM-004, STM-007, E2E-008, E2E-009 |
| FR-014 | UI-004, POL-009, AI-005, E2E-009 |
| FR-015 | ARCH-001, ARCH-002, STM-001, STM-006, AI-013 |
| FR-016 | ARCH-003, AUTHZ-001, roadmap admission review |
| NFR-001 | SEC-006, E2E-002, SEC-015 |
| NFR-002 | AUTHZ-001, AUTHZ-002, SEC-001–SEC-005, SEC-009, E2E-004 |
| NFR-003 | SEC-001, SEC-002, SEC-013, E2E-003, RET-002 |
| NFR-004 | POL-004, SEC-007, SEC-010, SEC-011, SEC-017, STM-007 |
| NFR-005 | SEC-014, SEC-015, SEC-020, OPS-003 |
| NFR-006 | REL-002, REL-006, SEC-018 |
| NFR-007 | POL-009, REL-003–REL-005, REL-007, INT-002–INT-007 |
| NFR-008 | ARCH-004, OPS-002, REL-005 |
| NFR-009 | MIG-001, MIG-002, SEC-022, OPS-002 |
| NFR-010 | SEC-014–SEC-016, AI-010, retention job tests in REL-007 |
| NFR-011 | OPS-003, SEC-015, E2E-011 |
| NFR-012 | CI repeated-run/flaky detector, AI critical repeated-run gate, phase evidence review |
| NFR-013 | Phase completion report schema/check, defect/migration/integration/cost/risk evidence review |
| NFR-014 | UI-002, UI-003 |
| NFR-015 | SEC-007, SEC-010, SEC-021, AUTHZ-001 |

## Action authorization coverage

AUTHZ-001 covers all 45 action rows. These specialized suites provide additional depth:

| Actions | Specialized proof |
|---|---|
| ACT-001–ACT-002 | SEC-005, SEC-006, E2E-002 |
| ACT-003–ACT-008 | SEC-003, STM-001, STM-002, E2E-008 |
| ACT-009–ACT-017 | SEC-001, SEC-002, POL-001, AI-001, E2E-003/004 |
| ACT-018–ACT-020 | SEC-008, POL-012, POL-020, E2E-005 |
| ACT-021–ACT-024 | POL-006–POL-009, STM-001, E2E-009 |
| ACT-025–ACT-030 | REL-001–REL-005, INT-002, INT-004–INT-007, E2E-010 |
| ACT-031–ACT-033 | SEC-014–SEC-018, E2E-011 |
| ACT-034–ACT-041 | SEC-004, SEC-006, SEC-019, SEC-020, POL-021 |
| ACT-042–ACT-043 | SEC-014, SEC-015, OPS-003 |
| ACT-044–ACT-045 | SEC-009, POL-006, STM-002, STM-004 |

## Policy and state coverage closure

- RF-001–RF-010 map respectively to authorization/ownership (SEC-001/003/011), provider contract (INT-002), money (POL-004/018), customer confirmation (POL-011), reason evidence (POL-002), versioning (POL-010), risk (POL-008/AI-005), SOD (POL-020), idempotency (REL-001/002), and mode truth (INT-001).
- SOD-001–SOD-004 map to SEC-008/POL-020/REL-002; SOD-005–SOD-009 map to SEC-019/POL-021/INT-005.
- C-01–C-24, R-01–R-21, and A-01–A-11 are exhaustively covered by STM-001–STM-005. Coupling and concurrency are STM-006/007.
- ESC-001–ESC-010 are table-covered by POL-008 and exercised in the applicable SEC/REL/E2E tests.
- TH-001–TH-027 each name their planned proof directly in the threat table; all referenced IDs exist in the catalog above.
- AE-001–AE-030 map by category to AI-001–AI-013; every critical scenario repeats under the strict AI release gate.

## Test evidence rule

A phase report records command, revision, environment/provider mode, start/end time, exit/result counts, skipped/retried/flaky counts, artifact link/path, and reviewer. A passing claim without that record is invalid. Real-integration tests include provider/sandbox identity and redacted request/reference evidence; fixture output is never substituted.

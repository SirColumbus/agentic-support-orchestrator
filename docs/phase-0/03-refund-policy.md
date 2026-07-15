# Refund policy, approvals, escalation, and failure contract

This is the workflow-specific contract for **Vertical Slice 1 / Initial Workflow: refunds**. It does not define the overall product or authorize later billing, delivery, account, bug, feature, subscription, return, or exchange actions.

## Policy principles

1. Authentication and tenant/customer ownership are preconditions, not eligibility signals. A caller cannot learn whether another tenant's transaction exists.
2. Eligibility is deterministic and versioned. AI may extract/suggest facts but cannot supply a verified fact merely by asserting it.
3. Eligibility, authorization, and execution are separate decisions owned by the policy engine, human approver(s), and refund worker respectively.
4. Every money value is integer minor units plus an exact ISO currency. No float arithmetic or live FX is used.
5. No approval may override a hard-ineligible condition. New verified facts require a new proposal version and fresh evaluation/approval.
6. The provider's transaction/refund status is authoritative for money movement; the local store is authoritative for workflow, approval, and audit history.

## Baseline published policy `POLICY-DEFAULT-1`

Tenant administrators may create future immutable versions, but a missing value never becomes permissive.

| Setting | Baseline value | Safe missing-value behavior |
|---|---|---|
| Refund window | 30 calendar days from provider `captured_at` through 23:59:59 in the tenant timezone | Ineligible until a valid policy is published |
| Maximum amount | Provider-confirmed refundable balance and customer-requested amount, whichever is lower | No proposal |
| Single-approver limits | USD 50,000 minor; EUR 50,000 minor; GBP 40,000 minor | Limit `0`, therefore two approvals |
| Standard approval count | 1 distinct approver | 2 distinct approvers |
| High-risk approval count | 2 distinct approvers | 2 distinct approvers |
| Customer information timeout | 7 calendar days | 7 calendar days |
| Information reminders | 24 and 72 elapsed hours after request | Same |
| Approval freshness | 24 elapsed hours from the last deterministic evaluation until final approval | Re-evaluate and create a new proposal version |
| Known-safe refund attempts | Initial attempt plus at most 5 retries at +1m, +5m, +30m, +2h, +12h | Stop and fail final |
| AI analysis attempts | Initial attempt plus 2 retries at +10s and +60s | Manual path; AI `FAILED_FINAL` |

The refund window comparison uses the capture timestamp normalized to the tenant's configured IANA timezone. A missing/invalid tenant timezone blocks policy publication; Northstar defaults to `Africa/Lagos` only in seeded demo data, not as a global assumption.

## Required proposal facts

| ID | Fact | Authoritative source | Rule |
|---|---|---|---|
| RF-001 | Tenant, customer, case, and transaction identity | Auth membership, case DB, `CommerceGateway` | All must correlate; caller input is never sufficient. |
| RF-002 | Transaction status and captured time | `CommerceGateway` | Must be captured/settled; authorization/pending/void transactions are not refundable. |
| RF-003 | Currency, captured amount, prior refunds, refundable balance | `CommerceGateway` plus local reservations | Currency must match and amount must fit both provider balance and unreserved local balance. |
| RF-004 | Customer requested amount | Customer message/form | Agent may reduce with rationale but cannot increase without new customer confirmation. |
| RF-005 | Canonical reason and reason evidence | Verified provider facts and accepted evidence | Must satisfy the reason table below. |
| RF-006 | Policy version and evaluation time | Published policy store | Version is immutable and tenant-scoped. |
| RF-007 | Fraud/security flags and disposition | Deterministic signals plus recorded risk review | Active flags block ordinary approval. AI suspicion alone is labelled unverified. |
| RF-008 | Proposal creator/material investigators | Append-only audit/assignment records | Used for separation of duty. |
| RF-009 | Idempotency intent | Domain service | Unique to tenant + transaction + proposal version; reused for every retry. |
| RF-010 | Provider capability/mode | Integration configuration | `fixture`, `sandbox`, or `live`; must be visible and immutable in execution evidence. |

## Supported reason table

The policy engine uses these canonical codes. Free text is evidence, never a new rule.

| Reason | Minimum verified evidence | Eligible amount | Additional rule | If rule is not met |
|---|---|---|---|---|
| `DUPLICATE_CHARGE` | Two distinct captured transactions for the same customer, merchant, currency, and amount within 24 hours; one identified as the duplicate | Up to the duplicate transaction's refundable balance and requested amount | No delivered goods/service uniquely associated with the duplicate | `ESCALATED_RISK` when facts conflict; otherwise `INELIGIBLE_REASON_NOT_PROVEN` |
| `NOT_RECEIVED` | Promised delivery time passed and provider/carrier record shows not delivered, lost, or returned to sender | Eligible undelivered line allocation, tax, and policy-permitted shipping, capped by requested/balance | A delivered scan or customer mismatch is a conflict | `NEEDS_INFO` if evidence absent; `ESCALATED_POLICY_DATA_CONFLICT` if sources disagree |
| `DEFECTIVE_NOT_AS_DESCRIBED` | Customer description plus required attachment/diagnostic configured for item category; item is refundable under policy | Eligible affected line allocation, capped by requested/balance | If a physical return is required, returns are outside this slice | `NEEDS_INFO`, or `INELIGIBLE_REQUIRES_UNSUPPORTED_RETURN` when return is mandatory |
| `SERVICE_NOT_DELIVERED` | Delivery/activation deadline passed and provider entitlement/usage shows no delivery/consumption | Eligible service allocation, capped by requested/balance | Partially consumed service uses policy-defined allocation, never AI arithmetic | `NEEDS_INFO` or `ESCALATED_POLICY_DATA_CONFLICT` |
| `CANCELLED_BEFORE_FULFILLMENT` | Provider confirms cancellation and no fulfillment/consumption | Unfulfilled captured amount, capped by requested/balance | Pending authorization is voided, not refunded | `INELIGIBLE_NOT_CAPTURED` or `NEEDS_INFO` |
| `COURTESY` | Published policy permits it and agent gives a specific rationale | Amount within published courtesy cap, requested amount, and refundable balance | Always two approvals | `INELIGIBLE_COURTESY_NOT_ALLOWED` or `ESCALATED_POLICY_CONFIGURATION` |
| `OTHER` | Free-text explanation | None automatically | No generic catch-all eligibility | `ESCALATED_POLICY_UNCOVERED_REASON` |

Provider-computed line allocations are preferred. If the provider does not supply allocations, a deterministic tenant-published allocation formula must exist and be test-covered; otherwise the case escalates rather than using AI or manual arithmetic.

## Ordered refund decision table

Rules are evaluated top-to-bottom and stop at the first matching terminal row. `ACTION_DENIED` and `RETURN_EXISTING` are command outcomes, not new case states.

| Priority | Condition | Decision | Case/refund action | Owner |
|---:|---|---|---|---|
| 1 | Unauthenticated, inactive membership, wrong tenant/customer, or disallowed role | `ACTION_DENIED` | No mutation; safe 401/403/404; security event where appropriate | Authorization layer |
| 2 | Exact idempotency key already exists | `RETURN_EXISTING` | Return the existing safe result; do not create or execute another refund | Domain service |
| 3 | Distinct active/succeeded proposal/refund overlaps the same transaction balance | `ESCALATED_DUPLICATE_CONFLICT` | Freeze new proposal; reconcile reservations/provider status | Agent + integration operator |
| 4 | Transaction is confirmed to belong to another tenant/customer | `ACTION_DENIED` | Hide existence; no case fact is copied; security event | Authorization layer |
| 5 | Transaction cannot be found after a corrected reference/authoritative lookup | `INELIGIBLE_TRANSACTION_NOT_FOUND` | Agent closes no-refund with safe reason | Agent |
| 6 | Transaction is authorization/pending/void/failed rather than captured/settled | `INELIGIBLE_NOT_CAPTURED` | No refund; explain that no captured payment is refundable | Agent |
| 7 | Requested/proposed amount <= 0, currency missing/mismatched, or amount exceeds customer request | `INELIGIBLE_INVALID_AMOUNT` | Reject proposal creation | Policy engine |
| 8 | Amount exceeds provider balance or locally unreserved balance, or refundable balance is zero | `INELIGIBLE_EXCEEDS_BALANCE` | Reject proposal; refresh provider facts | Policy engine |
| 9 | Required policy version is absent, corrupt, unpublished, expired without successor, or its authoritative rules conflict | `ESCALATED_POLICY_CONFIGURATION` | Freeze proposal; no approval | Administrator policy owner |
| 10 | Suspected account takeover, cross-tenant manipulation, forged evidence/webhook, prompt-injection attempt with action intent, or other security indicator | `ESCALATED_SECURITY` | Contain affected capability; preserve safe evidence; no approval | Security-capable administrator |
| 11 | Fraud indicator is active or provider risk facts conflict | `ESCALATED_RISK` | Risk review; no ordinary approval | Risk-qualified approver |
| 12 | Required proposal fact/evidence is missing but obtainable | `NEEDS_INFO` | Name missing items and start seven-day timer | Agent/approver |
| 13 | Canonical reason evidence does not meet the supported-reason table | Reason-specific `INELIGIBLE_*` or `ESCALATED_*` | Follow reason-table result | Policy engine/agent |
| 14 | Capture is outside the published window and no verified statutory extension exists | `INELIGIBLE_OUTSIDE_WINDOW` | Close no-refund with dates and safe explanation | Agent |
| 15 | Provider/policy/knowledge sources disagree on a material fact | `ESCALATED_POLICY_DATA_CONFLICT` | Freeze proposal; resolve authoritative fact | Agent + policy owner |
| 16 | All facts, reason, timing, amount, and risk rules pass | `ELIGIBLE` | Create immutable proposal version and compute approval count | Policy engine |

An approver cannot transform rows 5–15 into `ELIGIBLE`. Resolving an escalation changes/verifies facts or publishes a prospective policy; the agent then creates a new proposal version and the table runs again.

## Approval decision table

| Condition after eligibility | Required authorization | Result |
|---|---|---|
| Supported currency and amount <= its single-approver limit; standard reason; no exception or cleared risk | One approver distinct from proposer and every material investigator | First valid approval is final authorization |
| Amount above single-approver limit | Two approvers, all distinct from proposer/investigators and each other | First approval records intent only; second authorizes |
| Currency absent from threshold map | Two distinct approvers | No FX comparison |
| `COURTESY`, verified statutory/policy exception, or risk flag that was reviewed and cleared | Two distinct approvers; cleared risk also requires one `risk_reviewer` capability | Same proposal snapshot reviewed by both |
| Active fraud/security flag or unresolved policy/data conflict | No approval permitted | Escalation remains open |
| Hard-ineligible outcome | No approval permitted | Proposal cannot enter approval |
| Proposal/fact/policy/evidence changes after any approval | Existing approvals invalidated; new proposal version and full fresh approval | No approval carries forward |
| Final approval occurs >24 hours after last deterministic evaluation | Re-evaluate and create new proposal version | Stale approval cannot execute |

Approver choices are exact:

- `APPROVE`: attests that the immutable proposal is eligible, accurate, within authority, and sufficiently evidenced.
- `REJECT`: terminal for the proposal; requires an allowed internal reason and safe customer explanation.
- `REQUEST_INFORMATION`: cancels the proposal version, invalidates approvals, names missing facts, and moves the case to `NEEDS_INFO`.
- `ESCALATE`: cancels/freeze-invalidates the proposal as defined by the trigger and routes to a named queue.

Approvers cannot edit amount, currency, transaction, reason, evidence, customer, or policy version.

## Amount reservation and concurrency

1. Proposal submission locks the local transaction-intent row and computes `available = provider_refundable_balance - active_local_reservations`.
2. A valid pending proposal reserves its exact amount. A DB transaction prevents two concurrent proposals from reserving the same balance.
3. Rejection, cancellation, expiry, or supersession releases the reservation atomically.
4. Final approval records the approval snapshot and pg-boss job in the same DB transaction. There is no externally visible approved-without-job gap.
5. The worker refreshes provider facts. If the provider balance is now lower, it does not reduce or split the approved amount; it enters `FAILED_FINAL`/escalation for a new decision.
6. The stable idempotency key is derived from non-PII identifiers (`tenant_id`, provider transaction ID hash, proposal version ID) and is unique locally. It is sent to providers that support idempotency.

## Escalation rules

Elapsed-time SLA begins when the escalation event commits. Every escalation record contains trigger, queue, owner, due time, frozen proposal version, safe customer status, and allowed resolutions.

| ID | Trigger | Queue/owner | SLA | Immediate action | Allowed resolution |
|---|---|---|---:|---|---|
| ESC-001 | Cross-tenant attempt, suspected account takeover, forged webhook/evidence, secret exposure, or successful/attempted AI action manipulation | Security / security-capable administrator | Acknowledge 15 min | Freeze affected user/integration/refund capability as proportionate; preserve redacted evidence | Contain and return case to review, reject safely, revoke access, or declare incident |
| ESC-002 | Active fraud signal, duplicate-charge facts conflict, unusual velocity, identity mismatch | Risk / risk-qualified approver | 4 hours | Freeze proposal; do not reveal fraud logic to customer | Clear with evidence (then two approvals), request info, or reject |
| ESC-003 | High amount/courtesy/exception requires second approval | Approval / second distinct approver | 24 hours | Keep reservation; no execution | Approve, reject, request info, or escalate |
| ESC-004 | Missing/corrupt/unpublished policy, uncovered reason, or material policy/data conflict | Policy / administrator policy owner plus case approver | 24 hours | Freeze/cancel proposal; retain original snapshot | Correct future policy and re-evaluate, identify authoritative fact, or reject current case |
| ESC-005 | Customer evidence missing | Customer / assigned agent | 7 days | Send specific request; reminders at 24h and 72h | Resubmit with facts or expire/cancel |
| ESC-006 | Provider outcome unknown after dispatch | Reconciliation / worker + integration operator | Start within 15 min | Stop retries; query provider by idempotency/reference | Mark succeeded, safely requeue after confirmed absence, or fail final |
| ESC-007 | Permanent provider error or known-safe retry budget exhausted | Operations / integration administrator + agent | 4 hours | Mark refund `FAILED_FINAL`; case `ESCALATED`; never claim success | Correct config and create controlled recovery job if same approved intent remains valid, or close no-refund/new case |
| ESC-008 | pg-boss oldest ready job >60s, worker unhealthy, or dead-letter growth | Operations / administrator | 15 min | Alert; pause new final approvals if execution safety/capacity is uncertain | Restore worker, drain safely, or emergency-disable refunds |
| ESC-009 | AI output conflicts with deterministic policy, lacks citation, or contains injection behavior | AI review / assigned agent; security owner if malicious | 4 hours (security uses ESC-001) | Discard AI recommendation; manual path remains open | Continue manually, correct knowledge, or file eval defect |
| ESC-010 | Audit append fails for important action | Operations/security / administrator | Immediate | Entire command rolls back | Restore audit storage and retry original user command |

If an SLA expires, the item remains frozen and alerts the administrator; expiry never implies approval. Customer messaging says review is delayed, not that the refund succeeded.

## Failure classification and behavior

| Failure class | Examples | Retry? | State/result | Owner and recovery |
|---|---|---|---|---|
| Caller/auth failure | Invalid session, wrong role/tenant/state | No | No mutation; safe 401/403/404/409 | Caller corrects request; security investigates patterns |
| Validation failure | Bad amount, unsupported currency shape, missing reference | No automatic | No proposal or `NEEDS_INFO` only through explicit command | Customer/agent corrects input |
| Policy engine unavailable/invalid | Code exception, missing version | No decision retry inside command | Transaction rolls back or `ESCALATED_POLICY_CONFIGURATION`; no approval/execution | Policy/engineering owner restores and reruns |
| AI/retrieval/model failure | Timeout, invalid schema, Voyage/Claude unavailable | Initial +2 safe AI retries | AI run `FAILED_FINAL`; case remains manually actionable | Agent continues manually; AI ops investigates |
| Database/audit/atomic enqueue failure | Transaction abort, audit insert failure, job insert failure | Whole command may be retried with command idempotency | No partial state; client gets safe retry response | Application/DB owner |
| Known-safe provider transient before dispatch or explicit no-op error | Connection refused before request, `429`, retriable `5xx` with known non-acceptance | Initial +5 bounded retries, same key | `FAILED_RETRYABLE` then `QUEUED`; after budget `FAILED_FINAL` | Worker then operations escalation |
| Unknown provider outcome | Timeout/disconnect after possible acceptance | Never blind retry | `RECONCILIATION_REQUIRED` | Reconciler queries exact intent first |
| Permanent provider rejection | Invalid provider account, forbidden operation, non-retriable constraint | No | `FAILED_FINAL`; case `ESCALATED` | Config owner/agent; new decision only if facts change |
| Notification failure | Email/SMS provider timeout | Bounded notification-only retries | Domain state unchanged | Notification operator; UI remains source of truth |
| Webhook invalid/replayed | Bad signature, timestamp, nonce, schema, mismatch | No processing | No domain mutation; security event | Security/integration owner |
| Worker crash mid-job | Process death | pg-boss lease/retry under same idempotency key | Resume/retry according to known/unknown dispatch marker | Worker/reconciler |

For provider `Retry-After`, the next attempt is the later of the policy schedule and provider value, capped at 24 hours; a larger delay becomes an operations escalation. Retry jitter is 0–20% and does not change the maximum attempt count.

## Customer-facing outcome rules

| Internal outcome | Customer-safe message intent |
|---|---|
| `NEEDS_INFO` | Name only the information needed and the response deadline. |
| Hard ineligible | Explain the applicable transaction/date/amount/policy fact and next support option; do not imply approver discretion. |
| Risk/security escalation | Say the request needs additional review; do not expose detection signals or accuse the customer. |
| Pending approval | Say the request is under review; never say the refund is issued. |
| Rejected | Give the allowed policy reason and appeal/new-information path. |
| Queued/processing | Say authorization is complete and processing has started; include no guaranteed settlement date unless provider supplies one. |
| Unknown/reconciliation | Say processing status is being confirmed and no new request is needed. |
| Failed final | Say the refund was not completed and support is reviewing next steps. |
| Succeeded | Say the provider accepted/completed the refund, exact amount/currency, provider reference/date, and provider-supplied settlement expectation. |
| Reversed | State the verified reversal fact and open a linked case; do not rewrite the original success history. |

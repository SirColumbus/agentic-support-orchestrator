# Case, refund, and AI-workflow state machines

The **case** machine is workflow-neutral and reusable by later support verticals. `workflow_type = UNCLASSIFIED` supports manual triage but cannot enter `PENDING_APPROVAL` or `ACTION_IN_PROGRESS`; `workflow_type = REFUND` selects the first workflow-specific policy and refund machine. A case does not require a refund row. The refund and AI machines below are the complete Vertical Slice 1 contract. Future workflows must add their own action state machine rather than renaming refund states or introducing a generic workflow DSL.

## Global transition rules

- State is changed only by a named domain command in the tables below. Generic `PATCH status`, direct browser table writes, model tool calls, and administrative SQL are forbidden.
- The command checks authentication, tenant membership, role/capability, ownership/assignment, separation of duty, current state, expected record version, and payload schema.
- Each successful transition increments `state_version` and atomically appends an audit event containing tenant, resource, from/to, command, actor, reason, correlation ID, and timestamp.
- A repeated command with the same command idempotency key returns the original result. A stale `state_version` returns `409` with no mutation.
- Terminal states have no exit transition. New facts create a linked case/proposal/run.
- Every transition not explicitly listed is denied and test-generated as a negative case.

## Shared case state machine

```mermaid
stateDiagram-v2
    [*] --> DRAFT: create_case
    DRAFT --> SUBMITTED: submit_case
    DRAFT --> CANCELLED: cancel_draft
    SUBMITTED --> IN_REVIEW: claim_case
    SUBMITTED --> NEEDS_INFO: request_information
    SUBMITTED --> CANCELLED: cancel_unclaimed_case
    NEEDS_INFO --> SUBMITTED: provide_information
    NEEDS_INFO --> CANCELLED: cancel_or_expire
    IN_REVIEW --> NEEDS_INFO: request_information
    IN_REVIEW --> PENDING_APPROVAL: submit_proposal
    IN_REVIEW --> ESCALATED: escalate_case
    IN_REVIEW --> RESOLVED: close_without_action
    IN_REVIEW --> CANCELLED: accept_cancellation
    PENDING_APPROVAL --> ACTION_IN_PROGRESS: final_approval_and_enqueue
    PENDING_APPROVAL --> NEEDS_INFO: approver_requests_information
    PENDING_APPROVAL --> ESCALATED: escalate_proposal
    PENDING_APPROVAL --> RESOLVED: reject_proposal
    ESCALATED --> IN_REVIEW: resolve_to_review
    ESCALATED --> NEEDS_INFO: resolve_to_information_request
    ESCALATED --> ACTION_IN_PROGRESS: reconcile_or_resume_action
    ESCALATED --> RESOLVED: resolve_case
    ACTION_IN_PROGRESS --> RESOLVED: action_succeeded
    ACTION_IN_PROGRESS --> ESCALATED: action_needs_intervention
    CANCELLED --> [*]
    RESOLVED --> [*]
```

### Case state definitions

| State | Meaning and allowed entry | Allowed exits |
|---|---|---|
| `DRAFT` | Created by an authorized customer for self or agent for a verified tenant customer; not yet in the support queue | `SUBMITTED`, `CANCELLED` |
| `SUBMITTED` | Entered from `DRAFT` on submission or `NEEDS_INFO` when requested information is provided; awaiting/under initial queue triage | `IN_REVIEW`, `NEEDS_INFO`, `CANCELLED` |
| `NEEDS_INFO` | Entered when agent/approver names required facts, or escalation resolution requires customer facts; any proposal version is cancelled | `SUBMITTED`, `CANCELLED` |
| `IN_REVIEW` | Entered when an agent atomically claims a submitted case or an escalation returns verified facts for a fresh decision | `NEEDS_INFO`, `PENDING_APPROVAL`, `ESCALATED`, `RESOLVED`, `CANCELLED` |
| `PENDING_APPROVAL` | Entered only when the workflow's assigned agent submits a complete, eligible, snapshotted action proposal | `ACTION_IN_PROGRESS`, `NEEDS_INFO`, `ESCALATED`, `RESOLVED` |
| `ESCALATED` | Entered from review/approval for a named policy/risk/security issue, or from action execution for reconciliation/final failure; an owner and SLA are mandatory | `IN_REVIEW`, `NEEDS_INFO`, `ACTION_IN_PROGRESS`, `RESOLVED` |
| `ACTION_IN_PROGRESS` | Entered after workflow-required authorization and atomic action-job creation, or when an exact authorized intent safely resumes | `RESOLVED`, `ESCALATED` |
| `RESOLVED` | Terminal: the workflow records an exact `resolution_code` and structured outcome. Refund codes are `REFUNDED`, `NO_REFUND_INELIGIBLE`, `NO_REFUND_REJECTED`, or `NO_REFUND_FAILED`. | None; reversal, appeal, or new facts create a linked case |
| `CANCELLED` | Terminal: customer/agent cancels in an allowed pre-approval state or the information deadline expires | None; later contact creates a linked case |

### Case transitions

| ID | From -> To | Command and authorized actor | Guard | Atomic side effects |
|---|---|---|---|---|
| C-01 | `[*] -> DRAFT` | `create_case`; customer self or agent for verified customer | Active tenant/customer; request valid | Case + creator/on-behalf-of audit |
| C-02 | `DRAFT -> SUBMITTED` | `submit_case`; draft creator | Order reference ownership verified enough for intake; required intake fields present | Submission event + AI-analysis job (AI enqueue failure does not fail submission; recorded degraded mode) |
| C-03 | `DRAFT -> CANCELLED` | `cancel_draft`; draft creator | No proposal | Cancel reason + audit |
| C-04 | `SUBMITTED -> IN_REVIEW` | `claim_case`; tenant agent | Unassigned or authorized reassignment; optimistic lock | Assignment + SLA + audit |
| C-05 | `SUBMITTED -> NEEDS_INFO` | `request_information`; agent claiming atomically | Named missing fields | Assignment + request + deadline/reminder jobs + audit |
| C-06 | `SUBMITTED -> CANCELLED` | `cancel_unclaimed_case`; owning customer | Unclaimed; no proposal/reservation | Cancel + queued notification cancellation + audit |
| C-07 | `NEEDS_INFO -> SUBMITTED` | `provide_information`; owning customer or assigned agent recording customer response | At least one requested item supplied; payload scanned/validated | Message/evidence + clear deadline + submit audit; policy reruns later |
| C-08 | `NEEDS_INFO -> CANCELLED` | `cancel_or_expire`; customer, assigned agent on verified request, or timer worker | Customer cancellation or seven-day deadline; no approved refund | Proposal cancellation/reservation release + audit + safe notification |
| C-09 | `IN_REVIEW -> NEEDS_INFO` | `request_information`; assigned agent | Named fact missing | Cancel draft proposal/reservation if any + deadline + audit |
| C-10 | `IN_REVIEW -> PENDING_APPROVAL` | `submit_proposal`; assigned agent | A compiled workflow other than `UNCLASSIFIED` defines the action; decision `ELIGIBLE`; complete immutable snapshot; refund amount reservation succeeds | Proposal `PENDING_APPROVAL` + workflow reservation + review queue job + audit |
| C-11 | `IN_REVIEW -> ESCALATED` | `escalate_case`; assigned agent or deterministic rule | Trigger maps to named queue/owner/SLA | Freeze draft/proposal as defined + escalation + audit/alert |
| C-12 | `IN_REVIEW -> RESOLVED` | `close_without_action`; assigned agent | Workflow-specific exact no-action decision/reason; no authorized action | `resolution_code` + safe response/notification job + audit; refund uses `NO_REFUND_INELIGIBLE` |
| C-13 | `IN_REVIEW -> CANCELLED` | `accept_cancellation`; assigned agent | Verified customer request; no pending/approved proposal | Release reservation + audit/notification |
| C-14 | `PENDING_APPROVAL -> ACTION_IN_PROGRESS` | `approve_proposal`; final distinct approver | Workflow snapshot fresh, required approval count/SOD pass; refund reservation/balance valid | Approval(s) + final-approval event + workflow action `QUEUED` + pg-boss job + case state + audit in one transaction |
| C-15 | `PENDING_APPROVAL -> NEEDS_INFO` | `request_proposal_information`; eligible approver | Named missing/materially unclear fact | Cancel proposal and approvals + release reservation + request/deadline + audit |
| C-16 | `PENDING_APPROVAL -> ESCALATED` | `escalate_proposal`; eligible approver or rule | Named trigger/owner/SLA | Freeze/cancel proposal per trigger + release reservation if invalidated + audit |
| C-17 | `PENDING_APPROVAL -> RESOLVED` | `reject_proposal`; eligible approver | Allowed workflow rejection reason/rationale; SOD | Proposal `REJECTED` + release workflow reservation + resolution code + safe close/notification + audit |
| C-18 | `ESCALATED -> IN_REVIEW` | `resolve_to_review`; escalation owner | Resolution recorded; no still-approved execution intent | Close escalation + cancel stale proposal + fresh review audit |
| C-19 | `ESCALATED -> NEEDS_INFO` | `resolve_to_information_request`; escalation owner/agent | Specific customer facts needed | Close escalation + request/deadline + audit |
| C-20 | `ESCALATED -> ACTION_IN_PROGRESS` | `resume_exact_action`; integration operator/system | Existing exact authorized workflow intent; provider confirms resume is safe; authorization remains valid | Close escalation + action `QUEUED` + job + audit; workflow parameters unchanged |
| C-21 | `ESCALATED -> RESOLVED` | `reconcile_success`; worker | Authenticated provider proves exact workflow action success | Action success + workflow resolution code + provider reference + close/audit/notification; refund uses `REFUNDED` |
| C-22 | `ESCALATED -> RESOLVED` | `resolve_without_action`; risk/policy/integration decision owner | Rejection/hard ineligible or confirmed no execution and no valid recovery | Release workflow reservation + no-action/failure resolution code + safe close + audit/notification |
| C-23 | `ACTION_IN_PROGRESS -> RESOLVED` | `record_action_success`; worker | Provider success correlates to exact tenant/authorized intent and workflow result | Action success + resolution code + close + audit + notification; refund verifies amount/currency and uses `REFUNDED` |
| C-24 | `ACTION_IN_PROGRESS -> ESCALATED` | `action_needs_intervention`; worker/rule | Unknown outcome, permanent failure, or retry budget exhausted under workflow contract | Workflow reconciliation/final-failure state + named escalation + audit/alert |

## Refund workflow state machine

Approval is an event and audit record, not a free-standing externally mutable state. Final approval and `QUEUED` commit atomically; therefore the system cannot expose “approved but not scheduled.”

```mermaid
stateDiagram-v2
    [*] --> PROPOSED: create_proposal
    PROPOSED --> PENDING_APPROVAL: submit_eligible_proposal
    PROPOSED --> CANCELLED: withdraw_or_supersede
    PENDING_APPROVAL --> QUEUED: single_final_approval
    PENDING_APPROVAL --> PENDING_SECOND_APPROVAL: first_high_risk_approval
    PENDING_APPROVAL --> REJECTED: reject
    PENDING_APPROVAL --> CANCELLED: invalidate_or_request_info
    PENDING_SECOND_APPROVAL --> QUEUED: second_final_approval
    PENDING_SECOND_APPROVAL --> REJECTED: reject
    PENDING_SECOND_APPROVAL --> CANCELLED: invalidate_or_request_info
    QUEUED --> PROCESSING: worker_leases_job
    PROCESSING --> SUCCEEDED: provider_success
    PROCESSING --> FAILED_RETRYABLE: known_safe_transient
    PROCESSING --> RECONCILIATION_REQUIRED: outcome_unknown
    PROCESSING --> FAILED_FINAL: permanent_or_budget_exhausted
    FAILED_RETRYABLE --> QUEUED: scheduled_retry
    FAILED_RETRYABLE --> FAILED_FINAL: budget_or_permanent
    RECONCILIATION_REQUIRED --> SUCCEEDED: provider_found_exact_refund
    RECONCILIATION_REQUIRED --> QUEUED: provider_confirms_absent
    RECONCILIATION_REQUIRED --> FAILED_FINAL: cannot_safely_complete
    SUCCEEDED --> REVERSED: authenticated_provider_reversal
    CANCELLED --> [*]
    REJECTED --> [*]
    FAILED_FINAL --> [*]
    REVERSED --> [*]
```

### Refund state definitions

| State | Allowed entry | Allowed exits |
|---|---|---|
| `PROPOSED` | Agent creates a proposal version inside an assigned case; not yet reserved or approvable | `PENDING_APPROVAL`, `CANCELLED` |
| `PENDING_APPROVAL` | Eligible policy snapshot and reservation commit; awaits first/only approver | `QUEUED`, `PENDING_SECOND_APPROVAL`, `REJECTED`, `CANCELLED` |
| `PENDING_SECOND_APPROVAL` | First valid high-risk approval recorded; it alone has no execution authority | `QUEUED`, `REJECTED`, `CANCELLED` |
| `QUEUED` | Final approval, immutable approval snapshot, and pg-boss job commit atomically, or reconciliation safely requeues exact intent | `PROCESSING` |
| `PROCESSING` | Worker owns a lease and has revalidated snapshot/provider preconditions | `SUCCEEDED`, `FAILED_RETRYABLE`, `RECONCILIATION_REQUIRED`, `FAILED_FINAL` |
| `FAILED_RETRYABLE` | Known-safe transient failure with remaining retry budget | `QUEUED`, `FAILED_FINAL` |
| `RECONCILIATION_REQUIRED` | Request may have reached provider but outcome is unknown | `SUCCEEDED`, `QUEUED`, `FAILED_FINAL` |
| `SUCCEEDED` | Authenticated provider result proves exact refund success | `REVERSED` only |
| `REJECTED` | Terminal proposal rejection by an eligible approver | None |
| `CANCELLED` | Terminal proposal version withdrawn, expired, invalidated, superseded, or returned for facts before final approval | None |
| `FAILED_FINAL` | Terminal execution attempt cannot safely continue under the existing authorization | None; recovery requires linked case/new command as specified |
| `REVERSED` | Terminal authenticated provider reversal of a prior success | None; system creates linked case and preserves original history |

### Refund transitions

| ID | From -> To | Actor/trigger | Required guard and effect |
|---|---|---|---|
| R-01 | `[*] -> PROPOSED` | Assigned agent | Valid case/transaction; version records creator and facts |
| R-02 | `PROPOSED -> PENDING_APPROVAL` | Assigned proposer | Exact `ELIGIBLE` result; snapshot complete/fresh; reservation succeeds |
| R-03 | `PROPOSED -> CANCELLED` | Proposer/system | Withdrawn, superseded, case cancelled, or facts changed; reason required |
| R-04 | `PENDING_APPROVAL -> QUEUED` | First approver | Standard one-approval case; SOD/freshness pass; approval, job, case transition, and audit atomic |
| R-05 | `PENDING_APPROVAL -> PENDING_SECOND_APPROVAL` | First approver | Two approvals required; SOD/freshness pass; first approval recorded only |
| R-06 | `PENDING_APPROVAL -> REJECTED` | Eligible approver | Allowed reason/rationale; reservation released; case closes no-refund |
| R-07 | `PENDING_APPROVAL -> CANCELLED` | System from authorized info/escalation/invalidation command | Proposal no longer approvable; approvals invalidated; reservation released |
| R-08 | `PENDING_SECOND_APPROVAL -> QUEUED` | Second distinct approver | Distinct from proposer/investigators/first; risk capability if required; atomic final approval/job |
| R-09 | `PENDING_SECOND_APPROVAL -> REJECTED` | Eligible second approver | Allowed reason/rationale; all prior approval remains history only; release reservation |
| R-10 | `PENDING_SECOND_APPROVAL -> CANCELLED` | System from authorized info/escalation/invalidation command | New facts/staleness/request; invalidate approvals and release reservation |
| R-11 | `QUEUED -> PROCESSING` | Refund worker | Valid lease; exact job/snapshot; provider mode visible; mark dispatch phase before call |
| R-12 | `PROCESSING -> SUCCEEDED` | Refund worker/webhook reconciler | Authenticated exact provider success; reference/amount/currency match |
| R-13 | `PROCESSING -> FAILED_RETRYABLE` | Refund worker | Failure proven safe to retry; budget remains; next attempt recorded |
| R-14 | `PROCESSING -> RECONCILIATION_REQUIRED` | Refund worker | Possible dispatch but result unknown; stop blind retries |
| R-15 | `PROCESSING -> FAILED_FINAL` | Refund worker | Permanent response or safe retry budget exhausted; escalate case |
| R-16 | `FAILED_RETRYABLE -> QUEUED` | Timer/pg-boss worker | Due time reached; same intent/key/snapshot; no control disable |
| R-17 | `FAILED_RETRYABLE -> FAILED_FINAL` | Worker | Retry budget exhausted or later permanent fact; escalate case |
| R-18 | `RECONCILIATION_REQUIRED -> SUCCEEDED` | Reconciler | Provider proves exact refund exists/completed |
| R-19 | `RECONCILIATION_REQUIRED -> QUEUED` | Reconciler | Provider authoritatively confirms exact refund absent and retry is safe; same key |
| R-20 | `RECONCILIATION_REQUIRED -> FAILED_FINAL` | Reconciler/integration operator | Cannot prove success or safely retry, or provider rejects intent |
| R-21 | `SUCCEEDED -> REVERSED` | Authenticated webhook/reconciliation | Exact provider reversal fact; linked case created; original success audit unchanged |

`QUEUED` has no cancellation transition. Emergency disable prevents worker lease/provider dispatch and leaves the authorized job visibly queued until a two-person restore or an incident resolution creates a contract-defined new recovery decision. Administrators cannot silently erase authorization.

## AI recommendation workflow state machine

This LangGraph run is subordinate to the case and selected workflow machine. Its transitions cannot change case/action state and its tool allowlist contains retrieval/analysis operations only. The first evaluation corpus is refund-focused.

```mermaid
stateDiagram-v2
    [*] --> QUEUED: request_recommendation
    QUEUED --> RETRIEVING: worker_starts
    RETRIEVING --> ANALYZING: tenant_context_ready
    RETRIEVING --> FAILED_RETRYABLE: safe_failure
    ANALYZING --> VALIDATING: model_output_received
    ANALYZING --> FAILED_RETRYABLE: safe_failure
    VALIDATING --> AWAITING_HUMAN_REVIEW: schema_and_grounding_pass
    VALIDATING --> FAILED_RETRYABLE: retryable_invalid_output
    VALIDATING --> FAILED_FINAL: unsafe_or_budget_exhausted
    FAILED_RETRYABLE --> QUEUED: scheduled_retry
    FAILED_RETRYABLE --> FAILED_FINAL: budget_exhausted
    AWAITING_HUMAN_REVIEW --> COMPLETED: reviewer_records_disposition
    AWAITING_HUMAN_REVIEW --> SUPERSEDED: source_version_changed
    QUEUED --> CANCELLED: case_no_longer_needs_run
    RETRIEVING --> CANCELLED: case_no_longer_needs_run
    AWAITING_HUMAN_REVIEW --> CANCELLED: case_terminal
    COMPLETED --> [*]
    SUPERSEDED --> [*]
    CANCELLED --> [*]
    FAILED_FINAL --> [*]
```

### AI state definitions and exits

| State | Entry | Allowed exits |
|---|---|---|
| `QUEUED` | Authorized agent request or submission event creates a pg-boss AI job with IDs only | `RETRIEVING`, `CANCELLED` |
| `RETRIEVING` | Worker loads exact tenant/case/policy versions and tenant-filtered knowledge | `ANALYZING`, `FAILED_RETRYABLE`, `CANCELLED` |
| `ANALYZING` | Redacted, delimited evidence and citations are sent through `ModelGateway` | `VALIDATING`, `FAILED_RETRYABLE` |
| `VALIDATING` | Structured output is locally schema/safety/citation validated | `AWAITING_HUMAN_REVIEW`, `FAILED_RETRYABLE`, `FAILED_FINAL` |
| `FAILED_RETRYABLE` | Typed safe failure with remaining AI retry budget | `QUEUED`, `FAILED_FINAL` |
| `AWAITING_HUMAN_REVIEW` | Validated recommendation is visible and explicitly labelled advisory | `COMPLETED`, `SUPERSEDED`, `CANCELLED` |
| `COMPLETED` | Agent records accepted/edited/rejected disposition; any domain command is separately authorized | None |
| `SUPERSEDED` | Case, proposal, policy, knowledge, or provider fact version changed before review | None; a new run may be requested |
| `CANCELLED` | Case no longer requires the run or reaches terminal state before review | None |
| `FAILED_FINAL` | Unsafe output or retry budget exhausted; manual path remains available | None; a new run requires explicit request/new ID |

### AI transitions

| ID | From -> To | Guard/effect |
|---|---|---|
| A-01 | `[*] -> QUEUED` | Actor may view case; job contains case/run/tenant IDs, never raw message/evidence bodies |
| A-02 | `QUEUED -> RETRIEVING` | Worker re-derives tenant from case and loads exact versions |
| A-03 | `RETRIEVING -> ANALYZING` | At least the authoritative policy version loads; zero relevant chunks is an explicit input, not invented context |
| A-04 | `RETRIEVING/ANALYZING/VALIDATING -> FAILED_RETRYABLE` | Failure class is safe and budget remains; attempt/fingerprint recorded without content logging |
| A-05 | `ANALYZING -> VALIDATING` | Model returns a candidate structured recommendation; no candidate side effect is executed |
| A-06 | `VALIDATING -> AWAITING_HUMAN_REVIEW` | Schema valid; citation IDs belong to tenant/version; unsupported/contradictory claims flagged; output passes safety gate |
| A-07 | `VALIDATING -> FAILED_FINAL` | Prompt injection/action attempt, unsafe content, or exhausted invalid-output budget; alert when required |
| A-08 | `FAILED_RETRYABLE -> QUEUED/FAILED_FINAL` | Follow +10s/+60s retry schedule or stop after budget |
| A-09 | `AWAITING_HUMAN_REVIEW -> COMPLETED` | Authorized agent records disposition. Acceptance does not authorize or transition a workflow action. |
| A-10 | `AWAITING_HUMAN_REVIEW -> SUPERSEDED` | Any source version/hash no longer matches; old output remains audit history only |
| A-11 | Allowed nonterminal -> `CANCELLED` | Case terminal/no longer needs run; LangGraph/pg-boss cancellation is recorded |

## State coupling invariants

| Invariant | Required coupling |
|---|---|
| Case `PENDING_APPROVAL` | Exactly one current action proposal for the selected workflow awaits approval. In Vertical Slice 1 it is a refund `PENDING_APPROVAL` or `PENDING_SECOND_APPROVAL`. |
| Case `ACTION_IN_PROGRESS` | Exactly one current authorized action is queued/processing/retryable. In Vertical Slice 1 it is a refund `QUEUED`, `PROCESSING`, or `FAILED_RETRYABLE`; `RECONCILIATION_REQUIRED` moves the case to `ESCALATED`. |
| Case `RESOLVED` with `REFUNDED` | Exact refund is `SUCCEEDED`; if later `REVERSED`, a linked case records response while original case remains terminal. |
| Case `RESOLVED` with a no-refund code | No refund for that case is queued/processing/succeeded. Proposal is rejected/cancelled or execution failed final with no recovery. |
| Case `CANCELLED` | No pending/approved refund and all reservations released. |
| Refund `QUEUED` | Required approvals, approval snapshot, audit event, and pg-boss job exist from one transaction. |
| AI any state | It never satisfies an approval, policy fact verification, or domain-state precondition by itself. |

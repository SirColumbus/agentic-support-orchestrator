# Authorization and separation-of-duty contract

This matrix is complete for the shared platform administration/case capabilities and **Vertical Slice 1: refunds**. It is not a blanket permission model for every future support action. A future workflow is denied by default until it adds its important actions and authorization rows; role names may be reused, but refund authority is not inherited.

## Authorization model

Authorization is tenant-scoped RBAC plus resource attributes, state preconditions, separation of duty, and database enforcement. A request is allowed only when all checks succeed:

1. Supabase Auth verifies an active, non-anonymous user and the server verifies the current user rather than trusting client session data.
2. The user has an active membership for the resource's `tenant_id`.
3. The membership contains the action's required role/capability.
4. Resource ownership/assignment and current-state preconditions hold.
5. Separation-of-duty and approval-count rules hold.
6. The command passes schema, concurrency, and idempotency validation.
7. PostgreSQL RLS/privileges independently allow the data access.
8. The state mutation and audit event commit atomically.

The browser may hide or disable controls for usability, but it is not an authorization boundary.

## Human roles

| Role | Scope | Default data visibility | Does not inherit |
|---|---|---|---|
| `customer` | One or more explicit tenant memberships | Their own customer profile, cases, messages, attachments, and customer-safe outcomes | Queue access, internal notes, fraud signals, policy administration, approval, execution |
| `agent` | Explicit tenant membership | Tenant case queue and cases they claim/are assigned; minimum transaction/evidence data needed for investigation | Approval, policy publication, role administration, provider credentials |
| `approver` | Explicit tenant membership | Complete tenant proposals awaiting their review plus the necessary case/evidence/policy snapshot | Proposal authorship by default, provider execution, role/policy administration |
| `administrator` | Explicit tenant membership | Tenant configuration, membership, policy, knowledge metadata, integration health, redacted audit/security data | Customer/agent/approver case permissions merely by being an administrator |

Multiple roles may be assigned for small teams, but permissions are additive only after action-specific separation rules. The actor identity—not merely the selected role—must differ where the contract requires distinct people.

## Authentication decisions

- No anonymous application users. Customer email confirmation is required before case submission.
- Customers may use verified email/password or magic link. Staff accounts are invitation-only and MFA is required for `agent`, `approver`, and `administrator` memberships.
- Password credentials travel directly from the browser to Supabase Auth over HTTPS. They must never be posted to a Next.js Route Handler, Server Action, application log, analytics endpoint, or error tracker.
- Auth failure copy is generic (`Invalid email or password`) to prevent user enumeration.
- Protected pages and every API entry point verify the user server-side. Unverified or stale sessions receive a controlled signed-out/unauthorized response.
- Role and tenant authority comes from application-owned `memberships` rows, not mutable `user_metadata`, browser claims, request parameters, or UI state.
- Recovery, email change, and staff invitation callbacks use an allowlisted origin and one-time state/PKCE where supported. Sessions are revoked on password reset, account disablement, or high-risk role change.
- The Supabase service-role key is permitted only in a server-only admin client for the concrete staff invitation/disable flow. Normal web requests use the user's token; the browser can never import the service-role client.

## Permission notation

| Mark | Meaning |
|---|---|
| Own | The row belongs to the authenticated customer in the active tenant. |
| Assigned | The agent is currently assigned to the case, or atomically claims an unassigned tenant case. |
| Review | The approver has tenant access, the proposal awaits approval, and separation checks pass. |
| Tenant admin | Active administrator membership for that tenant; no implicit case access. |
| System | A named non-human principal with the least database/network capability for the job. |
| — | Forbidden, including through direct API/database calls. |

## Important-action permission matrix

Every action below has one accountable owner and an authorization rule. Any action not listed is denied by default until this contract and traceability are updated.

| ID | Important action | Accountable owner | Customer | Agent | Approver | Administrator | Non-human/system rule |
|---|---|---|---|---|---|---|---|
| ACT-001 | Sign in/out and manage own recovery | Identity owner | Self | Self | Self | Self | Supabase Auth only; app never handles password |
| ACT-002 | View/update own basic profile | Identity owner | Self, safe fields | Self | Self | Self | Server + RLS; role/tenant fields excluded |
| ACT-003 | Create case draft | Customer/agent creator | Own | For verified tenant customer | — | — | Server command; no AI creation |
| ACT-004 | View a case and customer-visible timeline | Case owner | Own | Tenant queue/assigned | Review | — unless separately case-role authorized | Server + RLS; cross-tenant/other-customer hidden |
| ACT-005 | Submit a case | Case creator | Own draft | Agent-created draft | — | — | State/ownership/provider-reference validation |
| ACT-006 | Add customer message/evidence | Message author | Own open case | Assigned, on-behalf-of clearly labelled | Review may add internal review note only | — | Malware scan before attachment availability |
| ACT-007 | Add internal note | Agent | — | Assigned | Review | — unless separately case-role authorized | Never included in customer/model context by default |
| ACT-008 | Cancel a case before approval | Customer | Own in allowed state | Assigned after customer request/duplicate verification | — | — | State machine; proposal cancelled atomically |
| ACT-009 | View tenant queue | Support lead/agent | — | Tenant membership | Pending-review queue only | Aggregate health only | Server + RLS; minimum columns |
| ACT-010 | Claim/unclaim/assign case | Agent | — | Atomic self-claim; lead capability for reassignment | — | Membership admin may manage staffing, not case assignment | Optimistic concurrency and audit |
| ACT-011 | Request missing information | Agent/approver at review | — | Assigned | Review | — | Named missing fields; state transition only |
| ACT-012 | Read verified transaction/refundable balance | Agent | Own customer-safe summary | Assigned | Review | Integration health only | `CommerceGateway`; tenant/customer correlation required |
| ACT-013 | Evaluate deterministic refund policy | Domain service | View safe result | Assigned | Review | Test policy draft only | Pure policy engine; immutable input/output recorded |
| ACT-014 | Request/view AI recommendation | Agent | — | Assigned | Review may view existing recommendation | Configure tenant AI policy only | Worker retrieves tenant-scoped, redacted context; advisory only |
| ACT-015 | Create/edit unsubmitted refund proposal | Agent proposer | — | Assigned | — | — | Amount cannot exceed verified balance; revision creates version |
| ACT-016 | Submit proposal for approval | Agent proposer | — | Assigned and eligible | — | — | Freezes proposal/policy/evidence snapshot |
| ACT-017 | Withdraw/invalidate proposal before approval | Agent/system | — | Original proposer/assigned agent with reason | Approver may request invalidation, not rewrite | — | System invalidates automatically if source facts change |
| ACT-018 | Approve a standard proposal | Approver | — | — even if same actor also approver and proposed/investigated | Review; distinct from proposer/material investigator | — unless separately approver-authorized and distinct | Atomic approval + audit; count/limit enforced |
| ACT-019 | Give second/high-risk approval | Second approver | — | — | Review; distinct from proposer, investigator, and first approver; risk capability where required | — unless separately qualified | Same immutable proposal version; no self/duplicate approval |
| ACT-020 | Reject a proposal | Approver | — | — | Review with allowed reason and rationale | — unless separately approver-authorized | Rejection is terminal for proposal; safe customer reason |
| ACT-021 | Escalate a case/proposal | Current case owner | — | Assigned | Review | Security/config escalation only | Deterministic rules may also escalate; owner/SLA required |
| ACT-022 | Resolve risk escalation | Risk-qualified approver | — | Provide facts only | Risk capability; may clear/reject/return, never skip approvals | Security admin resolves incident containment only | Resolution and evidence immutable/audited |
| ACT-023 | Resolve policy conflict | Policy owner + approver | — | Provide facts only | Decides active case only within published rules | Corrects/publishes prospective policy; cannot approve case by admin role | No retroactive snapshot mutation |
| ACT-024 | Close case with no refund | Agent/approver decision owner | — | Assigned for hard ineligible/withdrawn case | Rejection closes case | — | Required reason and customer-safe explanation |
| ACT-025 | Create refund execution job | Domain service | — | — | Approval command causes this only after final approval | — | System in same DB transaction; unique idempotency key |
| ACT-026 | Invoke refund provider | Refund worker | — | — | — | Emergency disable only | Dedicated worker principal; approved snapshot only; no user endpoint |
| ACT-027 | Retry a known-safe provider failure | Refund worker | — | View status | View status | Pause/disable integration | Bounded schedule, same idempotency key |
| ACT-028 | Reconcile unknown provider outcome | Refund worker/integration operator | — | Communicate status | Review result; no new approval if exact intent | Integration-health capability | Query first; requeue only after confirmed absence |
| ACT-029 | Record provider webhook/result | Webhook/worker | — | View scoped result | View scoped result | View health | Signature, timestamp/replay, schema, tenant, intent correlation |
| ACT-030 | Send customer notification | Notification worker | Receive own | Trigger only through domain event | — | Configure template | Queued; no secrets/internal/fraud detail; failures separate |
| ACT-031 | View case audit trail | Audit owner | Customer-safe own timeline | Assigned case events | Review case events | Redacted tenant audit with purpose | Append-only storage; sensitive-read audit |
| ACT-032 | Export case/customer data | Privacy operator | Request own export | — | — | Explicit privacy capability and recorded purpose | Async export, expiry, encryption, download audit |
| ACT-033 | Delete/redact customer content | Privacy operator | Request, not direct delete | — | — | Explicit privacy capability under retention/legal-hold rules | Tombstone/redaction preserves financial/audit integrity |
| ACT-034 | Invite/disable customer membership | Membership owner | Accept/leave | — | — | Tenant admin; commerce ownership proof | Supabase admin API through server-only client |
| ACT-035 | Invite/disable agent membership | Administrator | — | — | — | One tenant admin; cannot act on self | Revokes sessions/jobs access; audited |
| ACT-036 | Grant/revoke approver or administrator role | Two administrators | — | — | — | Propose; different admin confirms; no self-grant | RLS + DB procedure enforce two identities |
| ACT-037 | Draft policy/threshold change | Policy author | — | Suggest only | Suggest only | Tenant admin | Draft cannot affect decisions |
| ACT-038 | Publish policy or relax a control | Second administrator | — | — | — | Different admin from author confirms | Immutable version; validation and effective time |
| ACT-039 | Emergency-disable refunds/reduce limit | Incident administrator | — | — | — | One admin may only make policy more restrictive | Immediate, audited, notifies staff; restore needs two admins |
| ACT-040 | Draft/publish knowledge | Knowledge owners | — | Suggest correction | Review support impact | Draft; distinct admin publishes material changes | Versioned chunks; injection scan; tenant-scoped re-embedding |
| ACT-041 | Configure/rotate integration secret | Secret administrator | — | — | — | Explicit integration capability; cannot read existing secret back | Railway/Supabase secret store; server-only; rotation audit |
| ACT-042 | View operational logs/metrics | Operations administrator | — | Case-scoped UI only | Case-scoped UI only | Redacted operational capability | Logs contain IDs/status only, not content/secrets |
| ACT-043 | Access raw sensitive evidence | Case owner with purpose | Own upload | Assigned and necessary | Review and necessary | — unless privacy/security purpose | Step-up auth, purpose, time-bound access, read audit |
| ACT-044 | Change a domain state directly | Domain command owner | — | — | — | — | No generic endpoint/SQL operation; only named transition commands |
| ACT-045 | Override hard eligibility or approval | Nobody | — | — | — | — | Forbidden. Change prospective policy or create linked case with verified new facts. |

## Separation-of-duty rules

| ID | Rule | Enforcement |
|---|---|---|
| SOD-001 | A refund proposer or material investigator cannot approve that proposal. | Approval command compares actor ID with proposal creator and recorded material investigators; DB constraint/trigger rejects conflict. |
| SOD-002 | When two approvals are required, proposer, first approver, and second approver are three distinct identities. | Unique `(refund_proposal_id, approver_user_id)` plus command/DB checks. |
| SOD-003 | AI, web request code, administrator role, and customer role never count as an approver. | Approval table accepts only active tenant `approver` identities with MFA assurance. |
| SOD-004 | Only the worker invokes `CommerceGateway.refund`; it accepts an approval-snapshot ID, not free-form amount/customer parameters. | Network/API credentials exist only in worker runtime; gateway interface and integration tests. |
| SOD-005 | An administrator cannot grant themselves `approver`/`administrator`, confirm their own high-risk role change, or publish their own relaxed policy change. | Two-person pending-change records and DB procedure checks. |
| SOD-006 | A policy/threshold version cannot change an existing proposal snapshot. Re-evaluation cancels the old proposal and creates a new version requiring fresh approvals. | Immutable version foreign keys and transition command. |
| SOD-007 | Emergency action by one administrator may only disable execution or reduce permissions/limits. Restoring or relaxing requires a second administrator. | Policy-diff classifier and two-person publication path. |
| SOD-008 | No person may use a shared account. Staff actions require individual Supabase identities and MFA. | Identity policy, access review, audit anomaly detection. |
| SOD-009 | Reconciliation may establish provider fact but cannot fabricate approval or silently change intended amount/currency. | Reconciler is limited to exact idempotency intent and provider references. |

`Material investigator` means a person who authored/edited the proposal, selected or altered its evidence, amount, reason, transaction, policy-exception claim, or fraud disposition. Merely viewing, assigning, or adding a non-substantive note is not material.

## RLS and database-privilege contract

| Resource group | Customer policy | Staff policy | System policy |
|---|---|---|---|
| `tenants`, `memberships`, `profiles` | Select own active membership/profile only; no role fields writable | Select memberships necessary for tenant work | Admin procedures perform constrained membership mutations |
| `cases`, `case_messages`, `attachments` | `tenant_id` membership and `customer_user_id = auth.uid()`; only customer-safe rows/columns | Active tenant role plus queue/assignment rule | Worker reads by exact case/tenant ID for named job |
| `refund_proposals`, `approvals`, `refunds` | Customer-safe projection for own case; no direct mutations | Agent/approver role and action-specific state predicates | Dedicated functions/worker role perform constrained writes |
| `policy_versions`, `knowledge_documents/chunks` | No raw access | Published tenant versions needed for case work | Admin procedures publish; retrieval function requires tenant ID |
| `audit_events`, `security_events` | No raw table access | Case-scoped/redacted projection only where authorized | Append-only writer; privileged redacted query with purpose audit |
| `pgboss.*`, integration secrets | None | None | Worker/queue role only; secrets are not application tables |

Database requirements:

- RLS is enabled and forced on every tenant/user table in an exposed schema. A migration fails review if a new table lacks an explicit RLS decision.
- Every tenant-owned table has `tenant_id NOT NULL`; unique and foreign keys include `tenant_id` so a Northstar child row cannot reference a Harbor parent.
- Policies derive actor identity from `auth.uid()` and active database membership. They do not authorize from a caller-supplied tenant ID or user-editable JWT metadata.
- Browser and ordinary web-server data paths do not use `service_role`/`BYPASSRLS`. Privileged procedures have narrow grants, explicit `search_path`, input validation, tenant checks, and audit.
- Views exposed to users use `security_invoker = true` or are placed in an unexposed schema with revoked access.
- Direct table mutation is revoked for sensitive workflows. Named functions/commands enforce allowed columns, state version, and audit.
- AI retrieval requires `search_policy_chunks(tenant_id, policy_version_id, query_embedding, limit)`; the tenant and version filters are mandatory before ranking. Job payload tenant is re-derived from the referenced case rather than trusted alone.
- Northstar and Harbor tests query through customer, agent, approver, administrator, anonymous, web, and worker principals. Both positive and negative cases are required.

## Response semantics

| Condition | External behavior | Mutation |
|---|---|---|
| Not authenticated/session invalid | `401` or safe sign-in redirect | None |
| Authenticated but role/capability missing in same tenant | `403` with generic message | None |
| Resource belongs to another tenant/customer | `404`-equivalent response to avoid existence leak | None; security event may be recorded |
| State/version precondition failed | `409` with current safe state and refresh instruction | None |
| Valid request but policy facts incomplete | `422` with named safe missing fields | None except explicit `NEEDS_INFO` command |
| Rate limited | `429` and retry guidance | None |
| Internal/provider failure | Typed safe `5xx`/accepted background status; correlation ID | Only contract-defined failure transition, never a success claim |

## Access review

- Administrators review staff memberships, roles, MFA status, and integration capabilities at least quarterly and on staff departure.
- Approver and administrator grants expire or are re-attested every 90 days in production.
- Disabling a staff membership revokes sessions and prevents new work immediately; in-flight jobs use system principals and remain tied to the original actor/audit snapshot.
- Raw sensitive-evidence access and exports are reviewed monthly for anomalous volume or purpose.

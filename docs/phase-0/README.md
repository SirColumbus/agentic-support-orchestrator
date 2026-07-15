# Phase 0 — Product and Architecture Contract

Status: **PASS — approved baseline v1.0**

Baseline date: **2026-07-14**

Change rule: changes to a decision marked `LOCKED` require an ADR, updated traceability, and re-running the applicable Phase 0 gates.

## Purpose

This directory is the decision contract for the first production slice of Agentic Support Orchestrator. The word **must** is normative only when it appears in a numbered requirement, decision, policy rule, authorization row, transition row, or gate. Supporting prose explains those controls.

## Artifact register

| Artifact | Question it closes |
|---|---|
| [01-product-contract.md](01-product-contract.md) | What is being built, for whom, why, and how is success measured? |
| [02-authorization.md](02-authorization.md) | Who may perform every important action, under which ownership and separation rules? |
| [03-refund-policy.md](03-refund-policy.md) | When is a refund eligible, rejected, escalated, approved, executed, or failed? |
| [04-state-machines.md](04-state-machines.md) | Which case, refund, and AI-workflow transitions are legal? |
| [05-architecture-security.md](05-architecture-security.md) | Where are system and integration boundaries, and how are data and threats controlled? |
| [06-tool-audit.md](06-tool-audit.md) | Which tools and dependencies are kept, deferred, or rejected, and why? |
| [07-ai-evaluation.md](07-ai-evaluation.md) | How will AI behavior be evaluated across normal and adversarial cases? |
| [08-traceability.md](08-traceability.md) | Which planned tests prove each requirement and policy contract? |
| [09-phase-gates-and-evidence.md](09-phase-gates-and-evidence.md) | Did Phase 0 satisfy the universal and phase-specific gates, with recorded evidence? |
| [10-future-workflow-roadmap.md](10-future-workflow-roadmap.md) | Which workflows come after refunds, and which shared capabilities will they reuse without premature design? |

## Locked structure-shaping decisions

| ID | Decision | Status |
|---|---|---|
| ADR-001 | Build a multi-tenant B2B SaaS with an authenticated customer portal and an internal operations console. | `LOCKED` |
| ADR-002 | The product is a multi-tenant agentic customer-support operations platform. Deliver refund requests as Vertical Slice 1 without defining the overall product as a refund product. | `LOCKED` |
| ADR-003 | Use separate tenant-scoped `customer`, `agent`, `approver`, and `administrator` roles. An administrator does not inherit case/refund permissions. | `LOCKED` |
| ADR-004 | Use a modular monolith in one TypeScript repository, deployed as separate web and worker Docker services on Railway. | `LOCKED` |
| ADR-005 | Use Supabase for PostgreSQL, Auth, Row Level Security, and the pgvector extension. Authorization is enforced in orchestration and at the database boundary. | `LOCKED` |
| ADR-006 | Use LangGraph for resumable AI workflow progression and pg-boss for durable background execution. Domain state machines remain authoritative. | `LOCKED` |
| ADR-007 | Use Voyage embeddings plus tenant-filtered pgvector retrieval for versioned knowledge. | `LOCKED` |
| ADR-008 | Use Claude initially through a small provider-neutral `ModelGateway`; no domain module imports a model SDK. | `LOCKED` |
| ADR-009 | In Vertical Slice 1, AI is advisory and has no refund-execution tool. Platform-wide, model output never directly supplies authority or credentials: any future AI-requested action must pass a workflow-specific deterministic policy, authorization, approval, execution, and audit contract before a non-model worker acts. | `LOCKED` |
| ADR-010 | Every refund requires at least one human approver distinct from the proposer; defined high-risk cases require two distinct approvers. | `LOCKED` |
| ADR-011 | A system worker alone calls the commerce/refund provider after an immutable approval snapshot and an atomically created job. | `LOCKED` |
| ADR-012 | Northstar Commerce is the primary fictional tenant; Harbor Retail is the isolation-canary tenant in every authorization, RLS, retrieval, and E2E suite. | `LOCKED` |
| ADR-013 | A provider adapter, fixture, or sandbox is named and visibly labelled as such. It cannot be described as a live/real integration without recorded contract-test evidence against that provider. | `LOCKED` |
| ADR-014 | SQL migrations are the only production schema-change mechanism. Applied migrations are immutable and every migration carries forward, rollback/mitigation, RLS, and data-impact notes. | `LOCKED` |
| ADR-015 | Phase completion requires the universal gates and fails on any disqualifier listed in the completion contract. Compilation alone is never proof of behavior. | `LOCKED` |
| ADR-016 | Shared platform modules are case intake, customer/account/order context, knowledge retrieval, deterministic policy, approval, controlled tool execution, escalation, and audit. Refund-specific policy/state lives in a refund workflow module; a generic plugin framework is explicitly deferred. | `LOCKED` |
| ADR-017 | Initial `case.workflow_type` values are `UNCLASSIFIED` and `REFUND`. `UNCLASSIFIED` supports safe manual triage but cannot create an action proposal; future automated workflow values require an explicit compiled module and contract. | `LOCKED` |

## Closed assumptions for Vertical Slice 1

The following defaults remove structural ambiguity while remaining tenant-configurable through versioned policy:

- All money is stored as integer minor units with ISO 4217 currency; floating-point money and implicit currency conversion are forbidden.
- A refund is executed only against a captured/settled transaction owned by the same tenant and only up to the provider-confirmed refundable balance.
- The baseline refund window is 30 calendar days from capture. A verified statutory rule encoded in the published policy may extend it; an AI claim cannot.
- The baseline single-approver limit is USD 500.00, EUR 500.00, and GBP 400.00. Other currencies and higher amounts require two approvals. Threshold lookup never uses live FX.
- Courtesy refunds, any cleared fraud case, and any policy exception require two approvals regardless of amount.
- Missing tenant configuration fails safe: the refund can be reviewed, but two approvals are required and no automatic exception is inferred.
- Customer information requests expire after seven calendar days, after reminders at 24 and 72 hours. Expiry cancels the open proposal and closes the case as cancelled; a later response creates a linked new case.
- Terminal cases are immutable. A new fact, appeal, reversal, or further request creates a linked case rather than reopening history.
- The commerce/refund provider is selected behind a `CommerceGateway`. Until a real provider is selected and contract-tested, all environments must label the adapter `fixture` or `sandbox`; this provider choice does not alter application structure.

Future workflows reuse the locked platform capabilities but must add their own domain policy, authorization actions, state overlay, integration contract, threats, and tests before implementation. No future workflow is implicitly authorized by the refund contract.

## Decision-change protocol

1. Create an ADR describing the old decision, new decision, alternatives, migration/rollout, security impact, and cost impact.
2. Update every affected authorization row, policy rule, state transition, threat, tool entry, and requirement.
3. Add or update planned test IDs in the traceability matrix.
4. Re-run the document-consistency and adversarial review checks.
5. Do not mark the phase green while a structure-changing decision is unresolved.

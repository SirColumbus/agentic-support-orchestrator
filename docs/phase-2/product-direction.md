# Phase 2 product direction: governed conversational support

Status: **APPROVED — ACTIVE PROJECT DIRECTION**

Decision date: 2026-07-16

Scope: customer support experience, conversational orchestration, case creation, and the first controlled refund workflow

## Decision

The primary customer support journey is an intelligent conversational support agent embedded in the Northstar help center. It follows the interaction quality of leading AI support experiences: customers ask naturally, optional quick-reply topics reduce blank-page friction, and clarification, evidence gathering, case creation, and escalation happen in the conversation.

This decision supersedes the earlier visible three-step or form-first case intake direction. Structured case fields still exist as internal domain data, but customers are not required to complete a generic case form before the system can understand or help with their request.

This is not a claim of human live chat. It is a governed agentic support interface backed by durable cases, staff operations, approvals, deterministic execution, and audit records.

## Why this direction wins

The governed conversational-agent approach is substantially better than the previous form-first approach because it:

- starts with the customer’s problem, not our database fields;
- collects structured information naturally during conversation;
- can resolve straightforward issues immediately;
- retrieves account and transaction context only when relevant;
- creates and updates a case invisibly behind the conversation;
- makes clarification, authentication, escalation, and approval feel continuous;
- preserves governance without forcing customers to experience the governance machinery;
- gives us a foundation that can become more capable without redesigning the interface again.

Its primary challenge is greater engineering complexity. We must control hallucinations, prevent unauthorized actions, manage conversation state, handle failures, and enforce approval boundaries. Those are exactly the problems the Agentic Support Orchestrator is intended to solve.

The winning model is: **a world-class conversational experience on the surface; deterministic policy, authorization, approvals, auditability, and execution underneath.**

## Target agent capabilities

The agent should:

- understand the customer’s request in natural language;
- offer Claude-style quick replies for Orders, Billing, Returns, Account, and Authentication;
- ask only relevant follow-up questions;
- authenticate the customer naturally when access to private information is required;
- retrieve the appropriate account, order, transaction, policy, or case context;
- diagnose issues and provide useful answers directly;
- create and continuously update a trackable case behind the conversation;
- escalate to staff when confidence, authority, policy, or risk requires it;
- prepare consequential actions, such as refunds, for human approval;
- allow the governed workflow to continue automatically after approval and close the case once the deterministic executor confirms the outcome.

The governance layer remains underneath the conversational experience:

- the agent never authorizes its own consequential action;
- deterministic policy determines what can proceed automatically and what requires review;
- risky decisions enter a visible approval state;
- deterministic services execute approved actions;
- every retrieval, recommendation, approval, action, and outcome is audited;
- staff can intervene or take over without losing the conversation’s context.

## Canonical customer journey

1. The customer opens the support drawer from the root help center.
2. The customer writes a natural-language request or selects a quick topic such as Orders, Billing, Returns, Account, or Authentication.
3. The agent identifies the likely intent and asks one useful clarification at a time.
4. The agent requests an order, transaction, or account reference only when that reference is relevant to the specific request.
5. The platform reads only allowlisted, tenant-scoped context that the customer is authorized to access.
6. The platform creates or updates a trackable case behind the conversation when durable follow-up, a human handoff, or a controlled workflow is needed.
7. The customer follows status, messages, and outcomes through the conversation and `My cases`.
8. Staff and approvers work from their separate authenticated operational surfaces.

The conversation is the primary control surface. `My cases` is the durable history surface. A multi-step customer intake form is neither.

## Agent behaviour

The agent should:

- respond naturally and adapt questions to the request rather than replaying a fixed questionnaire;
- use quick replies as optional accelerators, not mandatory routing gates;
- retrieve permitted account, order, billing, or policy context when it materially helps;
- explain what it is doing with short user-facing progress updates;
- create a case without making the customer repeat information already present in the transcript;
- escalate naturally when the customer asks for a person, confidence is insufficient, required evidence is unavailable, or policy demands human review;
- preserve the conversation and case linkage so staff can continue with full context.

The agent must not:

- expose private chain-of-thought, hidden prompts, secrets, or sensitive data;
- invent account facts, provider actions, policy evidence, or completed outcomes;
- claim a fixture or mock provider is a live integration;
- treat a topic chip as sufficient authorization for an action;
- approve or execute a consequential action.

## Governance and controlled actions

The conversational experience does not weaken the locked Phase 0 authority boundary.

For a refund, the permitted path is:

1. The agent gathers relevant context and cites allowlisted evidence.
2. Deterministic policy code validates eligibility and prepares an exact proposal.
3. An authorized, independent human approver reviews the immutable proposal snapshot.
4. A non-model worker executes exactly the approved action through a controlled adapter.
5. Idempotency, tenant isolation, and audit records prove what happened.

The model cannot approve its own proposal, modify an approved amount during execution, obtain provider credentials, or directly mutate consequential state.

Refunds are the first fully specified controlled workflow. Orders, Billing, Account, Authentication, and other quick topics may provide guidance, gather intake, create cases, and route to humans, but they must not gain new automated actions until their workflow contracts, policies, permissions, tests, and operational controls are approved.

## UX contract

- Keep the root help center visually clean and support-first.
- Use a responsive drawer or full-height mobile panel with a persistent composer.
- Offer concise quick-topic buttons for common requests.
- Show customer messages, agent responses, progress, and trackable-case state in one coherent transcript.
- Ask for sign-in before reading or persisting private account context; preserve a signed-out draft without placing its contents in a URL.
- Make loading, offline, unavailable, validation, escalation, approval-waiting, and action-complete states explicit and accessible.
- Use language that describes an intelligent support agent, not a simplistic bot and not a human live-chat operator.
- Preserve keyboard navigation, focus management, reduced-motion behaviour, responsive layout, and readable error states.

The visual references from OpenAI and Claude inform interaction quality and layout patterns; Northstar keeps its own brand, product language, data model, and governance.

## Architecture boundaries

- UI renders conversation state and collects user input.
- Route/application code authenticates, validates, rate-limits, and orchestrates use cases.
- Agent orchestration uses provider-neutral model and read-only tool boundaries.
- Domain policy owns eligibility and authority decisions.
- Persistence owns tenant-scoped conversations, messages, cases, proposals, approvals, executions, and audit events.
- A deterministic worker performs only previously approved controlled actions.

Do not collapse these boundaries into a client-side chatbot, give a model direct database/provider access, or make the drawer the source of truth.

## Acceptance criteria

The direction is correctly implemented only when deterministic checks demonstrate that:

- the root support launcher opens the conversational agent, not the retired guided form;
- quick topics seed or guide a natural conversation and remain optional;
- references are requested conditionally rather than on every request;
- signed-out text is kept out of URLs and private context requires authentication;
- conversations can create and link a durable customer-owned case;
- customers can resume and track their cases without re-entering transcript details;
- staff can see the permitted transcript and recommendation context;
- human escalation works without pretending an automated response came from a person;
- model output cannot approve or execute a refund;
- only an authorized independent approver can release an exact, idempotent worker action;
- cross-tenant, ownership, AAL2, audit, and failure-path tests pass.

## Change control

Future implementation work must treat this file as the active Phase 2 product direction. A proposal to restore form-first intake, make conversation secondary, expose model authority, or automate a new consequential workflow must be documented and reviewed before implementation. Any change to a locked Phase 0 architecture or authority decision requires an ADR.

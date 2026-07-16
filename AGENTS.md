# AGENTS.md

## Project

Agentic Support Orchestrator is a multi-tenant support-operations platform. Refund handling is its first complete workflow, not the entire product. AI may recommend and cite evidence but never authorize or execute consequential actions.

Read `docs/phase-0/README.md` and all registered artifacts before changing architecture or domain behaviour.

## Active product direction

Phase 2 uses a governed conversational support agent as the primary customer intake and case-orchestration surface. Read `docs/phase-2/product-direction.md` before changing customer support UX, agent behaviour, case creation, approvals, or controlled actions.

- Do not restore a visible multi-step or form-first case intake as the primary customer journey.
- Keep cases durable and trackable behind the conversation; `My cases` is the persistent history surface.
- Ask for clarification and references contextually in the conversation, only when relevant.
- Keep non-refund topics to guidance, intake, and human routing until their workflow contracts are approved.
- Preserve the Phase 0 authority boundary: the model never approves or executes consequential actions.

## Working rules

- Preserve locked Phase 0 decisions; use an ADR for proposed changes.
- Inspect existing code before editing.
- Keep changes within the active phase.
- Prefer a lean modular monolith.
- Do not add speculative services or abstractions.
- Keep UI, orchestration, domain policy, integrations, and persistence separated.
- Validate inputs at trust boundaries.
- Never expose or log secrets or sensitive customer data.
- Use committed SQL migrations only.
- Preserve tenant isolation, authorization, auditability, and idempotency.
- Never describe fixtures or mocks as real integrations.
- Add deterministic tests for changed behaviour.
- Do not claim completion without running and reporting the required checks.

## Git workflow

- `main` is the latest stable, reviewed version. Do not develop features or fixes directly on `main`.
- Create a focused branch from `main` for meaningful work.
- Deliver changes through a pull request.
- Do not merge until required CI checks and review pass.
- Do not commit, push, open a pull request, or merge without the user's explicit authorization for that action.

## Required checks

Run the applicable format, lint, typecheck, test, build, migration, and Docker checks before handoff. Report failures honestly and keep phase-completion evidence current.

# Phase 2 completion report

Status: **LOCAL PASS — clean-checkout CI and review pending**

Evidence timestamp: 2026-07-15T21:59:10+01:00

Branch: `feature/phase-2-support-portal`

Baseline: `d135f0189983fffb3b5068ffa0e4f2de13ee86e9` (`main` and `origin/main`)

Scope: secure identity, tenancy, and shared support-case foundation. Supabase local services and fictional fixtures are verification infrastructure, not production integrations. Guided intake is deterministic UI, not AI or live-agent chat.

## Completed scope

- Added Northstar-branded Help Center, accessible guided support drawer, authenticated case intake, My Cases, customer case history/messages, responsive empty/error states, and manual resolution summaries.
- Added staff operations inbox, category/status filters, claim, customer-visible message, internal note, information request, and controlled no-action closure workflows.
- Added administrator membership listing, customer/agent invitation, invitation acceptance, and immediate membership disable/session revocation.
- Implemented Supabase email/password sign-in, sign-out, recovery/reset, email-link callback, protected-route refresh, safe expired-link behavior, and staff TOTP enrollment/challenge.
- Enforced active database memberships for customer, agent, approver, and administrator roles. Staff access requires AAL2. Approvers and administrators do not inherit agent case access.
- Implemented draft creation/edit/submission/cancellation, case listing/detail, customer-visible messages, concurrent claim protection, information request/response, internal notes, and manual closure.
- Kept AI analysis, refund eligibility/proposals/approval/execution, provider calls, queues, autonomous changes, live chat, and external notifications out of Phase 2.

## Architecture and dependencies

The implementation remains a lean modular monolith. UI, route orchestration, identity/session policy, case/admin application commands, typed Supabase access, and PostgreSQL policy are separated under the existing web application. Consequential state transitions are atomic PostgreSQL RPCs; route handlers validate request size, origin, CSRF token, route parameters, and Zod contracts before calling application modules.

Exact direct additions are `@supabase/supabase-js` 2.110.5, `@supabase/ssr` 0.12.3, `@playwright/test` 1.61.1, and `@axe-core/playwright` 4.12.1. Zod 4.4.3 is now a direct web dependency because the web trust boundaries import it directly. No ORM, second auth provider, state framework, AI SDK, provider SDK, workflow engine, queue, Redis, storage provider, or notification provider was added.

Supabase clients are separated into browser auth, server user-session/RLS, and narrowly scoped server-only admin invitation clients. The service-role key is absent from browser/public configuration and ordinary case paths.

## Migrations

| Migration                                                  | Purpose                                                                                                                                                                   |
| ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `20260715103000_phase_2_identity_tenancy_cases.sql`        | Tenant, profile, membership, customer-account, case, message, information-request, audit, command-key, rate-limit, enum, constraint, grant, and initial RLS foundation.   |
| `20260715104000_phase_2_case_commands.sql`                 | Atomic authorized/idempotent case and membership commands with optimistic concurrency and audit append.                                                                   |
| `20260715104500_fix_case_message_enum_contract.sql`        | Aligns the case-message enum contract.                                                                                                                                    |
| `20260715105000_idempotent_invite_activation.sql`          | Adds retry-safe invitation activation.                                                                                                                                    |
| `20260715105500_fix_invite_activation_variable_scope.sql`  | Corrects invitation activation variable scope.                                                                                                                            |
| `20260715110000_phase_2_session_and_command_hardening.sql` | Enforces live confirmed sessions at the database boundary, revokes sessions on membership disable, tightens role visibility, and hardens information/closure transitions. |
| `20260715111000_phase_2_invite_retry_contract.sql`         | Makes administrator invitation retries return the original command result before another Auth call.                                                                       |

All tenant-owned rows have non-null tenant IDs. Composite keys prevent cross-tenant references. Ordinary authenticated users cannot mutate audit events. Security-definer functions use explicit safe search paths, revoked public/anonymous execution, and narrow authenticated grants.

## Commands and results

| Command or gate                                                 | Result                                                                                                                                                                                                                                                                                                                |
| --------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `node --version && npm --version`                               | Host reports Node 24.13.1 and exact npm 11.8.0. The repository requires Node 24.18.0; `npx --yes node@24.18.0 --version` confirmed the exact runtime is available, and both final images build/run on digest-pinned Node 24.18.0 with npm 11.8.0 in build stages. CI is configured for exact Node 24.18.0/npm 11.8.0. |
| `npm ci`                                                        | PASS; clean lockfile install completed, 342 packages were installed, 347 audited, and 0 vulnerabilities found. The host emitted the documented Node engine warning above.                                                                                                                                             |
| `npm audit --audit-level=moderate`                              | PASS; 0 vulnerabilities.                                                                                                                                                                                                                                                                                              |
| `npm run verify` with validated disposable Supabase environment | PASS; formatting, zero-warning lint, strict typecheck, 8 test files/32 tests, shared/worker builds, and optimized Next.js production build.                                                                                                                                                                           |
| `npm run db:verify`                                             | PASS; clean reset applied all migrations, database lint returned no findings, local/remote migration state matched, and pgvector was present.                                                                                                                                                                         |
| `npm run db:types` plus repeat hash comparison                  | PASS; the public database contract is current, formatted, and deterministic.                                                                                                                                                                                                                                          |
| `npm run fixtures:phase2`                                       | PASS; fictional two-tenant identities/data seeded with an unprinted runtime-only password.                                                                                                                                                                                                                            |
| `npm run test:security`                                         | PASS; auth, MFA, revocation, role, RLS, ownership, concurrency, idempotency, rate limit, audit, rollback, cross-tenant constraint, and future-state checks passed.                                                                                                                                                    |
| `npm run test:e2e`                                              | PASS; 9 tests passed in 56.8 seconds with one worker and zero retries across Chromium desktop/mobile, Firefox, and WebKit. No skips or `.only` markers are present.                                                                                                                                                   |
| `npm run docker:build`                                          | PASS; `aso-web:phase-2` and `aso-worker:phase-2` built from digest-pinned Node 24.18.0 Alpine images. Locked installs reported 0 vulnerabilities.                                                                                                                                                                     |
| Live container verification                                     | PASS; both images reported Node 24.18.0, became Docker-healthy, served web live/ready/root/sign-in and worker live/ready routes, and exited with code 0 after SIGTERM. Test containers were removed.                                                                                                                  |
| `npm run db:stop`                                               | PASS; the disposable local Supabase stack stopped cleanly after verification.                                                                                                                                                                                                                                         |
| `git diff --check`                                              | PASS; no whitespace errors.                                                                                                                                                                                                                                                                                           |

## Authentication and MFA evidence

- Invalid email is rejected before a Supabase request. Unknown email and incorrect password produce the same safe message.
- Passwords travel from browser forms directly to Supabase; no application password endpoint or server action exists.
- The same uppercase/number/symbol policy is enforced by both the shared browser contract and Supabase Auth; a direct weak-password update is rejected in the security suite.
- Recovery uses PKCE through the canonical configured origin. Browser verification proved the email link, callback exchange, password update, and tenant redirect.
- Invitations use the local email link and browser-only fragment session handoff; tokens are removed from the URL before session establishment, password setup, membership activation, and agent MFA.
- Protected pages verify the server session, confirmed email, active membership, and live session state. Staff routes preserve safe deep links through MFA and require AAL2 at both application and RLS boundaries.
- Membership disable deletes active Auth sessions in the same database command; stale JWT access and commands were denied in the security suite.

## RLS and adversarial evidence

- Northstar customers can read only their own accounts, cases, customer-visible messages, and information requests. Harbor and second-customer probes returned no rows.
- User-editable metadata tampering did not grant administrator or tenant access.
- AAL1 staff saw no cases; AAL2 agents saw only permitted Northstar rows. Approver, administrator, and inactive memberships did not inherit case access.
- Wrong-owner and wrong-tenant identifiers did not reveal resources. Composite tenant foreign-key attacks failed.
- Two agents raced to claim one case: one succeeded and one received the expected conflict. Stale state versions conflicted without mutation.
- Duplicate command keys returned the original result without duplicate state changes or audit events. Database-backed rate limits produced controlled rejection.
- Forced audit failure rolled back the associated state/message mutation. Audit update/delete and forbidden future workflow states were rejected.
- API probes verified controlled 401, 403, 404, 409, 422, and 429 mappings across browser, unit, and database tests; oversized bodies, bad CSRF tokens, and cross-origin writes were rejected.

## API, UI, accessibility, and visual evidence

Playwright covers sign-in safety, recovery, invitation activation, MFA, guided validation, case create/submit/list/detail/message, API boundaries, staff claim/notes/information/closure, customer response/resolution, internal-note separation, empty/error states, and responsive overflow. Axe reported zero violations on the audited public, auth, customer, and resolved-case pages. Keyboard checks cover drawer focus entry, focus trap, Escape close, and focus restoration. Browser console/page errors and horizontal overflow are asserted absent.

Desktop evidence uses a 1440×1000 viewport:

- [Help Center](evidence/desktop-help-center.png)
- [Support drawer](evidence/desktop-help-drawer.png)
- [Sign-in](evidence/desktop-sign-in.png)
- [My Cases](evidence/desktop-my-cases.png)
- [Customer case detail](evidence/desktop-customer-case.png)
- [Operations inbox](evidence/desktop-operations-inbox.png)
- [Staff case detail](evidence/desktop-operations-case.png)
- [Resolved customer detail](evidence/desktop-resolved-customer-case.png)

Mobile evidence uses a 390×844 viewport:

- [Help Center](evidence/mobile-help-center.png)
- [Support drawer](evidence/mobile-help-drawer.png)
- [Sign-in](evidence/mobile-sign-in.png)
- [Empty My Cases](evidence/mobile-empty-cases.png)
- [Controlled error](evidence/mobile-controlled-error.png)

## Failures found and resolved

- The running local Auth container initially retained an old `localhost` redirect. Restarting it applied the committed `127.0.0.1` configuration, and the callback was hardened to redirect through validated `APP_ORIGIN` so PKCE cookies cannot cross origins.
- Supabase invitation links deliver default short-lived fragment credentials. Invite acceptance now consumes them only in the browser, removes the fragment immediately, establishes the session, updates the password, and activates membership.
- An information-request query ordered by a nonexistent column. It now uses the real `requested_at` column and is covered by the customer/staff browser workflow.
- Generated database types were valid but not Prettier-stable. Generation now formats its own output and repeat generation is deterministic.
- The web image originally served routes but returned the signal-derived nonzero exit on stop. Its PID 1 wrapper now forwards SIGTERM to Next.js, waits for exit, and returns code 0; the rebuilt image passed the live shutdown gate.
- A sandboxed unit run received expected `listen EPERM`; the exact suite passed when rerun with localhost permission. No test or security gate was weakened.

## Critical/High defect review

Authentication/session boundaries, tenant/ownership authorization, service-role isolation, RLS/grants, optimistic concurrency, idempotency, audit atomicity/immutability, rate limiting, sensitive logging, API trust boundaries, browser token handling, and runtime shutdown were reviewed directly. The defects above were fixed and their affected gates rerun.

No unresolved Critical or High code defect was found locally.

## Unresolved risks

- Clean-checkout GitHub Actions and required review have not run because no commit, push, or pull request is authorized yet. The disposition must remain local PASS / CI pending.
- The host shell is Node 24.13.1. Exact Node 24.18.0 is verified in the final digest-pinned images and is configured in CI; maintainers should use `.nvmrc`/`.node-version` for host parity.
- Production Supabase must be configured with the deployed canonical origin, approved Auth redirects, email delivery/template policy, SMTP, and secrets. Local Mailpit evidence is not production email evidence.
- Phase 2 deliberately has no AI, refund authority/execution, order/provider integration, background jobs, notification provider, live chat, or deployment evidence.

## Cost changes

Recurring cost change: **$0 observed**. Verification used local Supabase, Mailpit, Playwright, and Docker Desktop. No hosted database, email provider, deployment, paid API, external integration, or production user was created.

## Disposition

**LOCAL PASS — CI AND REVIEW PENDING.** All required local functional, security, accessibility, database, cross-browser, build, and live Docker gates pass with no unresolved Critical or High code defect. Phase 2 is not complete until the authorized commit is pushed, clean-checkout CI passes, required review is complete, and the completion report is updated with that external evidence.

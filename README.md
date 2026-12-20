# Agentic Support Orchestrator

**Experimental AI engineering project · In development**

This multi-tenant support platform explores how a conversational agent can help resolve customer issues while people retain authority over consequential actions. Refunds are the first workflow to require independent approval.

The local demo uses synthetic data, rule-based responses, and simulated refunds. It calls no live language model and moves no money.

## Implementation status

| Area             | Status      | Current scope                                                                                     |
| ---------------- | ----------- | ------------------------------------------------------------------------------------------------- |
| Customer support | Implemented | Conversational intake, clarification, human handoff, and follow-up in **My cases**                |
| Staff operations | Implemented | Case assignment, internal notes, information requests, and manual resolution                      |
| Access control   | Implemented | Supabase Auth, staff MFA, tenant-scoped roles, and PostgreSQL row-level security                  |
| Refund review    | Implemented | Staff proposals, independent approval or rejection, and audit records                             |
| Agent analysis   | Simulated   | A single LangGraph node uses rules to classify intent, extract references, and suggest next steps |
| Refund execution | Simulated   | A background worker updates a synthetic transaction balance and records the outcome               |

Other topics are limited to guidance, intake, and human routing.

## Architecture

A TypeScript modular monolith runs as a Next.js web application and a separate Node.js worker. PostgreSQL stores conversations, cases, audit events, and pg-boss jobs.

```mermaid
flowchart TD
    Users[Customers and staff] --> Web[Next.js web app]
    Web --> Auth[Supabase Auth]
    Web <--> DB[(PostgreSQL)]
    DB --> Jobs[pg-boss queues]
    Jobs --> Worker[Node.js worker]
    Worker --> Graph[LangGraph analysis]
    Graph --> Model[Rule-based fixture]
    Worker --> Executor[Simulated refund executor]
    Worker -->|Results| DB
```

### Refund workflow

The agent can recommend review. Only the assigned staff member can propose a refund. A different user with the approver role and MFA must decide.

```mermaid
flowchart TD
    Request[Refund request] --> Ref{Reference available?}
    Ref -->|No| Ask[Ask for a reference]
    Ask --> Ref
    Ref -->|Yes| Case[Create a case for staff review]
    Case --> Proposal[Assigned staff member proposes a refund]
    Proposal --> Check{Database checks pass?}
    Check -->|No| Stop[Block proposal]
    Check -->|Yes| Decision{Independent human review}
    Decision -->|Reject| Reject[Record rejection and resolve case]
    Decision -->|Approve| Queue[Queue approved action]
    Queue --> Worker[Worker simulates refund]
    Worker --> Result[Record outcome and update case]
```

### Engineering decisions

- **Separate advice from authority.** Zod validates agent output. Database commands enforce permissions, transaction ownership, currency, the 30-day capture window, and refundable balance.
- **Keep work durable.** PostgreSQL-backed queues let processing continue beyond the web request. Idempotency keys and case versions guard against duplicate and stale commands.
- **Make tests repeatable.** Synthetic tenants and deterministic providers let tests exercise isolation, retries, and approval decisions without external services.

## Run locally

Use Node.js 24.18.0, npm 11.8.0, and Docker with at least 7 GB available for local Supabase.

```bash
nvm use
npm ci
npm run db:start
npm run db:verify
npm run fixtures:configure
npm run dev
```

Fixture setup prompts for a local password, saves it in the ignored `.env.local`, and seeds fictional accounts. The development scripts discover missing connection settings from local Supabase.

Open [the help center](http://127.0.0.1:3000) and sign in as `northstar.customer.a@fixtures.example.test`. Try “I’d like a refund for transaction TXN-NS-1001.”

## Testing

```bash
npm run verify                  # Formatting, lint, types, tests, database safety, build
npm run test:security           # Local Supabase authorization and refund workflow checks
npx playwright install chromium firefox webkit
npm run test:e2e                # Browser workflows and accessibility checks
```

Fixture tests verify workflow behavior. They cannot establish live-model accuracy or production reliability.

## Roadmap

- Integrate a live model and tenant-scoped retrieval with citations. Evaluate accuracy, latency, and cost against [synthetic scenarios](docs/phase-0/07-ai-evaluation.md).
- Validate external commerce integrations and failure recovery before processing real transactions.
- Extend [support workflows](docs/phase-0/10-future-workflow-roadmap.md) to billing, delivery, and account security as their policies and permissions are approved.

---

**Columbus Tabuo** · [Portfolio](https://columbus-tabuo.vercel.app/) · [LinkedIn](https://www.linkedin.com/in/columbus-tabuo/)

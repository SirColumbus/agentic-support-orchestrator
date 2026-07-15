# Future workflow roadmap

## Scope rule

This is sequencing context, not a design or implementation contract. Phase 0 fully specifies only the refund workflow. No roadmap item is authorized for implementation until its own product rules, actions, permissions, states, integrations, threats, data handling, evaluations, and tests are approved.

## Planned workflow sequence

| Sequence | Future workflow | Intended value | Explicitly not designed in Phase 0 |
|---:|---|---|---|
| 2 | Billing clarification | Explain invoices, charges, credits, tax, and billing dates from verified account context | Billing-provider commands, policy, states, and permissions |
| 3 | Delivery and order issues | Investigate shipment status, delays, missing/damaged items, and order corrections | Carrier/order actions, compensation policy, and SLAs |
| 4 | Account access and security escalation | Safely route recovery, suspicious access, and security-sensitive cases | Identity proofing, recovery actions, security-team protocol |
| 5 | Bug reports | Collect reproducible facts, classify impact, search known issues, and route engineering work | Issue-tracker integration, severity model, engineering lifecycle |
| 6 | Feature requests | Capture, deduplicate, enrich, and route product feedback | Voting, roadmap commitments, product-tool integration |
| Later | Subscription, return, and exchange workflows | Extend controlled support actions once core platform evidence is mature | Cancellation/proration, reverse logistics, inventory, exchange policy |

## Reuse rule

Every future workflow must reuse the proven platform infrastructure for:

- case intake and assignment;
- authorized customer/account/order context;
- tenant-scoped knowledge retrieval and citations;
- deterministic, versioned policy evaluation;
- human approval and separation of duty where risk requires it;
- idempotent controlled tool execution and failure recovery;
- named escalation ownership and SLAs;
- append-only audit, observability, and phase evidence.

Reuse means calling stable capability interfaces and following their controls. It does not mean forcing all domains into refund fields/states, creating a universal action schema, or building a generic plugin framework before real workflow variation is known.

## Admission gate for any roadmap workflow

Before implementation, the workflow must add a bounded vertical-slice contract equivalent in rigor to refunds and prove that shared capability changes do not weaken existing refund, tenant-isolation, authorization, or audit tests.

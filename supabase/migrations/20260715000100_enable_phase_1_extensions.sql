-- Phase 1 database foundation; linked decisions: ADR-005 and ADR-014.
-- Purpose/forward plan: create the managed extension schema when absent and enable pgvector.
-- Expected schema effect: extensions.vector becomes available; no business table or tenant data is created.
-- Backward/mitigation plan: do not drop the extension after dependent objects exist. For a failed rollout,
-- restore the pre-migration database or roll forward with a corrective immutable migration.
-- Data/lock/downtime impact: no application data or backfill; extension installation takes a short catalog lock.
-- RLS/grants/security impact: none; no exposed relation, policy, function, or privilege is added.
-- pg-boss impact: none; pg-boss is intentionally deferred beyond Phase 1.
-- Verification: apply from an empty local Supabase database and assert pg_extension contains vector.

create schema if not exists extensions;
create extension if not exists vector with schema extensions;

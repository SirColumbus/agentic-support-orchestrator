import type { Pool } from 'pg';
import { z } from 'zod';

import {
  supportAgentInputSchema,
  supportAgentResultSchema,
  type SupportAgentInput,
  type SupportAgentResult,
} from '../support-agent/contracts.js';

const agentFailureSchema = z
  .object({
    attemptCount: z.number().int().min(1).max(3),
    final: z.boolean(),
    runId: z.uuid(),
  })
  .strict();

const actionExecutionSchema = z
  .object({
    amountMinor: z.number().int().positive(),
    currency: z.string().regex(/^[A-Z]{3}$/u),
    executionId: z.uuid(),
    idempotencyKey: z.uuid(),
    policyVersion: z.string().min(1).max(100),
    proposalId: z.uuid(),
    providerMode: z.literal('FIXTURE'),
    reasonCode: z.string().min(1).max(100),
    tenantId: z.uuid(),
    transactionFixtureId: z.uuid(),
    transactionReference: z.string().min(3).max(100),
  })
  .strict();

const commandResultSchema = z.record(z.string(), z.unknown());

export type ActionExecution = z.infer<typeof actionExecutionSchema>;

const readResult = <T>(rows: { result: unknown }[], schema: z.ZodType<T>): T => {
  const row = rows[0];
  if (row === undefined) throw new Error('WORKER_COMMAND_EMPTY');
  return schema.parse(row.result);
};

export class WorkerRepository {
  public constructor(private readonly pool: Pool) {}

  public async takeAgentRun(runId: string): Promise<SupportAgentInput> {
    const query = await this.pool.query<{ result: unknown }>(
      'select private.worker_take_agent_run($1::uuid) as result',
      [runId],
    );
    return readResult(query.rows, supportAgentInputSchema);
  }

  public async completeAgentRun(
    runId: string,
    result: SupportAgentResult,
    providerMode: 'FIXTURE',
    modelId: string,
  ): Promise<Record<string, unknown>> {
    const validated = supportAgentResultSchema.parse(result);
    const query = await this.pool.query<{ result: unknown }>(
      'select private.worker_complete_agent_run($1::uuid, $2::jsonb, $3::public.agent_provider_mode, $4::text) as result',
      [runId, JSON.stringify(validated), providerMode, modelId],
    );
    return readResult(query.rows, commandResultSchema);
  }

  public async failAgentRun(
    runId: string,
    final: boolean,
    errorCode: string,
  ): Promise<z.infer<typeof agentFailureSchema>> {
    const query = await this.pool.query<{ result: unknown }>(
      'select private.worker_fail_agent_run($1::uuid, $2::boolean, $3::text) as result',
      [runId, final, errorCode],
    );
    return readResult(query.rows, agentFailureSchema);
  }

  public async takeActionExecution(executionId: string): Promise<ActionExecution> {
    const query = await this.pool.query<{ result: unknown }>(
      'select private.worker_take_action_execution($1::uuid) as result',
      [executionId],
    );
    return readResult(query.rows, actionExecutionSchema);
  }

  public async completeActionExecution(
    executionId: string,
    resultReference: string,
  ): Promise<Record<string, unknown>> {
    const query = await this.pool.query<{ result: unknown }>(
      'select private.worker_complete_action_execution($1::uuid, $2::text) as result',
      [executionId, resultReference],
    );
    return readResult(query.rows, commandResultSchema);
  }

  public async failActionExecution(
    executionId: string,
    errorCode: string,
  ): Promise<Record<string, unknown>> {
    const query = await this.pool.query<{ result: unknown }>(
      'select private.worker_fail_action_execution($1::uuid, $2::text) as result',
      [executionId, errorCode],
    );
    return readResult(query.rows, commandResultSchema);
  }
}

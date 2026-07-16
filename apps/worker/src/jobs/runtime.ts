import { PgBoss } from 'pg-boss';
import { Pool } from 'pg';
import { ZodError, z } from 'zod';

import type { WorkerConfig } from '@aso/config/worker';
import type { StructuredLogger } from '@aso/logging';

import { RetryableProviderError, type ModelGateway } from '../support-agent/contracts.js';
import { createSupportAgentGraph } from '../support-agent/graph.js';
import type { ControlledActionExecutor } from './action-executor.js';
import { WorkerRepository } from './repository.js';

const agentJobSchema = z.object({ runId: z.uuid() }).strict();
const actionJobSchema = z.object({ executionId: z.uuid() }).strict();

export interface JobRuntime {
  stop: () => Promise<void>;
}

export interface StartJobRuntimeOptions {
  readonly actionExecutor: ControlledActionExecutor;
  readonly config: WorkerConfig;
  readonly gateway: ModelGateway;
  readonly logger: StructuredLogger;
}

export const createWorkerRoleConnectionString = (connectionString: string): string => {
  const url = new URL(connectionString);
  const existingOptions = url.searchParams.get('options');
  url.searchParams.set(
    'options',
    [existingOptions, '-c role=aso_worker'].filter((value) => value !== null).join(' '),
  );
  return url.toString();
};

const isRetryableAgentError = (error: unknown): boolean =>
  error instanceof RetryableProviderError ||
  (error instanceof Error && error.message === 'MODEL_TIMEOUT');

const safeAgentErrorCode = (error: unknown): string => {
  if (error instanceof RetryableProviderError) return error.errorCode;
  if (error instanceof ZodError) return 'MODEL_OUTPUT_INVALID';
  if (error instanceof Error && error.message === 'MODEL_TIMEOUT') return 'MODEL_TIMEOUT';
  return 'AGENT_WORKFLOW_FAILED';
};

export const startJobRuntime = async (options: StartJobRuntimeOptions): Promise<JobRuntime> => {
  if (options.config.databaseUrl === undefined) throw new Error('DATABASE_URL_MISSING');
  const workerConnectionString = createWorkerRoleConnectionString(options.config.databaseUrl);
  const pool = new Pool({ connectionString: workerConnectionString, max: 4 });
  const repository = new WorkerRepository(pool);
  const graph = createSupportAgentGraph(options.gateway, options.config.supportAgentTimeoutMs);
  const boss = new PgBoss({
    connectionString: workerConnectionString,
    createSchema: false,
    migrate: false,
    schedule: false,
    schema: 'pgboss',
    supervise: false,
  });

  boss.on('error', () => {
    options.logger.error(
      { errorCode: 'JOB_RUNTIME_ERROR', event: 'worker.jobs_error' },
      'background job runtime error',
    );
  });

  await boss.start();
  await boss.work('support-agent', { batchSize: 1, pollingIntervalSeconds: 0.5 }, async (jobs) => {
    for (const job of jobs) {
      const { runId } = agentJobSchema.parse(job.data);
      options.logger.info({ event: 'worker.agent_run_started', runId }, 'agent run started');
      const input = await repository.takeAgentRun(runId);
      try {
        const result = await graph.invoke(input);
        await repository.completeAgentRun(
          runId,
          result,
          options.gateway.providerMode,
          options.gateway.modelId,
        );
        options.logger.info({ event: 'worker.agent_run_completed', runId }, 'agent run completed');
      } catch (error) {
        const retryable = isRetryableAgentError(error);
        const errorCode = safeAgentErrorCode(error);
        const failure = await repository.failAgentRun(runId, !retryable, errorCode);
        options.logger.warn(
          { errorCode, event: 'worker.agent_run_failed', final: failure.final, runId },
          'agent run failed safely',
        );
        if (!failure.final) throw new Error(errorCode);
      }
    }
  });

  await boss.work(
    'controlled-action',
    { batchSize: 1, pollingIntervalSeconds: 0.5 },
    async (jobs) => {
      for (const job of jobs) {
        const { executionId } = actionJobSchema.parse(job.data);
        options.logger.info(
          { event: 'worker.action_started', executionId },
          'controlled action started',
        );
        try {
          const execution = await repository.takeActionExecution(executionId);
          const resultReference = await options.actionExecutor.execute(execution, job.signal);
          await repository.completeActionExecution(executionId, resultReference);
          options.logger.info(
            { event: 'worker.action_completed', executionId },
            'controlled action completed',
          );
        } catch {
          await repository.failActionExecution(executionId, 'CONTROLLED_ACTION_FAILED');
          options.logger.error(
            {
              errorCode: 'CONTROLLED_ACTION_FAILED',
              event: 'worker.action_failed',
              executionId,
            },
            'controlled action failed safely',
          );
        }
      }
    },
  );

  return {
    stop: async () => {
      await boss.stop({ close: true, graceful: true, timeout: options.config.shutdownTimeoutMs });
      await pool.end();
    },
  };
};

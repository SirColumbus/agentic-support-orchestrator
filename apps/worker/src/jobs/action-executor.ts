import type { ActionExecution } from './repository.js';

export interface ControlledActionExecutor {
  execute: (execution: ActionExecution, signal: AbortSignal) => Promise<string>;
}

export class FixtureControlledActionExecutor implements ControlledActionExecutor {
  public execute(execution: ActionExecution, signal: AbortSignal): Promise<string> {
    if (signal.aborted) {
      return Promise.reject(
        signal.reason instanceof Error ? signal.reason : new Error('ACTION_ABORTED'),
      );
    }
    return Promise.resolve(`FIXTURE-REFUND-${execution.executionId.slice(0, 12).toUpperCase()}`);
  }
}

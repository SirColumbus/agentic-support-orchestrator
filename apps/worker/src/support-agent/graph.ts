import { Annotation, END, START, StateGraph } from '@langchain/langgraph';

import {
  supportAgentInputSchema,
  supportAgentResultSchema,
  type ModelGateway,
  type SupportAgentInput,
  type SupportAgentResult,
} from './contracts.js';

const AgentState = Annotation.Root({
  input: Annotation<SupportAgentInput>(),
  result: Annotation<SupportAgentResult | null>(),
});

export interface SupportAgentGraph {
  invoke: (input: SupportAgentInput) => Promise<SupportAgentResult>;
}

export const createSupportAgentGraph = (
  gateway: ModelGateway,
  timeoutMs: number,
): SupportAgentGraph => {
  const graph = new StateGraph(AgentState)
    .addNode('analyze', async (state) => {
      const input = supportAgentInputSchema.parse(state.input);
      const controller = new AbortController();
      const timeout = setTimeout(() => {
        controller.abort(new Error('MODEL_TIMEOUT'));
      }, timeoutMs);
      try {
        return {
          result: supportAgentResultSchema.parse(await gateway.analyze(input, controller.signal)),
        };
      } finally {
        clearTimeout(timeout);
      }
    })
    .addEdge(START, 'analyze')
    .addEdge('analyze', END)
    .compile();

  return {
    invoke: async (input) => {
      const state = await graph.invoke({ input, result: null });
      if (state.result === null) throw new Error('AGENT_RESULT_MISSING');
      return supportAgentResultSchema.parse(state.result);
    },
  };
};

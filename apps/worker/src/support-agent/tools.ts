export const advisoryReadTools = ['conversation_history', 'order_reference_parser'] as const;

export type AdvisoryReadTool = (typeof advisoryReadTools)[number];

export const assertAdvisoryToolAllowed = (tool: string): AdvisoryReadTool => {
  if (!(advisoryReadTools as readonly string[]).includes(tool)) {
    throw new Error('TOOL_NOT_ALLOWED');
  }
  return tool as AdvisoryReadTool;
};

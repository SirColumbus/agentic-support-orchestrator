import type { NextRequest } from 'next/server';

import { handleWrite, withRouteParameter } from '../../../../../../modules/shared/write-route';
import { prepareRefundProposal } from '../../../../../../modules/support/application/refund-commands';

interface RouteContext {
  readonly params: Promise<{ readonly caseId: string }>;
}

export const POST = async (request: NextRequest, context: RouteContext): Promise<Response> => {
  const { caseId } = await context.params;
  return handleWrite(request, async (body) =>
    prepareRefundProposal(withRouteParameter(body, 'caseId', caseId)),
  );
};

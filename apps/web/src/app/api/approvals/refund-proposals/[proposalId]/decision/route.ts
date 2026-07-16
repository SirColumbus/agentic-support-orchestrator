import type { NextRequest } from 'next/server';

import { handleWrite, withRouteParameter } from '../../../../../../modules/shared/write-route';
import { decideRefundProposal } from '../../../../../../modules/support/application/refund-commands';

interface RouteContext {
  readonly params: Promise<{ readonly proposalId: string }>;
}

export const POST = async (request: NextRequest, context: RouteContext): Promise<Response> => {
  const { proposalId } = await context.params;
  return handleWrite(request, async (body) =>
    decideRefundProposal(withRouteParameter(body, 'proposalId', proposalId)),
  );
};

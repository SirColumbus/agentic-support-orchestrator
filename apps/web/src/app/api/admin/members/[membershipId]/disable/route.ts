import type { NextRequest } from 'next/server';

import { disableMembership } from '../../../../../../modules/admin/application/members';
import { handleWrite, withRouteParameter } from '../../../../../../modules/shared/write-route';

interface RouteContext {
  readonly params: Promise<{ readonly membershipId: string }>;
}

export const POST = async (request: NextRequest, context: RouteContext): Promise<Response> => {
  const { membershipId } = await context.params;
  return handleWrite(request, async (body) =>
    disableMembership(withRouteParameter(body, 'membershipId', membershipId)),
  );
};

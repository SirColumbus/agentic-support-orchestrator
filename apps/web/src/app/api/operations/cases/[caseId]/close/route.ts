import type { NextRequest } from 'next/server';

import { closeCaseWithoutAction } from '../../../../../../modules/cases/application/commands';
import { handleWrite, withRouteParameter } from '../../../../../../modules/shared/write-route';

interface RouteContext {
  readonly params: Promise<{ readonly caseId: string }>;
}

export const POST = async (request: NextRequest, context: RouteContext): Promise<Response> => {
  const { caseId } = await context.params;
  return handleWrite(request, async (body) =>
    closeCaseWithoutAction(withRouteParameter(body, 'caseId', caseId)),
  );
};

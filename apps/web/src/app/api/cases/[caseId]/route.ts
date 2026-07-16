import type { NextRequest } from 'next/server';

import { editCaseDraft } from '../../../../modules/cases/application/commands';
import { handleWrite, withRouteParameter } from '../../../../modules/shared/write-route';

interface RouteContext {
  readonly params: Promise<{ readonly caseId: string }>;
}

export const PUT = async (request: NextRequest, context: RouteContext): Promise<Response> => {
  const { caseId } = await context.params;
  return handleWrite(request, async (body) =>
    editCaseDraft(withRouteParameter(body, 'caseId', caseId)),
  );
};

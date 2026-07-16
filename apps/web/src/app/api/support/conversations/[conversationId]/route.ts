import type { NextRequest } from 'next/server';

import { requireAuthenticatedIdentity } from '../../../../../modules/identity/application/session';
import { apiError, apiSuccess } from '../../../../../modules/shared/api-response';
import { getConversationSnapshot } from '../../../../../modules/support/application/conversation-queries';

interface RouteContext {
  readonly params: Promise<{ readonly conversationId: string }>;
}

export const GET = async (_request: NextRequest, context: RouteContext): Promise<Response> => {
  try {
    await requireAuthenticatedIdentity();
    const { conversationId } = await context.params;
    return apiSuccess(await getConversationSnapshot(conversationId));
  } catch (error) {
    return apiError(error);
  }
};

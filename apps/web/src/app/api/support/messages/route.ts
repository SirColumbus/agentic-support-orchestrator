import type { NextRequest } from 'next/server';

import { sendSupportMessage } from '../../../../modules/support/application/conversation-commands';
import { handleWrite } from '../../../../modules/shared/write-route';

export const POST = (request: NextRequest): Promise<Response> =>
  handleWrite(request, sendSupportMessage, 202);

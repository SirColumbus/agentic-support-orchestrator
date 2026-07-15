import type { NextRequest } from 'next/server';

import { inviteMember } from '../../../../../modules/admin/application/members';
import { handleWrite } from '../../../../../modules/shared/write-route';

export const POST = (request: NextRequest): Promise<Response> =>
  handleWrite(request, inviteMember, 201);

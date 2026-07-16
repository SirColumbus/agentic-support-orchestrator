import type { NextRequest } from 'next/server';

import { createCase } from '../../../modules/cases/application/commands';
import { handleWrite } from '../../../modules/shared/write-route';

export const POST = (request: NextRequest): Promise<Response> =>
  handleWrite(request, createCase, 201);

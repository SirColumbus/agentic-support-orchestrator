import type { NextRequest } from 'next/server';

import { requireMembership } from '../../../../modules/identity/application/session';
import { customerRoles } from '../../../../modules/identity/domain/roles';
import { apiError, apiSuccess } from '../../../../modules/shared/api-response';
import { listCustomerCaseHistory } from '../../../../modules/support/application/conversation-queries';
import { customerCaseHistoryQuerySchema } from '../../../../modules/support/domain/contracts';

export const GET = async (request: NextRequest): Promise<Response> => {
  try {
    const input = customerCaseHistoryQuerySchema.parse({
      tenantSlug: request.nextUrl.searchParams.get('tenantSlug'),
    });
    const { tenant } = await requireMembership(input.tenantSlug, customerRoles);
    return apiSuccess(await listCustomerCaseHistory(tenant.id));
  } catch (error) {
    return apiError(error);
  }
};

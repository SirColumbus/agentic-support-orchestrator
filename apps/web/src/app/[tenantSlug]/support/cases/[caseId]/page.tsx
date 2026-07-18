import { redirect } from 'next/navigation';

import { getCaseDetail } from '../../../../../modules/cases/application/queries';
import { requirePageMembership } from '../../../../../modules/identity/application/session';
import { customerRoles } from '../../../../../modules/identity/domain/roles';

interface PageProperties {
  readonly params: Promise<{ readonly caseId: string; readonly tenantSlug: string }>;
}

export default async function CustomerCaseDetailRedirect({ params }: PageProperties) {
  const { caseId, tenantSlug } = await params;
  await requirePageMembership(tenantSlug, customerRoles);
  const detail = await getCaseDetail(caseId);
  const conversationId = detail.conversation?.id;
  redirect(
    conversationId === undefined
      ? '/?support=history'
      : `/?support=open&conversation=${encodeURIComponent(conversationId)}`,
  );
}

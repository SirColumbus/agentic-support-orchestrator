import { redirect } from 'next/navigation';

import { requirePageMembership } from '../../../../modules/identity/application/session';
import { customerRoles } from '../../../../modules/identity/domain/roles';

interface PageProperties {
  readonly params: Promise<{ readonly tenantSlug: string }>;
}

export default async function MyCasesPage({ params }: PageProperties) {
  const { tenantSlug } = await params;
  await requirePageMembership(tenantSlug, customerRoles);
  redirect('/?support=history');
}

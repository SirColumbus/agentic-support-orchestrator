import { redirect } from 'next/navigation';

import {
  listActiveMemberships,
  requirePageIdentity,
  resolveWorkspacePath,
} from '../../modules/identity/application/session';

export default async function WorkspacePage() {
  const { user } = await requirePageIdentity();
  const memberships = await listActiveMemberships(user.id);
  redirect(resolveWorkspacePath(memberships));
}

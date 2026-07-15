import 'server-only';

import {
  listActiveMemberships,
  requireAuthenticatedIdentity,
  resolveWorkspacePath,
} from '../../identity/application/session';

export interface HelpCenterViewer {
  readonly customerTenantSlug: string | undefined;
  readonly signedIn: boolean;
  readonly workspacePath: string;
}

export const getHelpCenterViewer = async (): Promise<HelpCenterViewer> => {
  try {
    const { user } = await requireAuthenticatedIdentity();
    const memberships = await listActiveMemberships(user.id);
    const customer = memberships.find((membership) => membership.role === 'customer');
    return {
      customerTenantSlug: customer?.tenantSlug,
      signedIn: true,
      workspacePath: resolveWorkspacePath(memberships),
    };
  } catch {
    // Public help remains available when there is no valid session or Auth is unavailable.
    return {
      customerTenantSlug: undefined,
      signedIn: false,
      workspacePath: '/auth/sign-in',
    };
  }
};

import type { Enums } from '../../../types/database.generated';

export type MembershipRole = Enums<'membership_role'>;

export const customerRoles = ['customer'] as const satisfies readonly MembershipRole[];
export const agentRoles = ['agent'] as const satisfies readonly MembershipRole[];
export const approverRoles = ['approver'] as const satisfies readonly MembershipRole[];
export const administratorRoles = ['administrator'] as const satisfies readonly MembershipRole[];
export const staffRoles = [
  'agent',
  'approver',
  'administrator',
] as const satisfies readonly MembershipRole[];

export const isStaffRole = (role: MembershipRole): boolean =>
  (staffRoles as readonly MembershipRole[]).includes(role);

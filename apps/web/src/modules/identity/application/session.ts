import 'server-only';

import type { User } from '@supabase/supabase-js';
import { redirect } from 'next/navigation';

import { createServerSupabaseClient } from '../../../lib/supabase/server';
import type { Tables } from '../../../types/database.generated';
import { ApplicationError } from '../../shared/application-error';
import type { MembershipRole } from '../domain/roles';
import { isStaffRole } from '../domain/roles';

type Membership = Pick<
  Tables<'tenant_memberships'>,
  'id' | 'role' | 'status' | 'tenant_id' | 'user_id'
>;

type Tenant = Pick<Tables<'tenants'>, 'id' | 'name' | 'slug' | 'status'>;

export interface AuthenticatedIdentity {
  readonly user: User;
}

export interface AuthorizedMembership extends AuthenticatedIdentity {
  readonly membership: Membership;
  readonly tenant: Tenant;
}

export interface MembershipSummary {
  readonly id: string;
  readonly role: MembershipRole;
  readonly tenantId: string;
  readonly tenantName: string;
  readonly tenantSlug: string;
}

export const resolveWorkspacePath = (memberships: readonly MembershipSummary[]): string => {
  const agent = memberships.find((membership) => membership.role === 'agent');
  if (agent !== undefined) return `/${agent.tenantSlug}/operations`;
  const customer = memberships.find((membership) => membership.role === 'customer');
  if (customer !== undefined) return '/?support=history';
  const approver = memberships.find((membership) => membership.role === 'approver');
  if (approver !== undefined) return `/${approver.tenantSlug}/approvals`;
  const administrator = memberships.find((membership) => membership.role === 'administrator');
  if (administrator !== undefined) return `/${administrator.tenantSlug}/admin/members`;
  return '/access-denied';
};

export const requireAuthenticatedIdentity = async (): Promise<AuthenticatedIdentity> => {
  const supabase = await createServerSupabaseClient();
  const { data, error } = await supabase.auth.getUser();

  if (error !== null || typeof data.user.email_confirmed_at !== 'string') {
    throw new ApplicationError('AUTHENTICATION_REQUIRED', 'Please sign in to continue.', 401);
  }

  const { data: sessionActive, error: sessionError } = await supabase.rpc(
    'app_current_session_active',
  );
  if (sessionError !== null || !sessionActive) {
    throw new ApplicationError('AUTHENTICATION_REQUIRED', 'Please sign in to continue.', 401);
  }

  return { user: data.user };
};

export const requirePageIdentity = async (): Promise<AuthenticatedIdentity> => {
  try {
    return await requireAuthenticatedIdentity();
  } catch (error) {
    if (error instanceof ApplicationError && error.status === 401) {
      redirect('/auth/sign-in');
    }
    throw error;
  }
};

export const listActiveMemberships = async (
  userId: string,
): Promise<readonly MembershipSummary[]> => {
  const supabase = await createServerSupabaseClient();
  const { data: memberships, error: membershipError } = await supabase
    .from('tenant_memberships')
    .select('id, role, status, tenant_id, user_id')
    .eq('user_id', userId)
    .eq('status', 'ACTIVE');

  if (membershipError !== null) {
    throw membershipError;
  }
  if (memberships.length === 0) {
    return [];
  }

  const tenantIds = [...new Set(memberships.map((membership) => membership.tenant_id))];
  const { data: tenants, error: tenantError } = await supabase
    .from('tenants')
    .select('id, name, slug, status')
    .in('id', tenantIds)
    .eq('status', 'ACTIVE');

  if (tenantError !== null) {
    throw tenantError;
  }

  const tenantById = new Map(tenants.map((tenant) => [tenant.id, tenant]));
  return memberships.flatMap((membership) => {
    const tenant = tenantById.get(membership.tenant_id);
    return tenant === undefined
      ? []
      : [
          {
            id: membership.id,
            role: membership.role,
            tenantId: tenant.id,
            tenantName: tenant.name,
            tenantSlug: tenant.slug,
          },
        ];
  });
};

export const requireMembership = async (
  tenantSlug: string,
  allowedRoles: readonly MembershipRole[],
  requireAal2 = false,
): Promise<AuthorizedMembership> => {
  const { user } = await requireAuthenticatedIdentity();
  const supabase = await createServerSupabaseClient();
  const { data: tenant, error: tenantError } = await supabase
    .from('tenants')
    .select('id, name, slug, status')
    .eq('slug', tenantSlug)
    .eq('status', 'ACTIVE')
    .maybeSingle();

  if (tenantError !== null) {
    throw tenantError;
  }
  if (tenant === null) {
    throw new ApplicationError('RESOURCE_NOT_FOUND', 'The requested resource was not found.', 404);
  }

  const { data: memberships, error: membershipError } = await supabase
    .from('tenant_memberships')
    .select('id, role, status, tenant_id, user_id')
    .eq('tenant_id', tenant.id)
    .eq('user_id', user.id)
    .eq('status', 'ACTIVE')
    .in('role', [...allowedRoles]);

  if (membershipError !== null) {
    throw membershipError;
  }
  const membership = memberships[0];
  if (membership === undefined) {
    throw new ApplicationError('RESOURCE_NOT_FOUND', 'The requested resource was not found.', 404);
  }

  if (requireAal2 || isStaffRole(membership.role)) {
    const { data: assurance, error: assuranceError } =
      await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
    if (assuranceError !== null) {
      throw assuranceError;
    }
    if (assurance.currentLevel !== 'aal2') {
      throw new ApplicationError('MFA_REQUIRED', 'Complete multi-factor authentication.', 403);
    }
  }

  return { membership, tenant, user };
};

export const requirePageMembership = async (
  tenantSlug: string,
  allowedRoles: readonly MembershipRole[],
  mfaNextPath = `/${tenantSlug}/operations`,
): Promise<AuthorizedMembership> => {
  try {
    return await requireMembership(tenantSlug, allowedRoles);
  } catch (error) {
    if (error instanceof ApplicationError) {
      if (error.status === 401) redirect('/auth/sign-in');
      if (error.code === 'MFA_REQUIRED') {
        redirect(`/auth/mfa?next=${encodeURIComponent(mfaNextPath)}`);
      }
      if (error.status === 404 || error.status === 403) redirect('/access-denied');
    }
    throw error;
  }
};

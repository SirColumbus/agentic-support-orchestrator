import 'server-only';

import { z } from 'zod';

import { getWebConfig } from '../../../lib/config/server';
import { createAdminSupabaseClient } from '../../../lib/supabase/admin';
import { createServerSupabaseClient } from '../../../lib/supabase/server';
import { ApplicationError } from '../../shared/application-error';
import { requireMembership } from '../../identity/application/session';
import { administratorRoles } from '../../identity/domain/roles';
import { disableMembershipSchema, inviteMemberSchema } from '../domain/contracts';

const inviteResultSchema = z.object({
  membershipId: z.uuid(),
  role: z.string(),
  status: z.string(),
  userId: z.uuid(),
});
const disableResultSchema = z.object({ membershipId: z.uuid(), status: z.string() });

const findInvitedIdentity = async (
  admin: ReturnType<typeof createAdminSupabaseClient>,
  email: string,
) => {
  const normalizedEmail = email.toLocaleLowerCase();
  for (let page = 1; ; page += 1) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 1000 });
    if (error !== null) return undefined;
    const identity = data.users.find((user) => user.email?.toLocaleLowerCase() === normalizedEmail);
    if (identity !== undefined) return identity;
    if (data.users.length < 1000) return undefined;
  }
};

export const inviteMember = async (unsafeInput: unknown) => {
  const input = inviteMemberSchema.parse(unsafeInput);
  await requireMembership(input.tenantSlug, administratorRoles, true);
  const supabase = await createServerSupabaseClient();
  const { data: storedResult, error: lookupError } = await supabase.rpc(
    'app_membership_invite_result',
    {
      p_idempotency_key: input.idempotencyKey,
      p_tenant_slug: input.tenantSlug,
    },
  );
  if (lookupError !== null) throw lookupError;
  if (storedResult !== null) return inviteResultSchema.parse(storedResult);

  const config = getWebConfig();
  const admin = createAdminSupabaseClient();
  const { data: invite, error: inviteError } = await admin.auth.admin.inviteUserByEmail(
    input.email,
    {
      data: { display_name: input.displayName },
      redirectTo: `${config.server.appOrigin}/auth/accept-invite`,
    },
  );
  const invitedIdentity =
    inviteError === null ? invite.user : await findInvitedIdentity(admin, input.email);
  if (invitedIdentity === undefined) {
    throw new ApplicationError('STATE_CONFLICT', 'This person could not be invited.', 409);
  }

  const { data, error } = await supabase.rpc('app_record_membership_invite', {
    p_customer_reference: input.customerReference,
    p_display_name: input.displayName,
    p_idempotency_key: input.idempotencyKey,
    p_invited_user_id: invitedIdentity.id,
    p_role: input.role,
    p_tenant_slug: input.tenantSlug,
  });
  if (error !== null) throw error;
  return inviteResultSchema.parse(data);
};

export const disableMembership = async (unsafeInput: unknown) => {
  const input = disableMembershipSchema.parse(unsafeInput);
  const supabase = await createServerSupabaseClient();
  const { data, error } = await supabase.rpc('app_disable_membership', {
    p_idempotency_key: input.idempotencyKey,
    p_membership_id: input.membershipId,
  });
  if (error !== null) throw error;
  return disableResultSchema.parse(data);
};

export const listTenantMembers = async (tenantId: string) => {
  const supabase = await createServerSupabaseClient();
  const { data: memberships, error: membershipError } = await supabase
    .from('tenant_memberships')
    .select('*')
    .eq('tenant_id', tenantId)
    .order('created_at', { ascending: false });
  if (membershipError !== null) throw membershipError;

  const userIds = [...new Set(memberships.map((membership) => membership.user_id))];
  if (userIds.length === 0) return [];
  const { data: profiles, error: profileError } = await supabase
    .from('profiles')
    .select('display_name, user_id')
    .in('user_id', userIds);
  if (profileError !== null) throw profileError;
  const profileByUserId = new Map(profiles.map((profile) => [profile.user_id, profile]));
  return memberships.map((membership) => ({
    ...membership,
    displayName: profileByUserId.get(membership.user_id)?.display_name ?? 'Member',
  }));
};

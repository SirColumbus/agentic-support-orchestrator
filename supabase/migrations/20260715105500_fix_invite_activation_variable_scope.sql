-- Phase 2 corrective migration: qualify the authenticated user variable in the
-- retry lookup so PL/pgSQL cannot confuse it with command_keys.actor_user_id.

create or replace function public.app_activate_own_invited_memberships(
  p_idempotency_key uuid
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog
as $$
declare
  v_actor_user_id uuid := private.require_authenticated_user();
  primary_membership public.tenant_memberships%rowtype;
  invited_membership public.tenant_memberships%rowtype;
  activated_ids uuid[] := '{}'::uuid[];
  command_id uuid;
  existing_response jsonb;
  is_new boolean;
  response jsonb;
begin
  select command.response into existing_response
  from public.command_keys as command
  where command.actor_user_id = v_actor_user_id
    and command.command_name = 'activate_own_invited_memberships'
    and command.idempotency_key = p_idempotency_key
    and command.completed_at is not null
  order by command.completed_at
  limit 1;

  if existing_response is not null then
    return existing_response;
  end if;

  select * into primary_membership
  from public.tenant_memberships
  where user_id = v_actor_user_id and status = 'INVITED'
  order by created_at, id
  limit 1
  for update;

  if primary_membership.id is null then
    raise exception using errcode = 'PT409', message = 'no_pending_invitation';
  end if;

  select claimed.command_id, claimed.existing_response, claimed.is_new
  into command_id, existing_response, is_new
  from private.claim_command(
    primary_membership.tenant_id,
    v_actor_user_id,
    primary_membership.id,
    'activate_own_invited_memberships',
    p_idempotency_key
  ) as claimed;

  if not is_new then
    return existing_response;
  end if;

  for invited_membership in
    select *
    from public.tenant_memberships
    where user_id = v_actor_user_id and status = 'INVITED'
    order by created_at, id
    for update
  loop
    update public.tenant_memberships
    set status = 'ACTIVE', activated_at = clock_timestamp(), updated_at = clock_timestamp()
    where id = invited_membership.id;

    perform private.append_audit_event(
      invited_membership.tenant_id, v_actor_user_id, invited_membership.id, 'ADMIN',
      'MEMBERSHIP_INVITE_ACCEPTED', 'TENANT_MEMBERSHIP', invited_membership.id,
      'activate_own_invited_memberships', p_idempotency_key, 'INVITED', 'ACTIVE', null,
      jsonb_build_object('role', invited_membership.role)
    );
    activated_ids := array_append(activated_ids, invited_membership.id);
  end loop;

  response := jsonb_build_object('activatedMembershipIds', to_jsonb(activated_ids));
  perform private.complete_command(command_id, primary_membership.id, response);
  return response;
end;
$$;

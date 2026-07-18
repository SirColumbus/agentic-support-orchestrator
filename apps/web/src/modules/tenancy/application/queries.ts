import 'server-only';

import { createServerSupabaseClient } from '../../../lib/supabase/server';
import type { Tables } from '../../../types/database.generated';
import { ApplicationError } from '../../shared/application-error';

export type TenantDetails = Pick<
  Tables<'tenants'>,
  'case_prefix' | 'created_at' | 'id' | 'name' | 'slug' | 'status' | 'timezone'
>;

export const getTenantDetails = async (tenantId: string): Promise<TenantDetails> => {
  const supabase = await createServerSupabaseClient();
  const { data, error } = await supabase
    .from('tenants')
    .select('case_prefix, created_at, id, name, slug, status, timezone')
    .eq('id', tenantId)
    .maybeSingle();

  if (error !== null) throw error;
  if (data === null) {
    throw new ApplicationError('RESOURCE_NOT_FOUND', 'The requested resource was not found.', 404);
  }
  return data;
};

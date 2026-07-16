import 'server-only';

import { createClient } from '@supabase/supabase-js';

import { getAdminConfig } from '../config/admin';
import type { Database } from '../../types/database.generated';

export const createAdminSupabaseClient = () => {
  const config = getAdminConfig();
  return createClient<Database>(config.supabaseUrl, config.serviceRoleKey, {
    auth: {
      autoRefreshToken: false,
      detectSessionInUrl: false,
      persistSession: false,
    },
  });
};

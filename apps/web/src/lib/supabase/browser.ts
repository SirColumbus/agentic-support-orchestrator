'use client';

import { createBrowserClient } from '@supabase/ssr';

import { getPublicConfig } from '../config/public';
import type { Database } from '../../types/database.generated';

export const createBrowserSupabaseClient = () => {
  const config = getPublicConfig();
  return createBrowserClient<Database>(config.supabaseUrl, config.supabaseAnonKey);
};

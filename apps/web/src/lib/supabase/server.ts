import 'server-only';

import { createServerClient } from '@supabase/ssr';
import { cookies } from 'next/headers';

import { getWebConfig } from '../config/server';
import type { Database } from '../../types/database.generated';

export const createServerSupabaseClient = async () => {
  const config = getWebConfig();
  const cookieStore = await cookies();

  return createServerClient<Database>(config.public.supabaseUrl, config.public.supabaseAnonKey, {
    cookies: {
      getAll: () => cookieStore.getAll(),
      setAll: (cookiesToSet) => {
        try {
          for (const cookie of cookiesToSet) {
            cookieStore.set(cookie.name, cookie.value, cookie.options);
          }
        } catch {
          // Server Components cannot write cookies. The request Proxy owns refresh writes.
        }
      },
    },
  });
};

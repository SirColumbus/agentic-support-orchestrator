import { createServerClient } from '@supabase/ssr';
import { randomUUID } from 'node:crypto';
import { type NextRequest, NextResponse } from 'next/server';

import { parsePublicConfig } from '@aso/config/public';

import type { Database } from '../../types/database.generated';

const csrfCookieName = 'aso-csrf';

export const updateSupabaseSession = async (request: NextRequest): Promise<NextResponse> => {
  const config = parsePublicConfig({
    NEXT_PUBLIC_APP_ENV: process.env.NEXT_PUBLIC_APP_ENV,
    NEXT_PUBLIC_SUPPORT_AGENT_MODE: process.env.NEXT_PUBLIC_SUPPORT_AGENT_MODE,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
  });
  let response = NextResponse.next({ request });
  const supabase = createServerClient<Database>(config.supabaseUrl, config.supabaseAnonKey, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (cookiesToSet) => {
        for (const cookie of cookiesToSet) {
          request.cookies.set(cookie.name, cookie.value);
        }
        response = NextResponse.next({ request });
        for (const cookie of cookiesToSet) {
          response.cookies.set(cookie.name, cookie.value, cookie.options);
        }
      },
    },
  });

  await supabase.auth.getClaims();

  if (request.cookies.get(csrfCookieName) === undefined) {
    response.cookies.set(csrfCookieName, randomUUID(), {
      httpOnly: false,
      maxAge: 60 * 60 * 8,
      path: '/',
      sameSite: 'lax',
      secure: request.nextUrl.protocol === 'https:',
    });
  }

  return response;
};

export { csrfCookieName };

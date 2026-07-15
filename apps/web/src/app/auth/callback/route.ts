import type { EmailOtpType } from '@supabase/supabase-js';
import { NextResponse, type NextRequest } from 'next/server';

import { getWebConfig } from '../../../lib/config/server';
import { createServerSupabaseClient } from '../../../lib/supabase/server';

const safeNextPath = (value: string | null): string =>
  value?.startsWith('/') === true && !value.startsWith('//') ? value : '/workspace';

const emailOtpTypes = new Set<EmailOtpType>([
  'email',
  'email_change',
  'invite',
  'magiclink',
  'recovery',
  'signup',
]);

const isEmailOtpType = (value: string | null): value is EmailOtpType =>
  value !== null && emailOtpTypes.has(value);

export const GET = async (request: NextRequest): Promise<NextResponse> => {
  const config = getWebConfig();
  const code = request.nextUrl.searchParams.get('code');
  const tokenHash = request.nextUrl.searchParams.get('token_hash');
  const type = request.nextUrl.searchParams.get('type');
  const next = safeNextPath(request.nextUrl.searchParams.get('next'));
  const supabase = await createServerSupabaseClient();

  let failed = false;
  if (code !== null) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    failed = error !== null;
  } else if (tokenHash !== null && isEmailOtpType(type)) {
    const { error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type });
    failed = error !== null;
  } else {
    failed = true;
  }

  return NextResponse.redirect(
    new URL(failed ? '/auth/sign-in?notice=link-expired' : next, config.server.appOrigin),
  );
};

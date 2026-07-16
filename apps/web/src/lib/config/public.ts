import { parsePublicConfig, type PublicConfig } from '@aso/config/public';

let cachedConfig: PublicConfig | undefined;

export const getPublicConfig = (): PublicConfig => {
  cachedConfig ??= parsePublicConfig({
    NEXT_PUBLIC_APP_ENV: process.env.NEXT_PUBLIC_APP_ENV,
    NEXT_PUBLIC_SUPPORT_AGENT_MODE: process.env.NEXT_PUBLIC_SUPPORT_AGENT_MODE,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
  });
  return cachedConfig;
};

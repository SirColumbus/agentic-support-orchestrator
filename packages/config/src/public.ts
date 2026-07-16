import { z } from 'zod';

import { appEnvironmentSchema, type AppEnvironment, type ProcessEnvironment } from './shared.js';

const publicConfigSchema = z.object({
  appEnvironment: appEnvironmentSchema,
  supportAgentMode: z.enum(['disabled', 'fixture']),
  supabaseAnonKey: z.string().min(20).max(2048),
  supabaseUrl: z.url(),
});

export interface PublicConfig {
  readonly appEnvironment: AppEnvironment;
  readonly supportAgentMode: 'disabled' | 'fixture';
  readonly supabaseAnonKey: string;
  readonly supabaseUrl: string;
}

export const parsePublicConfig = (environment: ProcessEnvironment): PublicConfig => {
  const config = publicConfigSchema.parse({
    appEnvironment: environment.NEXT_PUBLIC_APP_ENV,
    supportAgentMode: environment.NEXT_PUBLIC_SUPPORT_AGENT_MODE ?? 'disabled',
    supabaseAnonKey: environment.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    supabaseUrl: environment.NEXT_PUBLIC_SUPABASE_URL,
  });

  if (config.supportAgentMode === 'fixture' && !['local', 'test'].includes(config.appEnvironment)) {
    throw new Error('Fixture support agent mode is allowed only in local or test environments.');
  }

  return Object.freeze(config);
};

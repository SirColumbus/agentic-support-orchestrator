import { z } from 'zod';

import { appEnvironmentSchema, type AppEnvironment, type ProcessEnvironment } from './shared.js';

const publicConfigSchema = z.object({
  appEnvironment: appEnvironmentSchema,
  supabaseAnonKey: z.string().min(20).max(2048),
  supabaseUrl: z.url(),
});

export interface PublicConfig {
  readonly appEnvironment: AppEnvironment;
  readonly supabaseAnonKey: string;
  readonly supabaseUrl: string;
}

export const parsePublicConfig = (environment: ProcessEnvironment): PublicConfig =>
  Object.freeze(
    publicConfigSchema.parse({
      appEnvironment: environment.NEXT_PUBLIC_APP_ENV,
      supabaseAnonKey: environment.NEXT_PUBLIC_SUPABASE_ANON_KEY,
      supabaseUrl: environment.NEXT_PUBLIC_SUPABASE_URL,
    }),
  );

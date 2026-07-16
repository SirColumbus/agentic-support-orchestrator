import { z } from 'zod';

import type { ProcessEnvironment } from './shared.js';

const adminConfigSchema = z.object({
  serviceRoleKey: z.string().min(20).max(4096),
  supabaseUrl: z.url(),
});

export interface AdminConfig {
  readonly serviceRoleKey: string;
  readonly supabaseUrl: string;
}

export const parseAdminConfig = (environment: ProcessEnvironment): AdminConfig =>
  Object.freeze(
    adminConfigSchema.parse({
      serviceRoleKey: environment.SUPABASE_SERVICE_ROLE_KEY,
      supabaseUrl: environment.NEXT_PUBLIC_SUPABASE_URL,
    }),
  );

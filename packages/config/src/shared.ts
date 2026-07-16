import { z } from 'zod';

export const appEnvironmentSchema = z.enum(['local', 'test', 'preview', 'production']);
export const logLevelSchema = z.enum([
  'fatal',
  'error',
  'warn',
  'info',
  'debug',
  'trace',
  'silent',
]);

export type AppEnvironment = z.infer<typeof appEnvironmentSchema>;
export type LogLevel = z.infer<typeof logLevelSchema>;

export interface ProcessEnvironment {
  readonly APP_ENV?: string | undefined;
  readonly APP_ORIGIN?: string | undefined;
  readonly APP_REVISION?: string | undefined;
  readonly APP_VERSION?: string | undefined;
  readonly HOSTNAME?: string | undefined;
  readonly LOG_LEVEL?: string | undefined;
  readonly NEXT_PUBLIC_APP_ENV?: string | undefined;
  readonly NEXT_PUBLIC_SUPPORT_AGENT_MODE?: string | undefined;
  readonly NEXT_PUBLIC_SUPABASE_ANON_KEY?: string | undefined;
  readonly NEXT_PUBLIC_SUPABASE_URL?: string | undefined;
  readonly PORT?: string | undefined;
  readonly SUPABASE_SERVICE_ROLE_KEY?: string | undefined;
  readonly COMMERCE_PROVIDER_MODE?: string | undefined;
  readonly DATABASE_URL?: string | undefined;
  readonly SUPPORT_AGENT_MODE?: string | undefined;
  readonly SUPPORT_AGENT_TIMEOUT_MS?: string | undefined;
  readonly WORKER_JOB_MODE?: string | undefined;
  readonly WORKER_HEALTH_HOST?: string | undefined;
  readonly WORKER_HEALTH_PORT?: string | undefined;
  readonly WORKER_SHUTDOWN_TIMEOUT_MS?: string | undefined;
  readonly [key: string]: string | undefined;
}

const versionPattern = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/;
const revisionPattern = /^[0-9A-Za-z._-]+$/;

export const sharedServerSchema = z.object({
  appEnvironment: appEnvironmentSchema,
  logLevel: logLevelSchema,
  revision: z.string().min(1).max(128).regex(revisionPattern),
  version: z.string().regex(versionPattern),
});

export const parseInteger = (minimum: number, maximum: number) =>
  z
    .string()
    .regex(/^\d+$/)
    .transform((value) => Number(value))
    .pipe(z.number().int().min(minimum).max(maximum));

export const readSharedServerInput = (environment: ProcessEnvironment) => ({
  appEnvironment: environment.APP_ENV,
  logLevel: environment.LOG_LEVEL,
  revision: environment.APP_REVISION,
  version: environment.APP_VERSION,
});

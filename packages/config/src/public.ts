import { z } from 'zod';

import { appEnvironmentSchema, type AppEnvironment, type ProcessEnvironment } from './shared.js';

const publicConfigSchema = z.object({
  appEnvironment: appEnvironmentSchema,
});

export interface PublicConfig {
  readonly appEnvironment: AppEnvironment;
}

export const parsePublicConfig = (environment: ProcessEnvironment): PublicConfig =>
  Object.freeze(
    publicConfigSchema.parse({
      appEnvironment: environment.NEXT_PUBLIC_APP_ENV,
    }),
  );

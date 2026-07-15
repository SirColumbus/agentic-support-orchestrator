import { z } from 'zod';

import { parsePublicConfig, type PublicConfig } from './public.js';
import {
  parseInteger,
  readSharedServerInput,
  sharedServerSchema,
  type AppEnvironment,
  type LogLevel,
  type ProcessEnvironment,
} from './shared.js';

const webServerConfigSchema = sharedServerSchema.extend({
  appOrigin: z.url(),
  host: z.string().min(1).max(255),
  port: parseInteger(1, 65_535),
});

export interface WebServerConfig {
  readonly appEnvironment: AppEnvironment;
  readonly appOrigin: string;
  readonly host: string;
  readonly logLevel: LogLevel;
  readonly port: number;
  readonly revision: string;
  readonly version: string;
}

export interface WebConfig {
  readonly public: PublicConfig;
  readonly server: WebServerConfig;
}

export const parseWebConfig = (environment: ProcessEnvironment): WebConfig => {
  const publicConfig = parsePublicConfig(environment);
  const serverConfig = webServerConfigSchema.parse({
    ...readSharedServerInput(environment),
    appOrigin: environment.APP_ORIGIN,
    host: environment.HOSTNAME ?? '0.0.0.0',
    port: environment.PORT ?? '3000',
  });

  if (publicConfig.appEnvironment !== serverConfig.appEnvironment) {
    throw new Error('Public and server application environments must match.');
  }

  return Object.freeze({
    public: publicConfig,
    server: Object.freeze(serverConfig),
  });
};

import 'server-only';

import { parseWebConfig, type WebConfig } from '@aso/config/web';

let cachedConfig: WebConfig | undefined;

export const getWebConfig = (): WebConfig => {
  cachedConfig ??= parseWebConfig(process.env);
  return cachedConfig;
};

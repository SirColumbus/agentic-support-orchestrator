import 'server-only';

import { parseAdminConfig, type AdminConfig } from '@aso/config/admin';

let cachedConfig: AdminConfig | undefined;

export const getAdminConfig = (): AdminConfig => {
  cachedConfig ??= parseAdminConfig(process.env);
  return cachedConfig;
};

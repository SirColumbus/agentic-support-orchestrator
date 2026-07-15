import { getWebConfig } from '../../../../lib/config/server';
import { createHealthBody, healthResponse } from '../../../../lib/health';

export const dynamic = 'force-dynamic';

export function GET(): Response {
  try {
    const config = getWebConfig();
    return healthResponse(createHealthBody('ok', config.server));
  } catch {
    return healthResponse(createHealthBody('unavailable'), 503);
  }
}

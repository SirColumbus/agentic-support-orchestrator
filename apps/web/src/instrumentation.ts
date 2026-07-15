export async function register(): Promise<void> {
  if (process.env['NEXT_RUNTIME'] !== 'nodejs') {
    return;
  }

  const [{ getWebConfig }, { createLogger }] = await Promise.all([
    import('./lib/config/server'),
    import('@aso/logging'),
  ]);
  const config = getWebConfig();
  const logger = createLogger({
    level: config.server.logLevel,
    revision: config.server.revision,
    service: 'web',
    version: config.server.version,
  });

  logger.info({ event: 'web.ready' }, 'web service ready');
}

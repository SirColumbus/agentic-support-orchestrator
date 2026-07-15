import pino, { type DestinationStream, type Logger } from 'pino';

const REDACTED = '[Redacted]';
const CIRCULAR = '[Circular]';
const MAX_DEPTH = 12;

const sensitiveKeyNames = new Set([
  'apikey',
  'authorization',
  'clientsecret',
  'connectionstring',
  'cookie',
  'databaseurl',
  'password',
  'passphrase',
  'proxyauthorization',
  'refreshtoken',
  'secret',
  'setcookie',
  'token',
  'accesstoken',
]);

const normalizeKey = (key: string): string => key.toLowerCase().replaceAll(/[-_]/g, '');

const sanitize = (value: unknown, seen: WeakSet<object>, depth: number): unknown => {
  if (depth > MAX_DEPTH) {
    return REDACTED;
  }

  if (value === null || typeof value !== 'object') {
    return value;
  }

  if (seen.has(value)) {
    return CIRCULAR;
  }
  seen.add(value);

  if (Array.isArray(value)) {
    return value.map((entry) => sanitize(entry, seen, depth + 1));
  }

  const sanitized: Record<string, unknown> = {};
  for (const [key, entry] of Object.entries(value)) {
    sanitized[key] = sensitiveKeyNames.has(normalizeKey(key))
      ? REDACTED
      : sanitize(entry, seen, depth + 1);
  }
  return sanitized;
};

export type ServiceName = 'web' | 'worker';
export type StructuredLogger = Logger;
export type LogLevel = 'fatal' | 'error' | 'warn' | 'info' | 'debug' | 'trace' | 'silent';

export interface LoggerContext {
  readonly level: LogLevel;
  readonly revision: string;
  readonly service: ServiceName;
  readonly version: string;
}

export interface CorrelationBindings {
  readonly correlationId: string;
  readonly jobId?: string;
  readonly requestId?: string;
}

export const createLogger = (context: LoggerContext, destination?: DestinationStream): Logger => {
  const options: pino.LoggerOptions = {
    base: {
      revision: context.revision,
      service: context.service,
      version: context.version,
    },
    formatters: {
      log: (object) => sanitize(object, new WeakSet<object>(), 0) as Record<string, unknown>,
    },
    level: context.level,
    redact: {
      censor: REDACTED,
      paths: [
        'authorization',
        'cookie',
        'password',
        'secret',
        'token',
        'headers.authorization',
        'headers.cookie',
        'headers["set-cookie"]',
        'req.headers.authorization',
        'req.headers.cookie',
      ],
      remove: false,
    },
    timestamp: pino.stdTimeFunctions.isoTime,
  };

  return destination === undefined ? pino(options) : pino(options, destination);
};

export const withCorrelation = (logger: Logger, bindings: CorrelationBindings): Logger =>
  logger.child(bindings);

import { createServer, type Server } from 'node:http';

import type { WorkerConfig } from '@aso/config/worker';
import type { StructuredLogger } from '@aso/logging';

export interface WorkerHealthState {
  ready: boolean;
}

export interface HealthServer {
  readonly server: Server;
  readonly url: string;
  close: () => Promise<void>;
}

const sendJson = (response: import('node:http').ServerResponse, status: number, body: unknown) => {
  response.writeHead(status, {
    'cache-control': 'no-store',
    'content-type': 'application/json; charset=utf-8',
  });
  response.end(JSON.stringify(body));
};

const closeWithTimeout = async (server: Server, timeoutMs: number): Promise<void> => {
  await new Promise<void>((resolve, reject) => {
    const timeout = setTimeout(() => {
      server.closeAllConnections();
      reject(new Error('Health server shutdown timed out.'));
    }, timeoutMs);

    server.close((error) => {
      clearTimeout(timeout);
      if (error === undefined) {
        resolve();
      } else {
        reject(error);
      }
    });
  });
};

export const startHealthServer = async (
  config: WorkerConfig,
  state: WorkerHealthState,
  logger: StructuredLogger,
): Promise<HealthServer> => {
  const build = {
    revision: config.revision,
    service: 'worker',
    version: config.version,
  } as const;
  const server = createServer((request, response) => {
    if (request.method !== 'GET') {
      response.setHeader('allow', 'GET');
      sendJson(response, 405, { ...build, status: 'method_not_allowed' });
      return;
    }

    if (request.url === '/health/live') {
      sendJson(response, 200, { ...build, status: 'ok' });
      return;
    }

    if (request.url === '/health/ready') {
      sendJson(response, state.ready ? 200 : 503, {
        ...build,
        status: state.ready ? 'ok' : 'unavailable',
      });
      return;
    }

    sendJson(response, 404, { ...build, status: 'not_found' });
  });

  server.headersTimeout = 6_000;
  server.keepAliveTimeout = 5_000;
  server.requestTimeout = 5_000;

  await new Promise<void>((resolve, reject) => {
    const handleError = (error: Error) => {
      server.off('listening', handleListening);
      reject(error);
    };
    const handleListening = () => {
      server.off('error', handleError);
      resolve();
    };
    server.once('error', handleError);
    server.once('listening', handleListening);
    server.listen(config.healthPort, config.healthHost);
  });

  const address = server.address();
  if (address === null || typeof address === 'string') {
    await closeWithTimeout(server, config.shutdownTimeoutMs);
    throw new Error('Health server did not bind to a TCP address.');
  }

  logger.info(
    { event: 'worker.health_listening', healthPort: address.port },
    'health server listening',
  );

  return {
    close: () => closeWithTimeout(server, config.shutdownTimeoutMs),
    server,
    url: `http://127.0.0.1:${String(address.port)}`,
  };
};

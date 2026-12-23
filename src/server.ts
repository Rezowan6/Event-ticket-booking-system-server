import { createApp } from './app.js';
import { env } from './configs/env.js';
import { prisma } from './database/prisma.js';
import { startBackgroundJobs, stopBackgroundJobs } from './jobs/backgroundJobs.js';
import { logger } from './utils/logger.js';

const app = createApp();

const server = app.listen(env.PORT, () => {
  logger.info(
    {
      port: env.PORT,
      env: env.NODE_ENV,
      frontend: env.FRONTEND_URL,
    },
    `Server listening on port ${env.PORT}`,
  );
  startBackgroundJobs();
});

let shuttingDown = false;

async function shutdown(signal: string): Promise<void> {
  if (shuttingDown) return;
  shuttingDown = true;
  logger.info({ signal }, 'Shutting down gracefully');

  const forceExit = setTimeout(() => {
    logger.error('Forced shutdown after four-minute drain timeout');
    process.exit(1);
  }, 4 * 60_000);
  forceExit.unref();

  try {
    const serverClosed = new Promise<void>((resolve, reject) => {
      server.close((error) => {
        if (error) reject(error);
        else resolve();
      });
    });

    await Promise.all([stopBackgroundJobs(), serverClosed]);
    await prisma.$disconnect();
    clearTimeout(forceExit);
    process.exit(0);
  } catch (error) {
    logger.error({ err: error, signal }, 'Graceful shutdown failed');
    await prisma.$disconnect().catch((disconnectError: unknown) => {
      logger.error({ err: disconnectError }, 'Prisma disconnect failed during shutdown');
    });
    process.exit(1);
  }
}

process.on('SIGTERM', () => {
  void shutdown('SIGTERM');
});
process.on('SIGINT', () => {
  void shutdown('SIGINT');
});

process.on('unhandledRejection', (reason) => {
  logger.error({ reason }, 'Unhandled rejection');
});

process.on('uncaughtException', (err) => {
  logger.error({ err }, 'Uncaught exception');
  void shutdown('uncaughtException');
});

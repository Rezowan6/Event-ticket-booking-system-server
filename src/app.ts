import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import pinoHttp from 'pino-http';
import { corsOptions } from './configs/cors.js';
import { env } from './configs/env.js';
import { requestIdMiddleware } from './middlewares/requestId.middleware.js';
import { globalRateLimiter } from './middlewares/rateLimit.middleware.js';
import { notFoundMiddleware } from './middlewares/notFound.middleware.js';
import { globalErrorHandler } from './middlewares/globalErrorHandler.js';
import { apiRouter } from './routes/index.js';
import { logger } from './utils/logger.js';

export function createApp() {
  const app = express();

  if (env.TRUST_PROXY) {
    app.set('trust proxy', 1);
  }

  app.use(requestIdMiddleware);
  app.use(
    pinoHttp({
      logger,
      customProps: (req) => ({
        requestId: req.requestId,
      }),
      autoLogging: env.NODE_ENV !== 'test',
    }),
  );
  app.use(helmet());
  app.use(cors(corsOptions));
  app.use(globalRateLimiter);

  // Stripe webhook raw body will be mounted before json parser in a later phase
  app.use(express.json({ limit: '1mb' }));
  app.use(express.urlencoded({ extended: true, limit: '1mb' }));
  app.use(cookieParser());

  app.get('/health', (_req, res) => {
    res.status(200).json({
      success: true,
      message: 'OK',
      data: { status: 'healthy', timestamp: new Date().toISOString() },
    });
  });

  app.use('/api/v1', apiRouter);

  app.use(notFoundMiddleware);
  app.use(globalErrorHandler);

  return app;
}

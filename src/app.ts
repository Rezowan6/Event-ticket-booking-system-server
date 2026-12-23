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
import { stripeWebhookRoutes } from './modules/payment/gateways/stripe/stripe.webhook.routes.js';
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
  // Stripe must receive the original request bytes before any body parser.
  // Keep this signed provider endpoint outside the browser/API rate limiter.
  app.use('/api/v1/webhooks/stripe', stripeWebhookRoutes);

  app.use(globalRateLimiter);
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

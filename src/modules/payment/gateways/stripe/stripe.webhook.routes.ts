import express, { Router } from 'express';
import { asyncHandler } from '../../../../middlewares/asyncHandler.js';
import { stripeWebhookController } from './stripe.webhook.controller.js';

const stripeWebhookRoutes = Router();

stripeWebhookRoutes.post(
  '/',
  express.raw({ type: 'application/json', limit: '1mb' }),
  asyncHandler(stripeWebhookController.receive),
);

export { stripeWebhookRoutes };

import { Router } from 'express';
import { healthController } from './health.controller.js';

const healthRoutes = Router();

healthRoutes.get('/', (req, res) => healthController.check(req, res));

export { healthRoutes };

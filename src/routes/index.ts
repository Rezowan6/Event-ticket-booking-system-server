import { Router } from 'express';
import { healthRoutes } from '../modules/health/health.routes.js';
import { authRoutes } from '../modules/auth/auth.routes.js';
import { userRoutes, adminUserRoutes } from '../modules/user/user.routes.js';
import { eventRoutes } from '../modules/event/event.routes.js';
import { ticketTypeRoutes } from '../modules/ticketType/ticketType.routes.js';
import { bookingRoutes } from '../modules/booking/booking.routes.js';
import { ticketRoutes } from '../modules/ticket/ticket.routes.js';
import { paymentRoutes } from '../modules/payment/payment.routes.js';

const apiRouter = Router();

apiRouter.use('/health', healthRoutes);
apiRouter.use('/auth', authRoutes);
apiRouter.use('/users', userRoutes);
apiRouter.use('/admin/users', adminUserRoutes);
apiRouter.use('/', eventRoutes);
apiRouter.use('/', ticketTypeRoutes);
apiRouter.use('/', bookingRoutes);
apiRouter.use('/', ticketRoutes);
apiRouter.use('/', paymentRoutes);

export { apiRouter };

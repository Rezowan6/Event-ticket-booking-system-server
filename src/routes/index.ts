import { Router } from 'express';
import { healthRoutes } from '../modules/health/health.routes.js';
import { authRoutes } from '../modules/auth/auth.routes.js';
import { userRoutes, adminUserRoutes } from '../modules/user/user.routes.js';
import { eventRoutes, adminEventRoutes } from '../modules/event/event.routes.js';
import { ticketTypeRoutes } from '../modules/ticketType/ticketType.routes.js';
import { bookingRoutes, adminBookingRoutes } from '../modules/booking/booking.routes.js';
import { ticketRoutes } from '../modules/ticket/ticket.routes.js';
import { paymentRoutes, adminPaymentRoutes } from '../modules/payment/payment.routes.js';
import { dashboardRoutes } from '../modules/dashboard/dashboard.routes.js';

const apiRouter = Router();

apiRouter.use('/health', healthRoutes);
apiRouter.use('/dashboard', dashboardRoutes);
apiRouter.use('/auth', authRoutes);
apiRouter.use('/users', userRoutes);
apiRouter.use('/admin/users', adminUserRoutes);
apiRouter.use('/admin/events', adminEventRoutes);
apiRouter.use('/admin/bookings', adminBookingRoutes);
apiRouter.use('/', eventRoutes);
apiRouter.use('/', ticketTypeRoutes);
apiRouter.use('/', bookingRoutes);
apiRouter.use('/', ticketRoutes);
apiRouter.use('/', paymentRoutes);
apiRouter.use('/', adminPaymentRoutes);

export { apiRouter };

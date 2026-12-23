import type { Request, Response } from 'express';
import { sendResponse } from '../../utils/sendResponse.js';
import { paymentAdminService } from './payment.admin.service.js';
import type {
  AdminBookingIdParams,
  AdminPaymentListQuery,
  AdminRefundBody,
} from './payment.admin.validation.js';

export class PaymentAdminController {
  listPayments = async (req: Request, res: Response): Promise<void> => {
    const result = await paymentAdminService.listPayments(
      req.query as unknown as AdminPaymentListQuery,
    );

    sendResponse({
      res,
      message: 'Admin payments fetched successfully',
      data: result.data,
      meta: result.meta,
    });
  };

  getPaymentReviewBooking = async (req: Request, res: Response): Promise<void> => {
    const { bookingId } = req.params as unknown as AdminBookingIdParams;
    const booking = await paymentAdminService.getPaymentReviewBooking(bookingId);

    sendResponse({
      res,
      message: 'Payment review booking fetched successfully',
      data: booking,
    });
  };

  requestFullRefund = async (req: Request, res: Response): Promise<void> => {
    const { bookingId } = req.params as unknown as AdminBookingIdParams;
    const { reason } = req.body as AdminRefundBody;
    const result = await paymentAdminService.requestFullRefund(
      bookingId,
      req.user!.id,
      reason,
      req.ip,
    );

    sendResponse({
      res,
      statusCode: 202,
      message: 'Refund request accepted',
      data: result,
    });
  };
}

export const paymentAdminController = new PaymentAdminController();

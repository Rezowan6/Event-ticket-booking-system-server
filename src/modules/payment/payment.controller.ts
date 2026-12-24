import type { Request, Response } from 'express';
import { sendResponse } from '../../utils/sendResponse.js';
import { paymentService } from './payment.service.js';
import type { PaymentListQueryParams } from './payment.validation.js';
import type { CheckoutReturnQueryParams } from './payment.validation.js';

export class PaymentController {
  listMine = async (req: Request, res: Response): Promise<void> => {
    const result = await paymentService.listMyPayments(
      req.user!.id,
      req.query as unknown as PaymentListQueryParams,
    );

    sendResponse({
      res,
      message: 'Payment history fetched successfully',
      data: result.data,
      meta: result.meta,
    });
  };
  getCheckoutReturn = async (req: Request, res: Response): Promise<void> => {
    const { bookingId, sessionId } = req.query as unknown as CheckoutReturnQueryParams;

    const result = await paymentService.getCheckoutReturnStatus(bookingId, sessionId);

    sendResponse({
      res,
      message: 'Checkout status fetched successfully',
      data: result,
    });
  };
}

export const paymentController = new PaymentController();

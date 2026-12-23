export interface CreateTicketTypeInput {
  name: string;
  description?: string;
  priceAmount: number;
  currency: string;
  totalQuantity: number;
  salesStartAt?: Date;
  salesEndAt?: Date;
}

export interface UpdateTicketTypeInput {
  name?: string;
  description?: string | null;
  priceAmount?: number;
  currency?: string;
  totalQuantity?: number;
  salesStartAt?: Date | null;
  salesEndAt?: Date | null;
  isActive?: boolean;
}

export interface TicketTypeListItem {
  id: string;
  eventId: string;
  name: string;
  description: string | null;
  priceAmount: number;
  currency: string;
  totalQuantity: number;
  availableQuantity: number;
  reservedQuantity: number;
  soldQuantity: number;
  salesStartAt: Date | null;
  salesEndAt: Date | null;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

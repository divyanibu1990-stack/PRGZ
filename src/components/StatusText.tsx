import type { OrderStatus, PaymentStatus } from '../shared/types';
import { ORDER_STATUS_LABELS } from '../utils/agencyLogic';

const ORDER_STATUS_COLOR: Record<OrderStatus, string> = {
  awaiting_approval: 'text-[#fbbf24]',
  approved: 'text-[#34d399]',
  confirmed: 'text-[#93c5fd]',
  paid: 'text-[#60a5fa]',
  in_progress: 'text-[#c4b5fd]',
  review: 'text-[#fbbf24]',
  ready: 'text-[#a78bfa]',
  delivered: 'text-[#34d399]',
  cancelled: 'text-[#f87171]',
};

const PAYMENT_STATUS_COLOR: Record<PaymentStatus, string> = {
  pending: 'text-[#fbbf24]',
  succeeded: 'text-[#34d399]',
  refunded: 'text-[#98a2b8]',
  failed: 'text-[#f87171]',
};

export function OrderStatusText({ status }: { status: OrderStatus }) {
  return (
    <span className={`font-medium whitespace-nowrap ${ORDER_STATUS_COLOR[status]}`}>
      {ORDER_STATUS_LABELS[status]}
    </span>
  );
}

export function PaymentStatusText({ status }: { status: PaymentStatus }) {
  const label =
    status === 'succeeded'
      ? 'Paid'
      : status === 'pending'
      ? 'Pending'
      : status === 'refunded'
      ? 'Refunded'
      : 'Failed';
  return (
    <span className={`font-medium whitespace-nowrap ${PAYMENT_STATUS_COLOR[status]}`}>
      {label}
    </span>
  );
}

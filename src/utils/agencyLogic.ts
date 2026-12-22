import type {
  AutomationEvent,
  OrderRecord,
  OrderStatus,
  PaymentRecord,
} from '../shared/types';

export const ORDER_STAGE_ORDER: OrderStatus[] = [
  'awaiting_approval',
  'approved',
  'paid',
  'in_progress',
  'review',
  'ready',
  'delivered',
];

export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  awaiting_approval: 'Awaiting Approval',
  approved: 'Approved · Pay Now',
  confirmed: 'Order Confirmed',
  paid: 'Payment Received',
  in_progress: 'In Production',
  review: 'Client Review',
  ready: 'Order Ready',
  delivered: 'Delivered',
  cancelled: 'Cancelled',
};

export const STATUS_PROGRESS_MAP: Record<OrderStatus, number> = {
  awaiting_approval: 12,
  approved: 25,
  confirmed: 20,
  paid: 35,
  in_progress: 58,
  review: 78,
  ready: 92,
  delivered: 100,
  cancelled: 0,
};

export function canCustomerPayOrder(
  order: Pick<OrderRecord, 'ownerApproved' | 'status' | 'paymentStatus'>
): boolean {
  if (order.paymentStatus !== 'pending') return false;
  if (order.status === 'cancelled' || order.status === 'awaiting_approval') return false;
  return Boolean(order.ownerApproved);
}

export function calculateOrderTotals(
  basePrice: number,
  addOnPrices: number[],
  discountAmount = 0
): { subtotal: number; discount: number; totalAmount: number } {
  const safeBase = Number.isFinite(basePrice) && basePrice > 0 ? basePrice : 0;
  const addOnsSum = addOnPrices.reduce(
    (sum, price) => sum + (Number.isFinite(price) && price > 0 ? price : 0),
    0
  );
  const subtotal = Math.round((safeBase + addOnsSum) * 100) / 100;
  const safeDiscount =
    Number.isFinite(discountAmount) && discountAmount > 0
      ? Math.min(subtotal, Math.round(discountAmount * 100) / 100)
      : 0;
  const totalAmount = Math.round((subtotal - safeDiscount) * 100) / 100;
  return { subtotal, discount: safeDiscount, totalAmount };
}

export function normalizePhoneForWhatsApp(rawPhone: string): string {
  const digits = rawPhone.replace(/[^\d]/g, '');
  if (digits.length < 7) return '';
  return digits.slice(0, 15);
}

export function buildWhatsAppLink(rawPhone: string, message: string): string {
  const normalized = normalizePhoneForWhatsApp(rawPhone);
  if (!normalized) return '';
  return `https://wa.me/${normalized}?text=${encodeURIComponent(message)}`;
}

export function renderTemplateMessage(
  template: string,
  variables: Record<string, string | number>
): string {
  return template.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_match, key) => {
    const val = variables[key];
    return val === undefined || val === null ? '' : String(val);
  });
}

export function getAutomationEventsForStatusChange(
  previousStatus: OrderStatus | null,
  nextStatus: OrderStatus,
  paymentTransitionedToSucceeded: boolean
): AutomationEvent[] {
  const events: AutomationEvent[] = [];
  if (previousStatus === null && (nextStatus === 'awaiting_approval' || nextStatus === 'confirmed')) {
    events.push('order_confirmed');
  }
  if (previousStatus !== 'approved' && nextStatus === 'approved') {
    events.push('order_approved');
  }
  if (paymentTransitionedToSucceeded) {
    events.push('payment_successful');
  }
  if (nextStatus === 'ready' && previousStatus !== 'ready') {
    events.push('order_ready');
  }
  return events;
}

export function resolveOrderPrice(
  packagePrice: number,
  addOnPrices: number[],
  customAmount?: number | null
): { subtotal: number; discount: number; totalAmount: number; pricingMode: 'fixed' | 'custom' } {
  if (typeof customAmount === 'number' && Number.isFinite(customAmount) && customAmount >= 0) {
    const rounded = Math.round(customAmount * 100) / 100;
    return { subtotal: rounded, discount: 0, totalAmount: rounded, pricingMode: 'custom' };
  }
  const totals = calculateOrderTotals(packagePrice, addOnPrices);
  return { ...totals, pricingMode: 'fixed' };
}

export function formatCurrency(amount: number, currency = 'INR'): string {
  try {
    return new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency,
      maximumFractionDigits: amount % 1 === 0 ? 0 : 2,
    }).format(amount);
  } catch {
    return `₹${amount.toLocaleString('en-IN')}`;
  }
}

export function formatPackagePrice(amount: number): string {
  if (amount <= 0) return 'Custom Price';
  return formatCurrency(amount);
}

export function formatDateShort(isoDate: string): string {
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export function formatDateTime(isoDate: string): string {
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export function isValidHttpUrl(value: string): boolean {
  if (!value.trim()) return true;
  try {
    const parsed = new URL(value.trim());
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function isValidSenderEmail(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) return false;
  const plainEmail = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;
  const displayEmail = /^[^<>]+<\s*([^\s@<>]+@[^\s@<>]+\.[^\s@<>]+)\s*>$/;
  if (plainEmail.test(trimmed)) return true;
  const match = displayEmail.exec(trimmed);
  return Boolean(match && plainEmail.test(match[1]));
}

export function isValidActionTokenFormat(value: string): boolean {
  return /^[a-f0-9]{64}$/i.test(value.trim());
}

export const RESERVED_USERNAMES = new Set([
  'admin',
  'administrator',
  'owner',
  'root',
  'system',
  'support',
  'help',
  'billing',
  'staff',
  'agency',
  'prgz',
  'prgzsolvey',
]);

export function normalizeUsername(raw: string): string {
  return raw.trim().toLowerCase();
}

export function validateUsername(
  raw: string
): { ok: true; username: string } | { ok: false; error: string } {
  const username = normalizeUsername(raw);
  if (username.length < 3 || username.length > 30) {
    return { ok: false, error: 'Username must be between 3 and 30 characters.' };
  }
  if (!/^[a-z0-9][a-z0-9._-]*[a-z0-9]$/.test(username)) {
    return {
      ok: false,
      error: 'Username can use letters, numbers, dots, underscores, or hyphens, and must start and end with a letter or number.',
    };
  }
  if (/\.\.|__|--/.test(username)) {
    return { ok: false, error: 'Username cannot contain consecutive dots, underscores, or hyphens.' };
  }
  if (RESERVED_USERNAMES.has(username)) {
    return { ok: false, error: 'That username is reserved. Please choose another one.' };
  }
  return { ok: true, username };
}

export function normalizeOrderNumber(raw: string): string {
  return raw.trim().toUpperCase();
}

export interface ClaimableCustomerSummary {
  id: string;
  email: string;
  hasAccount: boolean;
}

export interface ClaimableOrderSummary {
  id: string;
  orderNumber: string;
  customerId: string;
  customerEmail: string;
}

export type GuestClaimDecision =
  | { kind: 'new_account' }
  | {
      kind: 'claim_guest';
      primaryCustomerId: string | null;
      orderIdsToLink: string[];
    }
  | {
      kind: 'reject';
      status: 400 | 403 | 409;
      error: string;
    };

/**
 * Pure verifier deciding whether /api/auth/register creates a fresh account,
 * atomically claims an existing unclaimed guest customer & all matching
 * unclaimed orders for the normalized email, or rejects the request without
 * leaking order details.
 */
export function evaluateGuestOrderClaim(params: {
  email: string;
  existingOrderNumber?: string;
  customers: ClaimableCustomerSummary[];
  orders: ClaimableOrderSummary[];
}): GuestClaimDecision {
  const emailNorm = params.email.trim().toLowerCase();
  const orderNumNorm = params.existingOrderNumber
    ? normalizeOrderNumber(params.existingOrderNumber)
    : '';

  const customerMap = new Map<string, ClaimableCustomerSummary>();
  for (const c of params.customers) {
    customerMap.set(c.id, c);
  }

  const emailCustomers = params.customers.filter(
    (c) => c.email.trim().toLowerCase() === emailNorm
  );
  const alreadyHasAccount = emailCustomers.some((c) => c.hasAccount);
  if (alreadyHasAccount) {
    return {
      kind: 'reject',
      status: 409,
      error: 'An account with this email already exists. Please sign in.',
    };
  }

  const ordersForEmail = params.orders.filter(
    (o) => o.customerEmail.trim().toLowerCase() === emailNorm
  );
  const emailOwnedByRegisteredAccount = ordersForEmail.some((o) =>
    Boolean(customerMap.get(o.customerId)?.hasAccount)
  );
  if (emailOwnedByRegisteredAccount) {
    return {
      kind: 'reject',
      status: 409,
      error: 'Orders for this email are already linked to a registered account. Please sign in.',
    };
  }

  // Case A: No Existing Order Number supplied
  if (!orderNumNorm) {
    if (emailCustomers.length > 0 || ordersForEmail.length > 0) {
      return {
        kind: 'reject',
        status: 409,
        error:
          'This email already has existing order records. Enter your Existing Order Number to verify and link them to your new account.',
      };
    }
    return { kind: 'new_account' };
  }

  // Case B: Existing Order Number supplied — verify exact order number + exact email match
  const matchedOrder = ordersForEmail.find(
    (o) => normalizeOrderNumber(o.orderNumber) === orderNumNorm
  );
  if (!matchedOrder) {
    return {
      kind: 'reject',
      status: 403,
      error:
        'Unable to verify that order number and email combination. Check both details or leave Existing Order Number blank to register a new account.',
    };
  }

  const matchedOwner = customerMap.get(matchedOrder.customerId);
  if (matchedOwner?.hasAccount) {
    return {
      kind: 'reject',
      status: 409,
      error: 'This order is already linked to a registered client account. Please sign in.',
    };
  }

  // Link all unclaimed orders sharing this exact normalized email
  const unclaimedOrderIds = ordersForEmail
    .filter((o) => !customerMap.get(o.customerId)?.hasAccount)
    .map((o) => o.id);

  const primaryCustomerId =
    (matchedOwner && !matchedOwner.hasAccount ? matchedOwner.id : null) ||
    emailCustomers.find((c) => !c.hasAccount)?.id ||
    null;

  return {
    kind: 'claim_guest',
    primaryCustomerId,
    orderIdsToLink: unclaimedOrderIds,
  };
}

export function sanitizeCsvCell(value: unknown): string {
  const str = String(value ?? '');
  const trimmed = str.replace(/\r?\n/g, ' ');
  const neutralized = /^[=+\-@\t\r]/.test(trimmed) ? `'${trimmed}` : trimmed;
  return `"${neutralized.replace(/"/g, '""')}"`;
}

export function buildCsvDocument(headers: string[], rows: unknown[][]): string {
  const headerLine = headers.map(sanitizeCsvCell).join(',');
  const dataLines = rows.map((row) => row.map(sanitizeCsvCell).join(','));
  return [headerLine, ...dataLines].join('\n');
}

export function computeOrderStatsSummary(
  orders: OrderRecord[],
  payments: PaymentRecord[]
): {
  totalRevenue: number;
  pendingRevenue: number;
  activeCount: number;
  readyCount: number;
  deliveredCount: number;
} {
  const totalRevenue = payments
    .filter((p) => p.status === 'succeeded')
    .reduce((sum, p) => sum + p.amount, 0);

  const pendingRevenue = orders
    .filter((o) => o.paymentStatus === 'pending' && o.status !== 'cancelled')
    .reduce((sum, o) => sum + o.totalAmount, 0);

  const activeCount = orders.filter(
    (o) =>
      o.status === 'awaiting_approval' ||
      o.status === 'approved' ||
      o.status === 'confirmed' ||
      o.status === 'paid' ||
      o.status === 'in_progress' ||
      o.status === 'review'
  ).length;
  const readyCount = orders.filter((o) => o.status === 'ready').length;
  const deliveredCount = orders.filter((o) => o.status === 'delivered').length;

  return {
    totalRevenue: Math.round(totalRevenue * 100) / 100,
    pendingRevenue: Math.round(pendingRevenue * 100) / 100,
    activeCount,
    readyCount,
    deliveredCount,
  };
}

export const AGENCY_ADD_ONS = [
  {
    id: 'addon-priority',
    name: 'Priority 7-Day Sprint',
    price: 12000,
    description: 'Dedicated daily engineering milestones with accelerated QA handoff.',
  },
  {
    id: 'addon-automation',
    name: 'WhatsApp & Email Workflow Pack',
    price: 9500,
    description: 'Automated order confirmation, payment receipt, and delivery notifications wired to your backend.',
  },
  {
    id: 'addon-seo',
    name: 'Technical SEO & Analytics Setup',
    price: 6500,
    description: 'Structured metadata, sitemap, social share cards, and conversion funnel tracking.',
  },
  {
    id: 'addon-care',
    name: '60-Day Post-Launch Care',
    price: 8000,
    description: 'Bug fixes, dependency updates, and deployment support for two months after launch.',
  },
];

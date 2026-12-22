export type OrderStatus =
  | 'awaiting_approval'
  | 'approved'
  | 'confirmed'
  | 'paid'
  | 'in_progress'
  | 'review'
  | 'ready'
  | 'delivered'
  | 'cancelled';

export type PaymentStatus = 'pending' | 'succeeded' | 'refunded' | 'failed';

export type PaymentMethod = 'card' | 'upi' | 'bank_transfer' | 'stripe_link';

export type AutomationEvent =
  | 'order_confirmed'
  | 'order_approved'
  | 'payment_successful'
  | 'order_ready';

export type AutomationChannel = 'whatsapp' | 'email';

export interface ServicePackage {
  id: string;
  name: string;
  category: string;
  tagline: string;
  description: string;
  price: number;
  deliveryDays: number;
  revisions: number;
  features: string[];
  featured: boolean;
  active: boolean;
}

export interface AddOnItem {
  id: string;
  name: string;
  price: number;
  description: string;
}

export interface CustomerRecord {
  id: string;
  username?: string;
  name: string;
  email: string;
  phone: string;
  company: string;
  country: string;
  notes: string;
  totalOrders: number;
  totalSpent: number;
  hasAccount: boolean;
  mustChangePassword?: boolean;
  emailVerified?: boolean;
  emailVerifiedAt?: string;
  createdAt: string;
  lastActiveAt: string;
}

export interface OrderTimelineEntry {
  id: string;
  author: 'client' | 'agency' | 'system';
  authorName: string;
  message: string;
  createdAt: string;
}

export interface OrderRecord {
  id: string;
  orderNumber: string;
  customerId: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  serviceId: string;
  serviceName: string;
  addOns: { id: string; name: string; price: number }[];
  projectTitle: string;
  projectBrief: string;
  subtotal: number;
  discount: number;
  totalAmount: number;
  pricingMode?: 'fixed' | 'custom';
  ownerApproved?: boolean;
  approvedAt?: string;
  rejectionReason?: string;
  status: OrderStatus;
  paymentStatus: PaymentStatus;
  paymentMethod: PaymentMethod;
  dueDate: string;
  deliverableUrl: string;
  whatsappOptIn: boolean;
  emailOptIn: boolean;
  progress: number;
  timeline: OrderTimelineEntry[];
  createdAt: string;
  updatedAt: string;
}

export interface PaymentRecord {
  id: string;
  receiptNumber: string;
  orderId: string;
  orderNumber: string;
  customerId: string;
  customerName: string;
  customerEmail: string;
  amount: number;
  currency: string;
  method: PaymentMethod;
  status: PaymentStatus;
  referenceCode: string;
  notes: string;
  createdAt: string;
}

export interface AutomationTemplate {
  id: string;
  event: AutomationEvent;
  channel: AutomationChannel;
  name: string;
  subject: string;
  body: string;
  enabled: boolean;
  updatedAt: string;
}

export interface AutomationLog {
  id: string;
  orderId: string;
  orderNumber: string;
  customerId: string;
  customerName: string;
  event: AutomationEvent;
  channel: AutomationChannel;
  recipient: string;
  subject: string;
  messagePreview: string;
  deliveryMode: 'live' | 'sandbox_ready';
  status: 'sent' | 'queued' | 'failed';
  whatsappLaunchUrl?: string;
  errorMessage?: string;
  createdAt: string;
}

export interface InquiryRecord {
  id: string;
  name: string;
  email: string;
  phone: string;
  company: string;
  serviceInterest: string;
  budgetRange: string;
  message: string;
  status: 'new' | 'contacted' | 'converted' | 'archived';
  createdAt: string;
}

export interface AdminOverviewStats {
  totalRevenue: number;
  pendingRevenue: number;
  totalOrders: number;
  activeOrders: number;
  readyOrders: number;
  totalCustomers: number;
  conversionRate: number;
  automationSentCount: number;
  openInquiries: number;
  monthlyRevenue: { month: string; revenue: number; orders: number }[];
  ordersByStatus: { status: string; label: string; count: number }[];
  topServices: { serviceName: string; revenue: number; count: number }[];
}

export interface AuthUser {
  role: 'customer' | 'admin';
  id: string;
  name: string;
  email: string;
  username?: string;
  phone?: string;
  company?: string;
  mustChangePassword?: boolean;
  emailVerified?: boolean;
}

export interface EmailProviderStatus {
  configured: boolean;
  apiKeySet: boolean;
  emailFrom: string;
  emailFromConfigured: boolean;
  emailFromValid: boolean;
  usingDefaultFrom: boolean;
  mockMode: boolean;
  setupInstructions: string[];
}

export interface RealtimeEventPayload {
  id: string;
  type:
    | 'connected'
    | 'order:created'
    | 'order:approved'
    | 'order:paid'
    | 'order:updated'
    | 'order:message'
    | 'inquiry:created'
    | 'automation:sent'
    | 'services:updated';
  orderId?: string;
  orderNumber?: string;
  status?: OrderStatus;
  summary?: string;
  timestamp: string;
}

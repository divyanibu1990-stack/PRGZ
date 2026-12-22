import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import type {
  AutomationLog,
  AutomationTemplate,
  CustomerRecord,
  InquiryRecord,
  OrderRecord,
  PaymentRecord,
  ServicePackage,
} from '../src/shared/types';
import { buildWhatsAppLink } from '../src/utils/agencyLogic';

export interface StoredCustomer extends CustomerRecord {
  passwordHash?: string;
  tokenVersion?: number;
}

export type EmailTokenPurpose = 'verify_email' | 'password_reset';

export interface EmailActionToken {
  id: string;
  purpose: EmailTokenPurpose;
  customerId: string;
  email: string;
  tokenHash: string;
  expiresAt: string;
  usedAt?: string;
  createdAt: string;
}

export interface DatabaseSchema {
  adminCredentialHash: string | null;
  adminEmail: string;
  adminName: string;
  services: ServicePackage[];
  customers: StoredCustomer[];
  orders: OrderRecord[];
  payments: PaymentRecord[];
  templates: AutomationTemplate[];
  automationLogs: AutomationLog[];
  inquiries: InquiryRecord[];
  emailTokens?: EmailActionToken[];
  orderSeq: number;
  receiptSeq: number;
}

const DATA_DIR = process.env.PRGZ_DATA_DIR
  ? path.resolve(process.env.PRGZ_DATA_DIR)
  : path.resolve(process.cwd(), 'data');
const DB_FILE = path.join(DATA_DIR, 'prgz-solvey-db.json');

function isoDaysAgo(days: number, hourOffset = 10): string {
  const d = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
  d.setUTCHours(hourOffset, 15, 0, 0);
  return d.toISOString();
}

function isoDaysAhead(days: number): string {
  const d = new Date(Date.now() + days * 24 * 60 * 60 * 1000);
  d.setUTCHours(17, 0, 0, 0);
  return d.toISOString();
}

export function createSeedDatabase(): DatabaseSchema {
  const services: ServicePackage[] = [
    {
      id: 'srv-brand-web',
      name: 'Brand Flagship Website',
      category: 'Web Experience',
      tagline: 'Editorial agency-grade landing and conversion architecture.',
      description:
        'Custom responsive frontend with conversion-tested storytelling, motion polish, technical SEO metadata, and integrated lead capture connected directly to your inbox and WhatsApp.',
      price: 25000,
      deliveryDays: 10,
      revisions: 3,
      features: [
        'Custom UI design system in your brand palette',
        'Mobile-first responsive build with fast page loads',
        'Lead inquiry form with instant email notification',
        'Analytics, OpenGraph metadata, and launch support',
      ],
      featured: false,
      active: true,
    },
    {
      id: 'srv-fullstack-platform',
      name: 'Full-Stack Web Platform',
      category: 'Web Application',
      tagline: 'End-to-end frontend, backend API, database, and owner console.',
      description:
        'Built for businesses launching a client-ready product: secure customer authentication, REST API backend, persistent database, customer portal, and a password-protected owner website.',
      price: 95000,
      deliveryDays: 21,
      revisions: 4,
      features: [
        'React TypeScript frontend & Express API backend',
        'Persistent database schema with role-based access',
        'Separate Customer Portal & password-locked Owner Website',
        'Real-time order, approval, payment & delivery notifications',
      ],
      featured: true,
      active: true,
    },
    {
      id: 'srv-ecommerce-auto',
      name: 'Commerce & Automation Suite',
      category: 'E-Commerce',
      tagline: 'Online storefront wired with live payment tracking and WhatsApp updates.',
      description:
        'A complete ordering engine with product catalog, checkout pipeline, receipt invoicing, CRM customer profiles, and automated WhatsApp + Email alerts at every stage.',
      price: 68000,
      deliveryDays: 16,
      revisions: 3,
      features: [
        'Dynamic service/product catalog & checkout flow',
        'Payment records, receipts & CSV financial export',
        'WhatsApp & Email template automation engine',
        'Customer CRM with order history & internal notes',
      ],
      featured: true,
      active: true,
    },
    {
      id: 'srv-admin-dashboard',
      name: 'Custom SaaS & Owner Console',
      category: 'Internal Tools',
      tagline: 'High-density analytics, operations tables, and workflow controls.',
      description:
        'Replace scattered spreadsheets with a unified command center featuring interactive revenue charts, customer segmentation, role permissions, and instant exports.',
      price: 54000,
      deliveryDays: 14,
      revisions: 3,
      features: [
        'Interactive revenue & cohort analytics charts',
        'Searchable customer, order, and purchase ledgers',
        'One-click CSV export and audit history timeline',
        'API webhooks for third-party CRM integration',
      ],
      featured: false,
      active: true,
    },
    {
      id: 'srv-mobile-pwa',
      name: 'Mobile Web & Client App',
      category: 'Mobile Experience',
      tagline: 'Thumb-friendly client app experience across iOS, Android, and desktop.',
      description:
        'Deliver a polished installable progressive web app with smooth navigation, offline resilience, live order status updates, and direct customer messaging.',
      price: 75000,
      deliveryDays: 18,
      revisions: 3,
      features: [
        'Installable Progressive Web App architecture',
        'Dedicated customer status tracker & notifications',
        'Responsive dark/light interface engineering',
        'Performance profiling and cross-device QA',
      ],
      featured: false,
      active: true,
    },
    {
      id: 'srv-retainer-care',
      name: 'Growth Engineering Retainer',
      category: 'Ongoing Partner',
      tagline: 'Monthly engineering sprints, automation tuning, and priority support.',
      description:
        'Keep your product evolving after launch with dedicated weekly feature drops, infrastructure monitoring, conversion experiments, and direct WhatsApp access.',
      price: 42000,
      deliveryDays: 30,
      revisions: 6,
      features: [
        '40 hours of senior full-stack engineering per month',
        'Continuous UI polish and new feature launches',
        'WhatsApp & email funnel optimization',
        'Priority same-day bug resolution SLA',
      ],
      featured: false,
      active: true,
    },
  ];

  const customers: StoredCustomer[] = [
    {
      id: 'cust-101',
      name: 'Rohan Mehta',
      email: 'rohan@veltraxlabs.in',
      phone: '+91 98201 44510',
      company: 'Veltrax Labs',
      country: 'India',
      notes: 'Enterprise SaaS client in Mumbai. Prefers WhatsApp summaries every Friday.',
      totalOrders: 2,
      totalSpent: 155500,
      hasAccount: false,
      createdAt: isoDaysAgo(58),
      lastActiveAt: isoDaysAgo(1),
    },
    {
      id: 'cust-102',
      name: 'Maya Krishnan',
      email: 'maya@nordicatelier.in',
      phone: '+91 98400 77812',
      company: 'Nordic Atelier',
      country: 'India',
      notes: 'Launching autumn collection storefront in Bengaluru with automated GST receipts.',
      totalOrders: 1,
      totalSpent: 77500,
      hasAccount: false,
      createdAt: isoDaysAgo(34),
      lastActiveAt: isoDaysAgo(2),
    },
    {
      id: 'cust-103',
      name: 'Vikram Deshmukh',
      email: 'vikram@kestrelpay.in',
      phone: '+91 97650 11890',
      company: 'Kestrel Pay',
      country: 'India',
      notes: 'Requested dark-mode operations portal for Pune finance analysts.',
      totalOrders: 1,
      totalSpent: 62000,
      hasAccount: false,
      createdAt: isoDaysAgo(21),
      lastActiveAt: isoDaysAgo(3),
    },
    {
      id: 'cust-104',
      name: 'Ananya Nair',
      email: 'ananya@soliswellness.in',
      phone: '+91 98450 22190',
      company: 'Solis Wellness',
      country: 'India',
      notes: 'Interested in booking automation plus recurring WhatsApp reminders.',
      totalOrders: 1,
      totalSpent: 37000,
      hasAccount: false,
      createdAt: isoDaysAgo(12),
      lastActiveAt: isoDaysAgo(1),
    },
    {
      id: 'cust-105',
      name: 'Karthik Iyer',
      email: 'karthik@helvetialogistics.in',
      phone: '+91 99100 33280',
      company: 'Helvetia Logistics',
      country: 'India',
      notes: 'Owner approved custom sprint pricing — ready to pay via UPI.',
      totalOrders: 1,
      totalSpent: 0,
      hasAccount: false,
      createdAt: isoDaysAgo(4),
      lastActiveAt: isoDaysAgo(1),
    },
    {
      id: 'cust-106',
      name: 'Priya Sharma',
      email: 'priya@auroracraft.in',
      phone: '+91 98111 65432',
      company: 'Aurora Craft',
      country: 'India',
      notes: 'New custom storefront order waiting for owner approval.',
      totalOrders: 1,
      totalSpent: 0,
      hasAccount: false,
      createdAt: isoDaysAgo(1),
      lastActiveAt: isoDaysAgo(0),
    },
  ];

  const orders: OrderRecord[] = [
    {
      id: 'ord-1007',
      orderNumber: 'PS-1047',
      customerId: 'cust-106',
      customerName: 'Priya Sharma',
      customerEmail: 'priya@auroracraft.in',
      customerPhone: '+91 98111 65432',
      serviceId: 'srv-ecommerce-auto',
      serviceName: 'Commerce & Automation Suite',
      addOns: [],
      projectTitle: 'Aurora Craft D2C Store',
      projectBrief: 'Handcrafted homeware store with live order tracking and instant WhatsApp alerts.',
      subtotal: 68000,
      discount: 0,
      totalAmount: 68000,
      pricingMode: 'fixed',
      ownerApproved: false,
      status: 'awaiting_approval',
      paymentStatus: 'pending',
      paymentMethod: 'upi',
      dueDate: isoDaysAhead(16),
      deliverableUrl: '',
      whatsappOptIn: true,
      emailOptIn: true,
      progress: 12,
      timeline: [
        {
          id: 'tl-12',
          author: 'system',
          authorName: 'PRGZ SOLVEY Automation',
          message: 'Order PS-1047 received (₹68,000). Waiting for owner approval before payment unlocks.',
          createdAt: isoDaysAgo(1, 14),
        },
      ],
      createdAt: isoDaysAgo(1, 14),
      updatedAt: isoDaysAgo(1, 14),
    },
    {
      id: 'ord-1006',
      orderNumber: 'PS-1046',
      customerId: 'cust-105',
      customerName: 'Karthik Iyer',
      customerEmail: 'karthik@helvetialogistics.in',
      customerPhone: '+91 99100 33280',
      serviceId: 'srv-fullstack-platform',
      serviceName: 'Full-Stack Web Platform',
      addOns: [{ id: 'addon-automation', name: 'WhatsApp & Email Workflow Pack', price: 9500 }],
      projectTitle: 'Helvetia Dispatch Tracker',
      projectBrief: 'Customer shipment dashboard with live milestone updates and automated dispatch alerts.',
      subtotal: 104500,
      discount: 0,
      totalAmount: 104500,
      pricingMode: 'fixed',
      ownerApproved: true,
      approvedAt: isoDaysAgo(2, 11),
      status: 'approved',
      paymentStatus: 'pending',
      paymentMethod: 'upi',
      dueDate: isoDaysAhead(21),
      deliverableUrl: '',
      whatsappOptIn: true,
      emailOptIn: true,
      progress: 25,
      timeline: [
        {
          id: 'tl-11a',
          author: 'system',
          authorName: 'PRGZ SOLVEY Automation',
          message: 'Order PS-1046 received (₹1,04,500). Waiting for owner approval.',
          createdAt: isoDaysAgo(3),
        },
        {
          id: 'tl-11',
          author: 'agency',
          authorName: 'PRGZ SOLVEY Owner',
          message: 'Order PS-1046 approved by owner. Customer payment link is now unlocked.',
          createdAt: isoDaysAgo(2, 11),
        },
      ],
      createdAt: isoDaysAgo(3),
      updatedAt: isoDaysAgo(2, 11),
    },
    {
      id: 'ord-1001',
      orderNumber: 'PS-1041',
      customerId: 'cust-101',
      customerName: 'Rohan Mehta',
      customerEmail: 'rohan@veltraxlabs.in',
      customerPhone: '+91 98201 44510',
      serviceId: 'srv-fullstack-platform',
      serviceName: 'Full-Stack Web Platform',
      addOns: [{ id: 'addon-priority', name: 'Priority 7-Day Sprint', price: 12000 }],
      projectTitle: 'Veltrax B2B Client Portal',
      projectBrief: 'Multi-tenant onboarding portal with API usage analytics, billing receipts, and automated order status alerts.',
      subtotal: 107000,
      discount: 0,
      totalAmount: 107000,
      ownerApproved: true,
      approvedAt: isoDaysAgo(46),
      status: 'delivered',
      paymentStatus: 'succeeded',
      paymentMethod: 'upi',
      dueDate: isoDaysAgo(14),
      deliverableUrl: 'https://prgzsolvey.agency/handoff/veltrax-portal',
      whatsappOptIn: true,
      emailOptIn: true,
      progress: 100,
      timeline: [
        {
          id: 'tl-1',
          author: 'system',
          authorName: 'PRGZ SOLVEY Automation',
          message: 'Order PS-1041 approved and confirmed. Welcome WhatsApp and Email notices dispatched.',
          createdAt: isoDaysAgo(46),
        },
        {
          id: 'tl-2',
          author: 'system',
          authorName: 'PRGZ SOLVEY Billing',
          message: 'Payment of ₹1,07,000 succeeded via UPI. Receipt RCP-501 issued.',
          createdAt: isoDaysAgo(45),
        },
        {
          id: 'tl-3',
          author: 'agency',
          authorName: 'PRGZ SOLVEY Engineering',
          message: 'Final QA passed and production handoff link published. Order marked Delivered.',
          createdAt: isoDaysAgo(15),
        },
      ],
      createdAt: isoDaysAgo(46),
      updatedAt: isoDaysAgo(15),
    },
    {
      id: 'ord-1002',
      orderNumber: 'PS-1042',
      customerId: 'cust-101',
      customerName: 'Rohan Mehta',
      customerEmail: 'rohan@veltraxlabs.in',
      customerPhone: '+91 98201 44510',
      serviceId: 'srv-retainer-care',
      serviceName: 'Growth Engineering Retainer',
      addOns: [{ id: 'addon-seo', name: 'Technical SEO & Analytics Setup', price: 6500 }],
      projectTitle: 'Q4 Feature Sprint & Analytics',
      projectBrief: 'Monthly sprint covering funnel optimization, webhook monitoring, and executive export reports.',
      subtotal: 48500,
      discount: 0,
      totalAmount: 48500,
      ownerApproved: true,
      approvedAt: isoDaysAgo(18),
      status: 'in_progress',
      paymentStatus: 'succeeded',
      paymentMethod: 'bank_transfer',
      dueDate: isoDaysAhead(11),
      deliverableUrl: '',
      whatsappOptIn: true,
      emailOptIn: true,
      progress: 58,
      timeline: [
        {
          id: 'tl-4',
          author: 'system',
          authorName: 'PRGZ SOLVEY Automation',
          message: 'Order PS-1042 approved and payment verified (₹48,500).',
          createdAt: isoDaysAgo(18),
        },
        {
          id: 'tl-5',
          author: 'agency',
          authorName: 'PRGZ SOLVEY Engineering',
          message: 'Completed webhook retry logic; moving to dashboard chart polish.',
          createdAt: isoDaysAgo(2),
        },
      ],
      createdAt: isoDaysAgo(18),
      updatedAt: isoDaysAgo(2),
    },
    {
      id: 'ord-1003',
      orderNumber: 'PS-1043',
      customerId: 'cust-102',
      customerName: 'Maya Krishnan',
      customerEmail: 'maya@nordicatelier.in',
      customerPhone: '+91 98400 77812',
      serviceId: 'srv-ecommerce-auto',
      serviceName: 'Commerce & Automation Suite',
      addOns: [{ id: 'addon-automation', name: 'WhatsApp & Email Workflow Pack', price: 9500 }],
      projectTitle: 'Nordic Atelier Flagship Store',
      projectBrief: 'Minimalist online storefront with instant WhatsApp order confirmations and invoice email templates.',
      subtotal: 77500,
      discount: 0,
      totalAmount: 77500,
      ownerApproved: true,
      approvedAt: isoDaysAgo(23),
      status: 'ready',
      paymentStatus: 'succeeded',
      paymentMethod: 'card',
      dueDate: isoDaysAhead(2),
      deliverableUrl: 'https://prgzsolvey.agency/handoff/nordic-atelier',
      whatsappOptIn: true,
      emailOptIn: true,
      progress: 92,
      timeline: [
        {
          id: 'tl-6',
          author: 'system',
          authorName: 'PRGZ SOLVEY Automation',
          message: 'Payment of ₹77,500 received. Production initiated.',
          createdAt: isoDaysAgo(22),
        },
        {
          id: 'tl-7',
          author: 'agency',
          authorName: 'PRGZ SOLVEY Engineering',
          message: 'Order is ready for final client handoff. Automated WhatsApp & Email notices sent.',
          createdAt: isoDaysAgo(2),
        },
      ],
      createdAt: isoDaysAgo(23),
      updatedAt: isoDaysAgo(2),
    },
    {
      id: 'ord-1004',
      orderNumber: 'PS-1044',
      customerId: 'cust-103',
      customerName: 'Vikram Deshmukh',
      customerEmail: 'vikram@kestrelpay.in',
      customerPhone: '+91 97650 11890',
      serviceId: 'srv-admin-dashboard',
      serviceName: 'Custom SaaS & Owner Console',
      addOns: [{ id: 'addon-care', name: '60-Day Post-Launch Care', price: 8000 }],
      projectTitle: 'Kestrel Operations Command Center',
      projectBrief: 'Real-time transaction table, merchant onboarding status, and CSV compliance exports.',
      subtotal: 62000,
      discount: 0,
      totalAmount: 62000,
      ownerApproved: true,
      approvedAt: isoDaysAgo(16),
      status: 'review',
      paymentStatus: 'succeeded',
      paymentMethod: 'upi',
      dueDate: isoDaysAhead(4),
      deliverableUrl: 'https://prgzsolvey.agency/preview/kestrel-ops',
      whatsappOptIn: true,
      emailOptIn: true,
      progress: 78,
      timeline: [
        {
          id: 'tl-8',
          author: 'system',
          authorName: 'PRGZ SOLVEY Automation',
          message: 'Order PS-1044 approved and paid (₹62,000).',
          createdAt: isoDaysAgo(16),
        },
        {
          id: 'tl-9',
          author: 'client',
          authorName: 'Vikram Deshmukh',
          message: 'Layout looks crisp. Please add a date range selector on the payout ledger.',
          createdAt: isoDaysAgo(3),
        },
      ],
      createdAt: isoDaysAgo(16),
      updatedAt: isoDaysAgo(3),
    },
    {
      id: 'ord-1005',
      orderNumber: 'PS-1045',
      customerId: 'cust-104',
      customerName: 'Ananya Nair',
      customerEmail: 'ananya@soliswellness.in',
      customerPhone: '+91 98450 22190',
      serviceId: 'srv-brand-web',
      serviceName: 'Brand Flagship Website',
      addOns: [{ id: 'addon-priority', name: 'Priority 7-Day Sprint', price: 12000 }],
      projectTitle: 'Solis Booking & Studio Site',
      projectBrief: 'Modern studio showcase with direct package booking and WhatsApp appointment notifications.',
      subtotal: 37000,
      discount: 0,
      totalAmount: 37000,
      ownerApproved: true,
      approvedAt: isoDaysAgo(7),
      status: 'paid',
      paymentStatus: 'succeeded',
      paymentMethod: 'upi',
      dueDate: isoDaysAhead(8),
      deliverableUrl: '',
      whatsappOptIn: true,
      emailOptIn: true,
      progress: 35,
      timeline: [
        {
          id: 'tl-10',
          author: 'system',
          authorName: 'PRGZ SOLVEY Automation',
          message: 'Payment of ₹37,000 confirmed via UPI. Kickoff scheduled.',
          createdAt: isoDaysAgo(6),
        },
      ],
      createdAt: isoDaysAgo(7),
      updatedAt: isoDaysAgo(6),
    },
  ];

  const payments: PaymentRecord[] = [
    {
      id: 'pay-501',
      receiptNumber: 'RCP-501',
      orderId: 'ord-1001',
      orderNumber: 'PS-1041',
      customerId: 'cust-101',
      customerName: 'Rohan Mehta',
      customerEmail: 'rohan@veltraxlabs.in',
      amount: 107000,
      currency: 'INR',
      method: 'upi',
      status: 'succeeded',
      referenceCode: 'UPI-9F42K811',
      notes: 'Full project payment received.',
      createdAt: isoDaysAgo(135),
    },
    {
      id: 'pay-502',
      receiptNumber: 'RCP-502',
      orderId: 'ord-1002',
      orderNumber: 'PS-1042',
      customerId: 'cust-101',
      customerName: 'Rohan Mehta',
      customerEmail: 'rohan@veltraxlabs.in',
      amount: 48500,
      currency: 'INR',
      method: 'bank_transfer',
      status: 'succeeded',
      referenceCode: 'NEFT-729140',
      notes: 'Retainer invoice settled.',
      createdAt: isoDaysAgo(98),
    },
    {
      id: 'pay-503',
      receiptNumber: 'RCP-503',
      orderId: 'ord-1003',
      orderNumber: 'PS-1043',
      customerId: 'cust-102',
      customerName: 'Maya Krishnan',
      customerEmail: 'maya@nordicatelier.in',
      amount: 77500,
      currency: 'INR',
      method: 'card',
      status: 'succeeded',
      referenceCode: 'TXN-3C88M1',
      notes: 'Checkout completed via client portal.',
      createdAt: isoDaysAgo(66),
    },
    {
      id: 'pay-504',
      receiptNumber: 'RCP-504',
      orderId: 'ord-1004',
      orderNumber: 'PS-1044',
      customerId: 'cust-103',
      customerName: 'Vikram Deshmukh',
      customerEmail: 'vikram@kestrelpay.in',
      amount: 62000,
      currency: 'INR',
      method: 'upi',
      status: 'succeeded',
      referenceCode: 'UPI-5H19Q409',
      notes: 'UPI transfer cleared immediately.',
      createdAt: isoDaysAgo(34),
    },
    {
      id: 'pay-505',
      receiptNumber: 'RCP-505',
      orderId: 'ord-1005',
      orderNumber: 'PS-1045',
      customerId: 'cust-104',
      customerName: 'Ananya Nair',
      customerEmail: 'ananya@soliswellness.in',
      amount: 37000,
      currency: 'INR',
      method: 'upi',
      status: 'succeeded',
      referenceCode: 'UPI-64120988',
      notes: 'Instant UPI transfer verified.',
      createdAt: isoDaysAgo(6),
    },
    {
      id: 'pay-506',
      receiptNumber: 'RCP-506',
      orderId: 'ord-1006',
      orderNumber: 'PS-1046',
      customerId: 'cust-105',
      customerName: 'Karthik Iyer',
      customerEmail: 'karthik@helvetialogistics.in',
      amount: 104500,
      currency: 'INR',
      method: 'upi',
      status: 'pending',
      referenceCode: 'INV-PS-1046',
      notes: 'Owner approved — awaiting customer payment.',
      createdAt: isoDaysAgo(3),
    },
    {
      id: 'pay-507',
      receiptNumber: 'RCP-507',
      orderId: 'ord-1007',
      orderNumber: 'PS-1047',
      customerId: 'cust-106',
      customerName: 'Priya Sharma',
      customerEmail: 'priya@auroracraft.in',
      amount: 68000,
      currency: 'INR',
      method: 'upi',
      status: 'pending',
      referenceCode: 'HOLD-PS-1047',
      notes: 'Locked until owner approves order.',
      createdAt: isoDaysAgo(1, 14),
    },
  ];

  const now = new Date().toISOString();
  const templates: AutomationTemplate[] = [
    {
      id: 'tpl-wa-confirmed',
      event: 'order_confirmed',
      channel: 'whatsapp',
      name: 'WhatsApp — Order Received',
      subject: 'Order Received',
      body: 'Hi {{customerName}}, thank you for choosing PRGZ SOLVEY. Your order {{orderNumber}} ({{serviceName}}) for {{amount}} has been received and sent to our owner for approval. You will receive an instant alert as soon as payment is unlocked.',
      enabled: true,
      updatedAt: now,
    },
    {
      id: 'tpl-email-confirmed',
      event: 'order_confirmed',
      channel: 'email',
      name: 'Email — Order Received',
      subject: 'PRGZ SOLVEY · Order {{orderNumber}} Received',
      body: 'Hello {{customerName}},\n\nWe have received your project order {{orderNumber}} — {{projectTitle}} ({{serviceName}}).\n\nTotal Amount: {{amount}}\nTarget Delivery: {{dueDate}}\n\nOur owner is reviewing your brief now. As soon as your order is approved, payment will unlock automatically inside your Client Portal.\n\nWarm regards,\nPRGZ SOLVEY Team',
      enabled: true,
      updatedAt: now,
    },
    {
      id: 'tpl-wa-approved',
      event: 'order_approved',
      channel: 'whatsapp',
      name: 'WhatsApp — Owner Approved (Pay Unlocked)',
      subject: 'Order Approved',
      body: 'Great news, {{customerName}}! Your PRGZ SOLVEY order {{orderNumber}} ({{amount}}) has been approved by our owner. Payment is now unlocked — open your Client Portal to complete payment and kick off production.',
      enabled: true,
      updatedAt: now,
    },
    {
      id: 'tpl-email-approved',
      event: 'order_approved',
      channel: 'email',
      name: 'Email — Owner Approved (Pay Unlocked)',
      subject: 'PRGZ SOLVEY · Order {{orderNumber}} Approved — Payment Unlocked',
      body: 'Hello {{customerName}},\n\nGood news — our owner has approved your order {{orderNumber}} ({{projectTitle}}).\n\nApproved Amount: {{amount}}\nStatus: Approved · Ready for Payment\n\nPlease visit your Client Portal with order number {{orderNumber}} to complete payment via UPI, Card, or Bank Transfer and start production.\n\nPRGZ SOLVEY Team',
      enabled: true,
      updatedAt: now,
    },
    {
      id: 'tpl-wa-paid',
      event: 'payment_successful',
      channel: 'whatsapp',
      name: 'WhatsApp — Payment Successful',
      subject: 'Payment Successful',
      body: 'Payment confirmed! Hi {{customerName}}, we received {{amount}} for order {{orderNumber}} ({{serviceName}}). Our engineering team has unlocked your production sprint and will keep you updated at every milestone.',
      enabled: true,
      updatedAt: now,
    },
    {
      id: 'tpl-email-paid',
      event: 'payment_successful',
      channel: 'email',
      name: 'Email — Payment Successful',
      subject: 'PRGZ SOLVEY · Payment Receipt for {{orderNumber}}',
      body: 'Hello {{customerName}},\n\nYour payment of {{amount}} for order {{orderNumber}} ({{projectTitle}}) has succeeded.\n\nService: {{serviceName}}\nPayment Status: Succeeded\nTarget Completion: {{dueDate}}\n\nYour project is now queued in active production. You will automatically receive your next alert as soon as your deliverables are ready for handoff.\n\nPRGZ SOLVEY Billing Desk',
      enabled: true,
      updatedAt: now,
    },
    {
      id: 'tpl-wa-ready',
      event: 'order_ready',
      channel: 'whatsapp',
      name: 'WhatsApp — Order Is Ready',
      subject: 'Order Ready',
      body: 'Great news, {{customerName}}! Your PRGZ SOLVEY order {{orderNumber}} ({{projectTitle}}) is ready for final review and launch. Deliverable link: {{deliverableUrl}} — Reply here if you would like any final tweaks!',
      enabled: true,
      updatedAt: now,
    },
    {
      id: 'tpl-email-ready',
      event: 'order_ready',
      channel: 'email',
      name: 'Email — Order Is Ready',
      subject: 'PRGZ SOLVEY · Order {{orderNumber}} Is Ready for Delivery',
      body: 'Hello {{customerName}},\n\nYour project {{projectTitle}} ({{orderNumber}}) has passed QA and is now ready for review and handoff.\n\nDeliverable Link: {{deliverableUrl}}\n\nSign in to your Client Portal to approve final delivery, download your receipt, or send a revision note directly to our engineers.\n\nThank you for building with PRGZ SOLVEY!',
      enabled: true,
      updatedAt: now,
    },
  ];

  const readyMsg =
    'Great news, Maya Krishnan! Your PRGZ SOLVEY order PS-1043 (Nordic Atelier Flagship Store) is ready for final review and launch. Deliverable link: https://prgzsolvey.agency/handoff/nordic-atelier';
  const approvedMsg =
    'Great news, Karthik Iyer! Your PRGZ SOLVEY order PS-1046 (₹1,04,500) has been approved by our owner. Payment is now unlocked inside your Client Portal.';

  const automationLogs: AutomationLog[] = [
    {
      id: 'log-1',
      orderId: 'ord-1003',
      orderNumber: 'PS-1043',
      customerId: 'cust-102',
      customerName: 'Maya Krishnan',
      event: 'order_ready',
      channel: 'whatsapp',
      recipient: '+91 98400 77812',
      subject: 'Order Ready',
      messagePreview: readyMsg,
      deliveryMode: 'sandbox_ready',
      status: 'sent',
      whatsappLaunchUrl: buildWhatsAppLink('+91 98400 77812', readyMsg),
      createdAt: isoDaysAgo(2),
    },
    {
      id: 'log-2',
      orderId: 'ord-1003',
      orderNumber: 'PS-1043',
      customerId: 'cust-102',
      customerName: 'Maya Krishnan',
      event: 'order_ready',
      channel: 'email',
      recipient: 'maya@nordicatelier.in',
      subject: 'PRGZ SOLVEY · Order PS-1043 Is Ready for Delivery',
      messagePreview:
        'Hello Maya Krishnan, Your project Nordic Atelier Flagship Store (PS-1043) has passed QA and is now ready for review and handoff.',
      deliveryMode: 'sandbox_ready',
      status: 'sent',
      createdAt: isoDaysAgo(2),
    },
    {
      id: 'log-3',
      orderId: 'ord-1006',
      orderNumber: 'PS-1046',
      customerId: 'cust-105',
      customerName: 'Karthik Iyer',
      event: 'order_approved',
      channel: 'whatsapp',
      recipient: '+91 99100 33280',
      subject: 'Order Approved',
      messagePreview: approvedMsg,
      deliveryMode: 'sandbox_ready',
      status: 'sent',
      whatsappLaunchUrl: buildWhatsAppLink('+91 99100 33280', approvedMsg),
      createdAt: isoDaysAgo(2, 11),
    },
    {
      id: 'log-4',
      orderId: 'ord-1005',
      orderNumber: 'PS-1045',
      customerId: 'cust-104',
      customerName: 'Ananya Nair',
      event: 'payment_successful',
      channel: 'whatsapp',
      recipient: '+91 98450 22190',
      subject: 'Payment Successful',
      messagePreview:
        'Payment confirmed! Hi Ananya Nair, we received ₹37,000 for order PS-1045 (Brand Flagship Website). Our engineering team has unlocked your sprint.',
      deliveryMode: 'sandbox_ready',
      status: 'sent',
      whatsappLaunchUrl: buildWhatsAppLink(
        '+91 98450 22190',
        'Payment confirmed! Hi Ananya Nair, we received ₹37,000 for order PS-1045 (Brand Flagship Website).'
      ),
      createdAt: isoDaysAgo(6),
    },
    {
      id: 'log-5',
      orderId: 'ord-1007',
      orderNumber: 'PS-1047',
      customerId: 'cust-106',
      customerName: 'Priya Sharma',
      event: 'order_confirmed',
      channel: 'email',
      recipient: 'priya@auroracraft.in',
      subject: 'PRGZ SOLVEY · Order PS-1047 Received',
      messagePreview:
        'Hello Priya Sharma, We have received your project order PS-1047 — Aurora Craft D2C Store (₹68,000). Awaiting owner approval.',
      deliveryMode: 'sandbox_ready',
      status: 'sent',
      createdAt: isoDaysAgo(1, 14),
    },
  ];

  const inquiries: InquiryRecord[] = [
    {
      id: 'inq-201',
      name: 'Siddharth Rao',
      email: 'sid@aurorafit.in',
      phone: '+91 99001 44521',
      company: 'Aurora Fitness Studio',
      serviceInterest: 'Commerce & Automation Suite',
      budgetRange: '₹50,000 – ₹1,00,000',
      message: 'We need a membership booking site that sends automatic WhatsApp confirmations and monthly payment reminders.',
      status: 'new',
      createdAt: isoDaysAgo(1),
    },
    {
      id: 'inq-202',
      name: 'Meera Nair',
      email: 'meera@meridianlegal.in',
      phone: '+91 98220 11750',
      company: 'Meridian Legal Group',
      serviceInterest: 'Full-Stack Web Platform',
      budgetRange: '₹1,00,000 – ₹2,50,000',
      message: 'Looking for a dark, executive client portal where our clients can upload briefs and check case progress.',
      status: 'contacted',
      createdAt: isoDaysAgo(4),
    },
  ];

  return {
    adminCredentialHash: null,
    adminEmail: 'owner@prgzsolvey.agency',
    adminName: 'PRGZ SOLVEY Owner',
    services,
    customers,
    orders,
    payments,
    templates,
    automationLogs,
    inquiries,
    orderSeq: 1048,
    receiptSeq: 508,
  };
}

let cachedDb: DatabaseSchema | null = null;

function ensureDir(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

export function loadDb(): DatabaseSchema {
  if (cachedDb) return cachedDb;
  ensureDir();
  if (fs.existsSync(DB_FILE)) {
    try {
      const raw = fs.readFileSync(DB_FILE, 'utf8');
      const parsed = JSON.parse(raw) as DatabaseSchema;
      if (parsed && Array.isArray(parsed.services) && Array.isArray(parsed.orders)) {
        cachedDb = parsed;
        return cachedDb;
      }
    } catch {
      // Fallback to fresh seed if file corrupted
    }
  }
  const seeded = createSeedDatabase();
  saveDb(seeded);
  return seeded;
}

export function saveDb(db: DatabaseSchema): void {
  ensureDir();
  cachedDb = db;
  const tmpFile = `${DB_FILE}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(db, null, 2), 'utf8');
  fs.renameSync(tmpFile, DB_FILE);
}

export function toPublicCustomer(c: StoredCustomer): CustomerRecord {
  const { passwordHash, tokenVersion: _tv, ...rest } = c;
  const hasAccount = Boolean(passwordHash);
  return {
    ...rest,
    hasAccount,
    mustChangePassword: Boolean(hasAccount && c.mustChangePassword),
    emailVerified: Boolean(c.emailVerified),
    emailVerifiedAt: c.emailVerified ? c.emailVerifiedAt : undefined,
  };
}

export function recalculateCustomerStats(db: DatabaseSchema, customerId: string): void {
  const customer = db.customers.find((c) => c.id === customerId);
  if (!customer) return;
  const customerOrders = db.orders.filter(
    (o) => o.customerId === customerId && o.status !== 'cancelled'
  );
  const customerPayments = db.payments.filter(
    (p) => p.customerId === customerId && p.status === 'succeeded'
  );
  customer.totalOrders = customerOrders.length;
  customer.totalSpent =
    Math.round(customerPayments.reduce((sum, p) => sum + p.amount, 0) * 100) / 100;
}

export function makeId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${crypto.randomBytes(3).toString('hex')}`;
}

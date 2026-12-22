import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { createServer as createViteServer } from 'vite';
import type {
  AdminOverviewStats,
  AutomationChannel,
  AutomationEvent,
  OrderRecord,
  OrderStatus,
  PaymentMethod,
  PaymentStatus,
  RealtimeEventPayload,
} from './src/shared/types';
import {
  AGENCY_ADD_ONS,
  canCustomerPayOrder,
  evaluateGuestOrderClaim,
  formatCurrency,
  getAutomationEventsForStatusChange,
  isValidActionTokenFormat,
  isValidHttpUrl,
  ORDER_STATUS_LABELS,
  resolveOrderPrice,
  STATUS_PROGRESS_MAP,
  validateUsername,
} from './src/utils/agencyLogic';
import {
  ActionRateLimiter,
  extractBearerToken,
  generateActionToken,
  generateStrongTemporaryPassword,
  hashActionToken,
  hashPassword,
  optionalAuth,
  requireAdmin,
  requireAuth,
  revokeToken,
  safeCompareStrings,
  signToken,
  verifyPassword,
  type AuthenticatedRequest,
  type TokenPayload,
} from './server/auth';
import {
  loadDb,
  makeId,
  recalculateCustomerStats,
  saveDb,
  toPublicCustomer,
  type EmailTokenPurpose,
  type StoredCustomer,
} from './server/db';
import {
  dispatchAutomationsForEvent,
  getAutomationConfigStatus,
  getEmailProviderStatus,
  sendPasswordResetEmail,
  sendResendEmail,
  sendVerificationEmail,
} from './server/automation';

const PORT = Number(process.env.PORT) || 3000;

const registerSchema = z.object({
  name: z.string().trim().min(2).max(100),
  username: z.string().trim().min(3).max(30),
  email: z.string().trim().email().max(150),
  phone: z.string().trim().min(7).max(30),
  company: z.string().trim().max(100).optional().default(''),
  country: z.string().trim().max(80).optional().default(''),
  password: z.string().min(6, 'Password must be at least 6 characters.').max(120),
  existingOrderNumber: z.string().trim().max(40).optional().or(z.literal('')),
});

const loginSchema = z
  .object({
    identifier: z.string().trim().min(1).max(150).optional(),
    email: z.string().trim().min(1).max(150).optional(),
    username: z.string().trim().min(1).max(60).optional(),
    password: z.string().min(1).max(120),
  })
  .refine((d) => Boolean(d.identifier || d.email || d.username), {
    message: 'Enter your username or email address.',
  });

const adminPasswordSchema = z.object({
  password: z.string().min(6, 'Password must be at least 6 characters.').max(120),
});

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Enter your current or temporary password.').max(120),
  newPassword: z.string().min(6, 'New password must be at least 6 characters.').max(120),
});

const emailOnlySchema = z.object({
  email: z.string().trim().email('Enter a valid email address.').max(150),
});

const tokenOnlySchema = z.object({
  token: z.string().trim().min(16, 'Invalid verification token.').max(200),
});

const resetPasswordByTokenSchema = z.object({
  token: z.string().trim().min(16, 'Invalid reset token.').max(200),
  newPassword: z.string().min(6, 'New password must be at least 6 characters.').max(120),
});

const testEmailSchema = z.object({
  to: z.string().trim().email('Enter a valid recipient email address.').max(150),
});

const VERIFY_TOKEN_TTL_HOURS = 24;
const RESET_TOKEN_TTL_MINUTES = 30;

const verifyEmailLimiter = new ActionRateLimiter({
  cooldownMs: 60 * 1000,
  maxPerWindow: 5,
  windowMs: 15 * 60 * 1000,
});
const verifyIpLimiter = new ActionRateLimiter({
  cooldownMs: 0,
  maxPerWindow: 15,
  windowMs: 15 * 60 * 1000,
});
const resetEmailLimiter = new ActionRateLimiter({
  cooldownMs: 60 * 1000,
  maxPerWindow: 5,
  windowMs: 15 * 60 * 1000,
});
const resetIpLimiter = new ActionRateLimiter({
  cooldownMs: 0,
  maxPerWindow: 15,
  windowMs: 15 * 60 * 1000,
});

const createOrderSchema = z.object({
  serviceId: z.string().trim().min(1).max(80),
  addOnIds: z.array(z.string().trim().max(80)).max(10).optional().default([]),
  customerName: z.string().trim().min(2).max(100),
  customerEmail: z.string().trim().email().max(150),
  customerPhone: z.string().trim().min(7).max(30),
  company: z.string().trim().max(100).optional().default(''),
  country: z.string().trim().max(80).optional().default(''),
  projectTitle: z.string().trim().min(3).max(120),
  projectBrief: z.string().trim().min(10).max(2000),
  paymentMethod: z.enum(['card', 'upi', 'bank_transfer', 'stripe_link']).default('card'),
  payNow: z.boolean().optional().default(false),
  whatsappOptIn: z.boolean().optional().default(true),
  emailOptIn: z.boolean().optional().default(true),
  accountUsername: z.string().trim().max(30).optional().or(z.literal('')),
  accountPassword: z.string().min(6).max(120).optional().or(z.literal('')),
  customAmount: z.number().finite().min(1).max(1000000).optional(),
});

const payOrderSchema = z.object({
  method: z.enum(['card', 'upi', 'bank_transfer', 'stripe_link']).optional(),
  referenceCode: z.string().trim().max(80).optional(),
  email: z.string().trim().email().optional(),
});

const orderLookupSchema = z.object({
  orderNumber: z.string().trim().min(3).max(40),
  email: z.string().trim().email().max(150),
});

const inquirySchema = z.object({
  name: z.string().trim().min(2).max(100),
  email: z.string().trim().email().max(150),
  phone: z.string().trim().min(7).max(30),
  company: z.string().trim().max(100).optional().default(''),
  serviceInterest: z.string().trim().min(2).max(120),
  budgetRange: z.string().trim().min(2).max(80),
  message: z.string().trim().min(10).max(2000),
});

const updateOrderSchema = z.object({
  status: z
    .enum([
      'awaiting_approval',
      'approved',
      'confirmed',
      'paid',
      'in_progress',
      'review',
      'ready',
      'delivered',
      'cancelled',
    ])
    .optional(),
  ownerApproved: z.boolean().optional(),
  approveOrder: z.boolean().optional(),
  rejectionReason: z.string().trim().max(400).optional(),
  paymentStatus: z.enum(['pending', 'succeeded', 'refunded', 'failed']).optional(),
  deliverableUrl: z.string().trim().max(300).optional(),
  totalAmount: z.number().finite().min(0).max(10000000).optional(),
  note: z.string().trim().max(800).optional(),
  notifyCustomer: z.boolean().optional().default(true),
});

const servicePayloadSchema = z.object({
  name: z.string().trim().min(3).max(100),
  category: z.string().trim().min(2).max(60),
  tagline: z.string().trim().min(5).max(160),
  description: z.string().trim().min(10).max(800),
  price: z.number().finite().min(0).max(10000000),
  deliveryDays: z.number().int().min(1).max(365),
  revisions: z.number().int().min(0).max(50),
  features: z.array(z.string().trim().min(2).max(140)).min(1).max(10),
  featured: z.boolean().optional().default(false),
  active: z.boolean().optional().default(true),
});

const updateCustomerSchema = z.object({
  name: z.string().trim().min(2).max(100).optional(),
  phone: z.string().trim().min(7).max(30).optional(),
  company: z.string().trim().max(100).optional(),
  country: z.string().trim().max(80).optional(),
  notes: z.string().trim().max(1000).optional(),
});

const updateTemplateSchema = z.object({
  subject: z.string().trim().min(2).max(180),
  body: z.string().trim().min(10).max(2000),
  enabled: z.boolean(),
});

function buildAdminOverview(db: ReturnType<typeof loadDb>): AdminOverviewStats {
  const succeededPayments = db.payments.filter((p) => p.status === 'succeeded');
  const totalRevenue =
    Math.round(succeededPayments.reduce((sum, p) => sum + p.amount, 0) * 100) / 100;
  const pendingRevenue =
    Math.round(
      db.orders
        .filter((o) => o.paymentStatus === 'pending' && o.status !== 'cancelled')
        .reduce((sum, o) => sum + o.totalAmount, 0) * 100
    ) / 100;

  const activeOrders = db.orders.filter(
    (o) =>
      o.status === 'awaiting_approval' ||
      o.status === 'approved' ||
      o.status === 'confirmed' ||
      o.status === 'paid' ||
      o.status === 'in_progress' ||
      o.status === 'review'
  ).length;
  const readyOrders = db.orders.filter((o) => o.status === 'ready').length;
  const paidOrdersCount = db.orders.filter((o) => o.paymentStatus === 'succeeded').length;
  const conversionRate =
    db.orders.length > 0 ? Math.round((paidOrdersCount / db.orders.length) * 100) : 0;

  // Build 6-month revenue timeline anchored to actual payments
  const months: { month: string; key: string; revenue: number; orders: number }[] = [];
  const now = new Date();
  for (let i = 5; i >= 0; i -= 1) {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1));
    const key = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
    const label = d.toLocaleDateString('en-IN', { month: 'short' });
    months.push({ month: label, key, revenue: 0, orders: 0 });
  }
  for (const p of succeededPayments) {
    const d = new Date(p.createdAt);
    const key = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
    const bucket = months.find((m) => m.key === key);
    if (bucket) bucket.revenue = Math.round((bucket.revenue + p.amount) * 100) / 100;
  }
  for (const o of db.orders) {
    const d = new Date(o.createdAt);
    const key = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
    const bucket = months.find((m) => m.key === key);
    if (bucket) bucket.orders += 1;
  }

  const statuses: OrderStatus[] = [
    'awaiting_approval',
    'approved',
    'paid',
    'in_progress',
    'review',
    'ready',
    'delivered',
  ];
  const ordersByStatus = statuses.map((status) => ({
    status,
    label: ORDER_STATUS_LABELS[status],
    count: db.orders.filter((o) => o.status === status).length,
  }));

  const serviceAgg = new Map<string, { serviceName: string; revenue: number; count: number }>();
  for (const o of db.orders) {
    if (o.status === 'cancelled') continue;
    const prev = serviceAgg.get(o.serviceName) || {
      serviceName: o.serviceName,
      revenue: 0,
      count: 0,
    };
    prev.count += 1;
    if (o.paymentStatus === 'succeeded') prev.revenue += o.totalAmount;
    serviceAgg.set(o.serviceName, prev);
  }
  const topServices = Array.from(serviceAgg.values())
    .sort((a, b) => b.revenue - a.revenue)
    .slice(0, 5);

  return {
    totalRevenue,
    pendingRevenue,
    totalOrders: db.orders.length,
    activeOrders,
    readyOrders,
    totalCustomers: db.customers.length,
    conversionRate,
    automationSentCount: db.automationLogs.filter((l) => l.status === 'sent').length,
    openInquiries: db.inquiries.filter((i) => i.status === 'new').length,
    monthlyRevenue: months.map(({ month, revenue, orders }) => ({ month, revenue, orders })),
    ordersByStatus,
    topServices,
  };
}

function getEnvAdminPasscode(): string {
  return process.env.ADMIN_PASSCODE?.trim() || '';
}

function appendTimeline(
  order: OrderRecord,
  author: 'client' | 'agency' | 'system',
  authorName: string,
  message: string
): void {
  order.timeline.push({
    id: makeId('tl'),
    author,
    authorName,
    message,
    createdAt: new Date().toISOString(),
  });
  order.updatedAt = new Date().toISOString();
}

function setNoStoreHeaders(res: Response): void {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  res.setHeader('Pragma', 'no-cache');
}

function assertValidCustomerSession(
  db: ReturnType<typeof loadDb>,
  user: TokenPayload
): StoredCustomer | null {
  if (user.role !== 'customer') return null;
  const customer = db.customers.find((c) => c.id === user.sub);
  if (!customer || !customer.passwordHash) return null;
  if ((user.tv ?? 0) !== (customer.tokenVersion ?? 0)) return null;
  return customer;
}

function toAuthCustomerUser(customer: StoredCustomer) {
  return {
    role: 'customer' as const,
    id: customer.id,
    name: customer.name,
    email: customer.email,
    username: customer.username,
    phone: customer.phone,
    company: customer.company,
    mustChangePassword: Boolean(customer.passwordHash && customer.mustChangePassword),
    emailVerified: Boolean(customer.emailVerified),
  };
}

function getClientIpKey(req: Request): string {
  const fwd = (req.headers['x-forwarded-for'] as string | undefined)?.split(',')[0]?.trim();
  return fwd || req.ip || req.socket.remoteAddress || 'unknown';
}

function getAppBaseUrl(req: Request): string {
  const configured = process.env.APP_URL?.trim();
  if (configured && isValidHttpUrl(configured) && !configured.includes('MY_APP_URL')) {
    return configured.replace(/\/+$/, '');
  }
  const rawProto =
    (req.headers['x-forwarded-proto'] as string | undefined)?.split(',')[0]?.trim() ||
    req.protocol ||
    'http';
  const proto = rawProto === 'https' ? 'https' : 'http';
  const rawHost =
    (req.headers['x-forwarded-host'] as string | undefined)?.split(',')[0]?.trim() ||
    req.get('host') ||
    `localhost:${PORT}`;
  const safeHost = rawHost.replace(/[^a-zA-Z0-9.:[\]-]/g, '');
  return `${proto}://${safeHost || `localhost:${PORT}`}`;
}

function issueEmailActionToken(
  db: ReturnType<typeof loadDb>,
  params: {
    purpose: EmailTokenPurpose;
    customer: StoredCustomer;
    ttlMs: number;
  }
): string {
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  if (!Array.isArray(db.emailTokens)) db.emailTokens = [];

  // Prune expired tokens older than 48h and invalidate prior unused tokens for same customer+purpose
  const pruneCutoff = nowMs - 48 * 60 * 60 * 1000;
  db.emailTokens = db.emailTokens.filter((t) => Date.parse(t.expiresAt) > pruneCutoff);
  for (const existing of db.emailTokens) {
    if (
      existing.customerId === params.customer.id &&
      existing.purpose === params.purpose &&
      !existing.usedAt
    ) {
      existing.usedAt = nowIso;
    }
  }

  const { rawToken, tokenHash } = generateActionToken();
  db.emailTokens.push({
    id: makeId('etok'),
    purpose: params.purpose,
    customerId: params.customer.id,
    email: params.customer.email.toLowerCase(),
    tokenHash,
    expiresAt: new Date(nowMs + params.ttlMs).toISOString(),
    createdAt: nowIso,
  });
  return rawToken;
}

function consumeEmailActionToken(
  db: ReturnType<typeof loadDb>,
  rawToken: string,
  purpose: EmailTokenPurpose
): StoredCustomer | null {
  if (!isValidActionTokenFormat(rawToken)) return null;
  if (!Array.isArray(db.emailTokens) || db.emailTokens.length === 0) return null;
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const candidateHash = hashActionToken(rawToken.trim());

  const record = db.emailTokens.find(
    (t) => t.purpose === purpose && safeCompareStrings(t.tokenHash, candidateHash)
  );
  if (!record || record.usedAt) return null;
  if (Date.parse(record.expiresAt) <= nowMs) return null;

  const customer = db.customers.find(
    (c) =>
      c.id === record.customerId &&
      Boolean(c.passwordHash) &&
      c.email.trim().toLowerCase() === record.email.toLowerCase()
  );
  if (!customer) return null;

  // Invalidate this and any other unused tokens of the same purpose for this customer (strict single-use)
  for (const t of db.emailTokens) {
    if (t.customerId === customer.id && t.purpose === purpose && !t.usedAt) {
      t.usedAt = nowIso;
    }
  }
  return customer;
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '1mb' }));

  // Ensure DB is initialized on startup
  loadDb();

  // Real-time Server-Sent Events hub (non-PII metadata only — clients refetch authorized endpoints)
  const sseClients = new Set<Response>();

  const broadcastEvent = (
    event: Omit<RealtimeEventPayload, 'id' | 'timestamp'>
  ) => {
    const payload: RealtimeEventPayload = {
      ...event,
      id: makeId('evt'),
      timestamp: new Date().toISOString(),
    };
    const serialized = `data: ${JSON.stringify(payload)}\n\n`;
    for (const client of sseClients) {
      try {
        client.write(serialized);
      } catch {
        sseClients.delete(client);
      }
    }
  };

  app.get('/api/events', (req: Request, res: Response) => {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    const hello: RealtimeEventPayload = {
      id: makeId('evt'),
      type: 'connected',
      timestamp: new Date().toISOString(),
    };
    res.write(`data: ${JSON.stringify(hello)}\n\n`);
    sseClients.add(res);

    const heartbeat = setInterval(() => {
      try {
        res.write(': ping\n\n');
      } catch {
        clearInterval(heartbeat);
        sseClients.delete(res);
      }
    }, 25000);

    req.on('close', () => {
      clearInterval(heartbeat);
      sseClients.delete(res);
    });
  });

  // --- Public API ---
  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true, service: 'PRGZ SOLVEY API' });
  });

  app.get('/api/public/catalog', (_req: Request, res: Response) => {
    const db = loadDb();
    res.json({
      services: db.services.filter((s) => s.active),
      addOns: AGENCY_ADD_ONS,
      automationMode: getAutomationConfigStatus(),
    });
  });

  app.post('/api/public/inquiries', (req: Request, res: Response) => {
    const parsed = inquirySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid inquiry data.' });
      return;
    }
    const db = loadDb();
    const record = {
      id: makeId('inq'),
      ...parsed.data,
      status: 'new' as const,
      createdAt: new Date().toISOString(),
    };
    db.inquiries.unshift(record);
    saveDb(db);
    broadcastEvent({
      type: 'inquiry:created',
      summary: 'New project inquiry received.',
    });
    res.status(201).json({ inquiry: record });
  });

  app.post('/api/public/orders', optionalAuth, async (req: AuthenticatedRequest, res: Response) => {
    const parsed = createOrderSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid order details.' });
      return;
    }
    const input = parsed.data;
    const db = loadDb();
    const service = db.services.find((s) => s.id === input.serviceId && s.active);
    if (!service) {
      res.status(404).json({ error: 'Selected service package was not found.' });
      return;
    }

    const selectedAddOns = AGENCY_ADD_ONS.filter((a) => input.addOnIds.includes(a.id)).map((a) => ({
      id: a.id,
      name: a.name,
      price: a.price,
    }));
    const hasCustomPrice = typeof input.customAmount === 'number' && input.customAmount >= 1;
    const totals = resolveOrderPrice(
      service.price,
      selectedAddOns.map((a) => a.price),
      hasCustomPrice ? input.customAmount : undefined
    );
    // Strict owner-approval gate: every new order starts awaiting owner approval before payment unlocks.
    const settleNow = false;

    const emailNormalized = input.customerEmail.toLowerCase();
    let customer: StoredCustomer | undefined;
    let issuedToken: string | undefined;

    if (req.user?.role === 'customer') {
      customer = assertValidCustomerSession(db, req.user) || undefined;
      if (!customer) {
        res.status(401).json({ error: 'Your session has expired. Please sign in again.' });
        return;
      }
      if (customer.mustChangePassword) {
        res.status(403).json({
          error: 'Please change your temporary password before placing orders.',
          mustChangePassword: true,
        });
        return;
      }
      customer.lastActiveAt = new Date().toISOString();
      if (input.customerPhone) customer.phone = input.customerPhone;
      if (input.company) customer.company = input.company;
      if (input.country) customer.country = input.country;
    } else {
      const existingByEmail = db.customers.find((c) => c.email.toLowerCase() === emailNormalized);
      if (existingByEmail && existingByEmail.passwordHash) {
        res.status(409).json({
          error: 'An account with this email already exists. Please sign in to place your order.',
        });
        return;
      }

      if (input.accountPassword) {
        if (!input.accountUsername) {
          res.status(400).json({
            error: 'Choose a unique username to create your Client Portal account.',
          });
          return;
        }
        const usernameCheck = validateUsername(input.accountUsername);
        if (!usernameCheck.ok) {
          res.status(400).json({ error: usernameCheck.error });
          return;
        }
        const usernameTaken = db.customers.some(
          (c) => c.username && c.username.toLowerCase() === usernameCheck.username
        );
        if (usernameTaken) {
          res.status(409).json({
            error: 'That username is already taken. Please choose a different username.',
          });
          return;
        }
        if (existingByEmail) {
          res.status(409).json({
            error: 'This email is already linked to a guest order. Please register with a new email or sign in.',
          });
          return;
        }
        customer = {
          id: makeId('cust'),
          username: usernameCheck.username,
          name: input.customerName,
          email: emailNormalized,
          phone: input.customerPhone,
          company: input.company || '',
          country: input.country || 'India',
          notes: '',
          totalOrders: 0,
          totalSpent: 0,
          hasAccount: true,
          mustChangePassword: false,
          emailVerified: false,
          passwordHash: hashPassword(input.accountPassword),
          tokenVersion: 0,
          createdAt: new Date().toISOString(),
          lastActiveAt: new Date().toISOString(),
        };
        db.customers.unshift(customer);
        const verifyToken = issueEmailActionToken(db, {
          purpose: 'verify_email',
          customer,
          ttlMs: VERIFY_TOKEN_TTL_HOURS * 60 * 60 * 1000,
        });
        const verifyUrl = `${getAppBaseUrl(req)}/verify-email?token=${encodeURIComponent(verifyToken)}`;
        void sendVerificationEmail({
          to: customer.email,
          name: customer.name,
          verifyUrl,
          expiresHours: VERIFY_TOKEN_TTL_HOURS,
        }).catch(() => {});
        issuedToken = signToken({
          sub: customer.id,
          role: 'customer',
          email: customer.email,
          name: customer.name,
          username: customer.username,
          tv: 0,
        });
      } else if (existingByEmail) {
        customer = existingByEmail;
        customer.lastActiveAt = new Date().toISOString();
      } else {
        customer = {
          id: makeId('cust'),
          name: input.customerName,
          email: emailNormalized,
          phone: input.customerPhone,
          company: input.company || '',
          country: input.country || 'India',
          notes: '',
          totalOrders: 0,
          totalSpent: 0,
          hasAccount: false,
          createdAt: new Date().toISOString(),
          lastActiveAt: new Date().toISOString(),
        };
        db.customers.unshift(customer);
      }
    }

    const orderNumber = `PS-${db.orderSeq}`;
    db.orderSeq += 1;
    const dueDate = new Date(Date.now() + service.deliveryDays * 24 * 60 * 60 * 1000).toISOString();
    const now = new Date().toISOString();

    const order: OrderRecord = {
      id: makeId('ord'),
      orderNumber,
      customerId: customer.id,
      customerName: customer.name,
      customerEmail: customer.email,
      customerPhone: customer.phone,
      serviceId: service.id,
      serviceName: service.name,
      addOns: selectedAddOns,
      projectTitle: input.projectTitle,
      projectBrief: input.projectBrief,
      subtotal: totals.subtotal,
      discount: totals.discount,
      totalAmount: totals.totalAmount,
      pricingMode: totals.pricingMode,
      ownerApproved: false,
      status: 'awaiting_approval',
      paymentStatus: 'pending',
      paymentMethod: input.paymentMethod,
      dueDate,
      deliverableUrl: '',
      whatsappOptIn: input.whatsappOptIn,
      emailOptIn: input.emailOptIn,
      progress: STATUS_PROGRESS_MAP.awaiting_approval,
      timeline: [],
      createdAt: now,
      updatedAt: now,
    };

    appendTimeline(
      order,
      'system',
      'PRGZ SOLVEY Automation',
      hasCustomPrice
        ? `Custom quote order ${orderNumber} submitted for ${service.name} (proposed budget: ${formatCurrency(order.totalAmount)}). Waiting for owner approval.`
        : `Order ${orderNumber} submitted for ${service.name} (${formatCurrency(order.totalAmount)}). Waiting for owner approval before payment unlocks.`
    );

    const receiptNumber = `RCP-${db.receiptSeq}`;
    db.receiptSeq += 1;
    const payment = {
      id: makeId('pay'),
      receiptNumber,
      orderId: order.id,
      orderNumber: order.orderNumber,
      customerId: customer.id,
      customerName: customer.name,
      customerEmail: customer.email,
      amount: order.totalAmount,
      currency: 'INR',
      method: input.paymentMethod,
      status: (settleNow ? 'succeeded' : 'pending') as PaymentStatus,
      referenceCode: `HOLD-${orderNumber}`,
      notes: 'Payment locked until owner approves this order.',
      createdAt: now,
    };

    db.orders.unshift(order);
    db.payments.unshift(payment);
    recalculateCustomerStats(db, customer.id);

    const automationLogs = await dispatchAutomationsForEvent(db, order, 'order_confirmed');

    saveDb(db);
    broadcastEvent({
      type: 'order:created',
      orderId: order.id,
      orderNumber: order.orderNumber,
      status: order.status,
      summary: `New order ${order.orderNumber} awaiting owner approval.`,
    });

    res.status(201).json({
      order,
      payment,
      automationLogs,
      token: issuedToken,
      user: issuedToken ? toAuthCustomerUser(customer) : undefined,
    });
  });

  app.post('/api/public/orders/:id/pay', optionalAuth, async (req: AuthenticatedRequest, res: Response) => {
    const parsed = payOrderSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid payment payload.' });
      return;
    }
    const db = loadDb();
    const order = db.orders.find((o) => o.id === req.params.id);
    if (!order) {
      res.status(404).json({ error: 'Order not found.' });
      return;
    }

    const isAdminUser = req.user?.role === 'admin';
    const orderOwner = db.customers.find((c) => c.id === order.customerId);
    const isAccountOrder = Boolean(orderOwner?.passwordHash);

    if (req.user?.role === 'customer') {
      const sessionCustomer = assertValidCustomerSession(db, req.user);
      if (!sessionCustomer) {
        res.status(401).json({ error: 'Your session has expired. Please sign in again.' });
        return;
      }
      if (sessionCustomer.mustChangePassword) {
        res.status(403).json({
          error: 'Please change your temporary password before making a payment.',
          mustChangePassword: true,
        });
        return;
      }
      if (sessionCustomer.id !== order.customerId) {
        res.status(403).json({ error: 'You can only pay for your own orders.' });
        return;
      }
    } else if (!isAdminUser) {
      if (isAccountOrder) {
        res.status(401).json({ error: 'Sign in to your client account to complete payment for this order.' });
        return;
      }
      const emailMatches =
        parsed.data.email &&
        parsed.data.email.toLowerCase() === order.customerEmail.toLowerCase();
      if (!emailMatches) {
        res.status(403).json({ error: 'Verify your order email or sign in to complete payment.' });
        return;
      }
    }

    if (order.paymentStatus === 'succeeded') {
      const existingPayment = db.payments.find((p) => p.orderId === order.id && p.status === 'succeeded');
      res.json({ order, payment: existingPayment, automationLogs: [] });
      return;
    }

    // Strict owner approval enforcement: payment is blocked until owner approves the order
    if (!canCustomerPayOrder(order)) {
      res.status(403).json({
        error:
          order.status === 'cancelled'
            ? 'This order has been cancelled and cannot be paid.'
            : 'Payment is locked until the PRGZ SOLVEY owner approves this order.',
      });
      return;
    }

    const method: PaymentMethod = parsed.data.method ?? order.paymentMethod;
    order.paymentMethod = method;
    order.paymentStatus = 'succeeded';
    if (order.status === 'approved' || order.status === 'confirmed') {
      order.status = 'paid';
      order.progress = STATUS_PROGRESS_MAP.paid;
    }

    let payment = db.payments.find((p) => p.orderId === order.id && p.status === 'pending');
    const refCode =
      parsed.data.referenceCode || `TXN-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;

    if (payment) {
      payment.status = 'succeeded';
      payment.currency = 'INR';
      payment.method = method;
      payment.referenceCode = refCode;
      payment.notes = 'Payment confirmed and verified.';
      payment.createdAt = new Date().toISOString();
    } else {
      const receiptNumber = `RCP-${db.receiptSeq}`;
      db.receiptSeq += 1;
      payment = {
        id: makeId('pay'),
        receiptNumber,
        orderId: order.id,
        orderNumber: order.orderNumber,
        customerId: order.customerId,
        customerName: order.customerName,
        customerEmail: order.customerEmail,
        amount: order.totalAmount,
        currency: 'INR',
        method,
        status: 'succeeded',
        referenceCode: refCode,
        notes: 'Payment confirmed and verified.',
        createdAt: new Date().toISOString(),
      };
      db.payments.unshift(payment);
    }

    appendTimeline(
      order,
      'system',
      'PRGZ SOLVEY Billing',
      `Payment of ${formatCurrency(order.totalAmount)} succeeded (${refCode}). Receipt ${payment.receiptNumber} issued.`
    );

    recalculateCustomerStats(db, order.customerId);
    const automationLogs = await dispatchAutomationsForEvent(db, order, 'payment_successful');
    saveDb(db);
    broadcastEvent({
      type: 'order:paid',
      orderId: order.id,
      orderNumber: order.orderNumber,
      status: order.status,
      summary: `Payment received for order ${order.orderNumber}.`,
    });

    res.json({ order, payment, automationLogs });
  });

  app.post('/api/public/orders/lookup', (req: Request, res: Response) => {
    const parsed = orderLookupSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Enter both a valid order number and email address.' });
      return;
    }
    const db = loadDb();
    const order = db.orders.find(
      (o) =>
        o.orderNumber.toLowerCase() === parsed.data.orderNumber.toLowerCase() &&
        o.customerEmail.toLowerCase() === parsed.data.email.toLowerCase()
    );
    if (!order) {
      res.status(404).json({ error: 'No matching order found for that order number and email.' });
      return;
    }
    const orderOwner = db.customers.find((c) => c.id === order.customerId);
    if (orderOwner?.passwordHash) {
      res.status(403).json({
        error: 'This order belongs to a registered client account. Please sign in to view it.',
      });
      return;
    }
    const payments = db.payments.filter(
      (p) => p.orderId === order.id && p.customerId === order.customerId
    );
    const automationLogs = db.automationLogs.filter(
      (l) => l.orderId === order.id && l.customerId === order.customerId
    );
    res.json({ order, payments, automationLogs });
  });

  // --- Customer Auth ---
  app.post('/api/auth/register', async (req: Request, res: Response) => {
    const parsed = registerSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid registration data.' });
      return;
    }
    const usernameCheck = validateUsername(parsed.data.username);
    if (!usernameCheck.ok) {
      res.status(400).json({ error: usernameCheck.error });
      return;
    }
    const db = loadDb();
    const emailNorm = parsed.data.email.trim().toLowerCase();
    const existingByUsername = db.customers.find(
      (c) => c.username && c.username.toLowerCase() === usernameCheck.username
    );
    if (existingByUsername) {
      res.status(409).json({
        error: 'That username is already taken. Please choose a different username.',
      });
      return;
    }

    const claimDecision = evaluateGuestOrderClaim({
      email: emailNorm,
      existingOrderNumber: parsed.data.existingOrderNumber || '',
      customers: db.customers.map((c) => ({
        id: c.id,
        email: c.email,
        hasAccount: Boolean(c.passwordHash),
      })),
      orders: db.orders.map((o) => ({
        id: o.id,
        orderNumber: o.orderNumber,
        customerId: o.customerId,
        customerEmail: o.customerEmail,
      })),
    });

    if (claimDecision.kind === 'reject') {
      res.status(claimDecision.status).json({ error: claimDecision.error });
      return;
    }

    const passwordHash = hashPassword(parsed.data.password);
    const now = new Date().toISOString();
    let customer =
      claimDecision.kind === 'claim_guest' && claimDecision.primaryCustomerId
        ? db.customers.find((c) => c.id === claimDecision.primaryCustomerId && !c.passwordHash)
        : undefined;
    let linkedOrdersCount = 0;

    if (customer) {
      customer.username = usernameCheck.username;
      customer.name = parsed.data.name;
      customer.email = emailNorm;
      customer.phone = parsed.data.phone;
      if (parsed.data.company) customer.company = parsed.data.company;
      if (parsed.data.country) customer.country = parsed.data.country;
      customer.passwordHash = passwordHash;
      customer.hasAccount = true;
      customer.mustChangePassword = false;
      customer.emailVerified = false;
      delete customer.emailVerifiedAt;
      customer.tokenVersion = (customer.tokenVersion ?? 0) + 1;
      customer.lastActiveAt = now;
    } else {
      customer = {
        id: makeId('cust'),
        username: usernameCheck.username,
        name: parsed.data.name,
        email: emailNorm,
        phone: parsed.data.phone,
        company: parsed.data.company || '',
        country: parsed.data.country || 'India',
        notes: '',
        totalOrders: 0,
        totalSpent: 0,
        hasAccount: true,
        mustChangePassword: false,
        emailVerified: false,
        passwordHash,
        tokenVersion: 0,
        createdAt: now,
        lastActiveAt: now,
      };
      db.customers.unshift(customer);
    }

    if (claimDecision.kind === 'claim_guest' && claimDecision.orderIdsToLink.length > 0) {
      const orderIdSet = new Set(claimDecision.orderIdsToLink);
      for (const order of db.orders) {
        if (orderIdSet.has(order.id)) {
          order.customerId = customer.id;
          order.customerEmail = emailNorm;
          linkedOrdersCount += 1;
        }
      }
      for (const payment of db.payments) {
        if (orderIdSet.has(payment.orderId)) {
          payment.customerId = customer.id;
          payment.customerEmail = emailNorm;
        }
      }
      for (const log of db.automationLogs) {
        if (orderIdSet.has(log.orderId)) {
          log.customerId = customer.id;
        }
      }
      // Cleanly consolidate any extra unclaimed duplicate guest rows for this exact email
      const extraGuestRows = db.customers.filter(
        (c) =>
          c.id !== customer!.id &&
          !c.passwordHash &&
          c.email.trim().toLowerCase() === emailNorm
      );
      for (const extra of extraGuestRows) {
        const extraStillReferenced =
          db.orders.some((o) => o.customerId === extra.id) ||
          db.payments.some((p) => p.customerId === extra.id) ||
          db.automationLogs.some((l) => l.customerId === extra.id);
        if (!extraStillReferenced) {
          if (extra.notes?.trim()) {
            customer.notes = customer.notes?.trim()
              ? `${customer.notes.trim()}\n${extra.notes.trim()}`
              : extra.notes.trim();
          }
          const idx = db.customers.findIndex((c) => c.id === extra.id);
          if (idx !== -1) db.customers.splice(idx, 1);
        }
      }
      recalculateCustomerStats(db, customer.id);
    }

    const rawVerifyToken = issueEmailActionToken(db, {
      purpose: 'verify_email',
      customer,
      ttlMs: VERIFY_TOKEN_TTL_HOURS * 60 * 60 * 1000,
    });
    saveDb(db);

    const verifyUrl = `${getAppBaseUrl(req)}/verify-email?token=${encodeURIComponent(rawVerifyToken)}`;
    const mailResult = await sendVerificationEmail({
      to: customer.email,
      name: customer.name,
      verifyUrl,
      expiresHours: VERIFY_TOKEN_TTL_HOURS,
    });

    setNoStoreHeaders(res);
    const token = signToken({
      sub: customer.id,
      role: 'customer',
      email: customer.email,
      name: customer.name,
      username: customer.username,
      tv: customer.tokenVersion ?? 0,
    });
    res.status(201).json({
      token,
      linkedOrdersCount,
      verificationEmailSent: mailResult.ok,
      user: toAuthCustomerUser(customer),
    });
  });

  app.post('/api/auth/verify-email', (req: Request, res: Response) => {
    setNoStoreHeaders(res);
    const parsed = tokenOnlySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid or missing verification token.' });
      return;
    }
    const db = loadDb();
    const customer = consumeEmailActionToken(db, parsed.data.token, 'verify_email');
    if (!customer) {
      res.status(400).json({
        error: 'This verification link is invalid, expired, or has already been used.',
      });
      return;
    }
    customer.emailVerified = true;
    customer.emailVerifiedAt = new Date().toISOString();
    customer.lastActiveAt = customer.emailVerifiedAt;
    saveDb(db);
    res.json({
      verified: true,
      message: 'Your email address has been verified.',
    });
  });

  app.post(
    '/api/auth/resend-verification',
    optionalAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      setNoStoreHeaders(res);
      let rawEmail = typeof req.body?.email === 'string' ? req.body.email.trim() : '';
      const db = loadDb();

      if (!rawEmail && req.user?.role === 'customer') {
        const sessionCust = assertValidCustomerSession(db, req.user);
        if (sessionCust) {
          rawEmail = sessionCust.email;
        }
      }

      const parsed = emailOnlySchema.safeParse({ email: rawEmail });
      if (!parsed.success) {
        res.status(400).json({ error: 'Enter a valid email address.' });
        return;
      }

      const emailNorm = parsed.data.email.toLowerCase();
      const ipKey = getClientIpKey(req);
      const emailCheck = verifyEmailLimiter.checkAndConsume(`verify:${emailNorm}`);
      const ipCheck = verifyIpLimiter.checkAndConsume(`verify-ip:${ipKey}`);
      if (!emailCheck.allowed || !ipCheck.allowed) {
        const retry = Math.max(emailCheck.retryAfterSec, ipCheck.retryAfterSec, 1);
        res.setHeader('Retry-After', String(retry));
        res.status(429).json({
          error: `Please wait ${retry} seconds before requesting another verification email.`,
          retryAfterSec: retry,
        });
        return;
      }

      const customer = db.customers.find(
        (c) =>
          Boolean(c.passwordHash) &&
          !c.emailVerified &&
          c.email.trim().toLowerCase() === emailNorm
      );

      if (customer) {
        const rawVerifyToken = issueEmailActionToken(db, {
          purpose: 'verify_email',
          customer,
          ttlMs: VERIFY_TOKEN_TTL_HOURS * 60 * 60 * 1000,
        });
        saveDb(db);
        const verifyUrl = `${getAppBaseUrl(req)}/verify-email?token=${encodeURIComponent(rawVerifyToken)}`;
        await sendVerificationEmail({
          to: customer.email,
          name: customer.name,
          verifyUrl,
          expiresHours: VERIFY_TOKEN_TTL_HOURS,
        }).catch(() => {});
      }

      // Non-enumerating response: identical whether account exists, is verified, or not
      res.json({
        ok: true,
        message:
          'If an unverified account exists for that email address, a verification link has been sent.',
      });
    }
  );

  app.post('/api/auth/forgot-password', async (req: Request, res: Response) => {
    setNoStoreHeaders(res);
    const parsed = emailOnlySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Enter a valid email address.' });
      return;
    }

    const emailNorm = parsed.data.email.toLowerCase();
    const ipKey = getClientIpKey(req);
    const emailCheck = resetEmailLimiter.checkAndConsume(`reset:${emailNorm}`);
    const ipCheck = resetIpLimiter.checkAndConsume(`reset-ip:${ipKey}`);
    if (!emailCheck.allowed || !ipCheck.allowed) {
      const retry = Math.max(emailCheck.retryAfterSec, ipCheck.retryAfterSec, 1);
      res.setHeader('Retry-After', String(retry));
      res.status(429).json({
        error: `Please wait ${retry} seconds before requesting another password reset email.`,
        retryAfterSec: retry,
      });
      return;
    }

    const db = loadDb();
    const customer = db.customers.find(
      (c) => Boolean(c.passwordHash) && c.email.trim().toLowerCase() === emailNorm
    );

    if (customer) {
      const rawResetToken = issueEmailActionToken(db, {
        purpose: 'password_reset',
        customer,
        ttlMs: RESET_TOKEN_TTL_MINUTES * 60 * 1000,
      });
      saveDb(db);
      const resetUrl = `${getAppBaseUrl(req)}/reset-password?token=${encodeURIComponent(rawResetToken)}`;
      await sendPasswordResetEmail({
        to: customer.email,
        name: customer.name,
        resetUrl,
        expiresMinutes: RESET_TOKEN_TTL_MINUTES,
      }).catch(() => {});
    }

    // Non-enumerating response: identical whether account exists or not
    res.json({
      ok: true,
      message: 'If an account exists for that email address, a password reset link has been sent.',
    });
  });

  app.post('/api/auth/reset-password', (req: Request, res: Response) => {
    setNoStoreHeaders(res);
    const parsed = resetPasswordByTokenSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Invalid password reset request.',
      });
      return;
    }
    const db = loadDb();
    const customer = consumeEmailActionToken(db, parsed.data.token, 'password_reset');
    if (!customer) {
      res.status(400).json({
        error: 'This password reset link is invalid, expired, or has already been used.',
      });
      return;
    }
    customer.passwordHash = hashPassword(parsed.data.newPassword);
    customer.mustChangePassword = false;
    customer.tokenVersion = (customer.tokenVersion ?? 0) + 1;
    customer.lastActiveAt = new Date().toISOString();
    saveDb(db);

    res.json({
      ok: true,
      message: 'Your password has been reset. You can now sign in with your new password.',
    });
  });

  app.post('/api/auth/login', (req: Request, res: Response) => {
    setNoStoreHeaders(res);
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Enter your username or email and password.' });
      return;
    }
    const rawIdentifier = (parsed.data.identifier || parsed.data.email || parsed.data.username || '')
      .trim()
      .toLowerCase();
    const db = loadDb();
    const customer = db.customers.find(
      (c) =>
        Boolean(c.passwordHash) &&
        (c.email.toLowerCase() === rawIdentifier ||
          (c.username ? c.username.toLowerCase() === rawIdentifier : false))
    );
    if (!customer || !customer.passwordHash || !verifyPassword(parsed.data.password, customer.passwordHash)) {
      res.status(401).json({ error: 'Invalid username/email or password.' });
      return;
    }
    customer.lastActiveAt = new Date().toISOString();
    saveDb(db);

    const token = signToken({
      sub: customer.id,
      role: 'customer',
      email: customer.email,
      name: customer.name,
      username: customer.username,
      tv: customer.tokenVersion ?? 0,
    });
    res.json({
      token,
      user: toAuthCustomerUser(customer),
    });
  });

  app.post('/api/auth/change-password', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    setNoStoreHeaders(res);
    if (req.user?.role !== 'customer') {
      res.status(403).json({ error: 'Customer account required.' });
      return;
    }
    const parsed = changePasswordSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid password change request.' });
      return;
    }
    const db = loadDb();
    const customer = assertValidCustomerSession(db, req.user);
    if (!customer || !customer.passwordHash) {
      res.status(401).json({ error: 'Session expired. Please sign in again.' });
      return;
    }
    if (!verifyPassword(parsed.data.currentPassword, customer.passwordHash)) {
      res.status(401).json({ error: 'Current password is incorrect.' });
      return;
    }
    if (parsed.data.newPassword === parsed.data.currentPassword) {
      res.status(400).json({ error: 'Choose a new password that differs from your current password.' });
      return;
    }
    customer.passwordHash = hashPassword(parsed.data.newPassword);
    customer.mustChangePassword = false;
    customer.tokenVersion = (customer.tokenVersion ?? 0) + 1;
    customer.lastActiveAt = new Date().toISOString();
    saveDb(db);

    const currentToken = extractBearerToken(req);
    if (currentToken) revokeToken(currentToken);

    const nextToken = signToken({
      sub: customer.id,
      role: 'customer',
      email: customer.email,
      name: customer.name,
      username: customer.username,
      tv: customer.tokenVersion,
    });
    res.json({
      token: nextToken,
      user: toAuthCustomerUser(customer),
    });
  });

  app.post('/api/auth/logout', (req: Request, res: Response) => {
    const token = extractBearerToken(req);
    if (token) {
      revokeToken(token);
    }
    res.json({ loggedOut: true });
  });

  app.get('/api/auth/me', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    setNoStoreHeaders(res);
    const user = req.user!;
    if (user.role === 'admin') {
      const db = loadDb();
      res.json({
        user: {
          role: 'admin',
          id: 'admin',
          name: db.adminName,
          email: db.adminEmail,
        },
      });
      return;
    }
    const db = loadDb();
    const customer = assertValidCustomerSession(db, user);
    if (!customer) {
      res.status(401).json({ error: 'Session expired. Please sign in again.' });
      return;
    }
    res.json({
      user: toAuthCustomerUser(customer),
    });
  });

  // --- Customer Portal Routes ---
  app.get('/api/customer/dashboard', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    if (req.user?.role !== 'customer') {
      res.status(403).json({ error: 'Customer account required.' });
      return;
    }
    const db = loadDb();
    const customer = assertValidCustomerSession(db, req.user);
    if (!customer) {
      res.status(401).json({ error: 'Session expired. Please sign in again.' });
      return;
    }
    if (customer.mustChangePassword) {
      res.status(403).json({
        error: 'Please change your temporary password before continuing.',
        mustChangePassword: true,
      });
      return;
    }
    const orders = db.orders.filter((o) => o.customerId === customer.id);
    const payments = db.payments.filter((p) => p.customerId === customer.id);
    const automationLogs = db.automationLogs.filter((l) => l.customerId === customer.id);
    res.json({
      customer: toPublicCustomer(customer),
      orders,
      payments,
      automationLogs,
    });
  });

  app.post('/api/customer/orders/:id/message', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    if (req.user?.role !== 'customer') {
      res.status(403).json({ error: 'Customer account required.' });
      return;
    }
    const db = loadDb();
    const customer = assertValidCustomerSession(db, req.user);
    if (!customer) {
      res.status(401).json({ error: 'Session expired. Please sign in again.' });
      return;
    }
    if (customer.mustChangePassword) {
      res.status(403).json({
        error: 'Please change your temporary password before continuing.',
        mustChangePassword: true,
      });
      return;
    }
    const message = typeof req.body?.message === 'string' ? req.body.message.trim() : '';
    if (message.length < 2 || message.length > 800) {
      res.status(400).json({ error: 'Message must be between 2 and 800 characters.' });
      return;
    }
    const order = db.orders.find((o) => o.id === req.params.id);
    if (!order || order.customerId !== customer.id) {
      res.status(404).json({ error: 'Order not found.' });
      return;
    }
    appendTimeline(order, 'client', order.customerName, message);
    saveDb(db);
    broadcastEvent({
      type: 'order:message',
      orderId: order.id,
      orderNumber: order.orderNumber,
      summary: `New customer message on ${order.orderNumber}.`,
    });
    res.json({ order });
  });

  app.post('/api/customer/orders/:id/approve', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    if (req.user?.role !== 'customer') {
      res.status(403).json({ error: 'Customer account required.' });
      return;
    }
    const db = loadDb();
    const customer = assertValidCustomerSession(db, req.user);
    if (!customer) {
      res.status(401).json({ error: 'Session expired. Please sign in again.' });
      return;
    }
    if (customer.mustChangePassword) {
      res.status(403).json({
        error: 'Please change your temporary password before continuing.',
        mustChangePassword: true,
      });
      return;
    }
    const order = db.orders.find((o) => o.id === req.params.id);
    if (!order || order.customerId !== customer.id) {
      res.status(404).json({ error: 'Order not found.' });
      return;
    }
    if (order.status !== 'ready') {
      res.status(400).json({ error: 'Only orders marked Ready can be approved as Delivered.' });
      return;
    }
    order.status = 'delivered';
    order.progress = 100;
    appendTimeline(order, 'client', order.customerName, 'Approved final deliverable and completed order.');
    saveDb(db);
    broadcastEvent({
      type: 'order:updated',
      orderId: order.id,
      orderNumber: order.orderNumber,
      status: order.status,
      summary: `Order ${order.orderNumber} marked Delivered by customer.`,
    });
    res.json({ order });
  });

  // --- Admin Auth & First-Run Setup ---
  app.get('/api/admin/status', (_req: Request, res: Response) => {
    const db = loadDb();
    const envPasscodeSet = Boolean(getEnvAdminPasscode());
    const claimed = Boolean(db.adminCredentialHash);
    res.json({
      configuredViaEnv: envPasscodeSet,
      claimed,
      needsFirstRunSetup: !envPasscodeSet && !claimed,
    });
  });

  app.post('/api/admin/claim', (req: Request, res: Response) => {
    const db = loadDb();
    if (getEnvAdminPasscode()) {
      res.status(409).json({
        error: 'ADMIN_PASSCODE is already configured via environment variables.',
      });
      return;
    }
    if (db.adminCredentialHash) {
      res.status(409).json({
        error: 'Admin password has already been claimed. Please sign in.',
      });
      return;
    }
    const parsed = adminPasswordSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid password.' });
      return;
    }
    db.adminCredentialHash = hashPassword(parsed.data.password);
    saveDb(db);

    const token = signToken({
      sub: 'admin',
      role: 'admin',
      email: db.adminEmail,
      name: db.adminName,
    });
    res.status(201).json({
      token,
      user: {
        role: 'admin',
        id: 'admin',
        name: db.adminName,
        email: db.adminEmail,
      },
    });
  });

  app.post('/api/admin/login', (req: Request, res: Response) => {
    const parsed = adminPasswordSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Enter your admin password.' });
      return;
    }
    const db = loadDb();
    const envPasscode = getEnvAdminPasscode();
    let valid = false;

    if (envPasscode) {
      // Configured environment secret always overrides claimed fallback hash
      valid = safeCompareStrings(parsed.data.password, envPasscode);
    } else if (db.adminCredentialHash) {
      valid = verifyPassword(parsed.data.password, db.adminCredentialHash);
    } else {
      res.status(409).json({
        error: 'No admin password is set yet. Use the first-run setup form to claim it.',
      });
      return;
    }

    if (!valid) {
      res.status(401).json({ error: 'Incorrect admin password.' });
      return;
    }

    const token = signToken({
      sub: 'admin',
      role: 'admin',
      email: db.adminEmail,
      name: db.adminName,
    });
    res.json({
      token,
      user: {
        role: 'admin',
        id: 'admin',
        name: db.adminName,
        email: db.adminEmail,
      },
    });
  });

  // --- Protected Admin API ---
  app.get('/api/admin/dashboard', requireAdmin, (_req: AuthenticatedRequest, res: Response) => {
    const db = loadDb();
    res.json({
      stats: buildAdminOverview(db),
      orders: db.orders,
      customers: db.customers.map(toPublicCustomer),
      payments: db.payments,
      services: db.services,
      templates: db.templates,
      automationLogs: db.automationLogs,
      inquiries: db.inquiries,
      automationConfig: getAutomationConfigStatus(),
    });
  });

  app.patch('/api/admin/orders/:id', requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
    const parsed = updateOrderSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid order update.' });
      return;
    }
    const db = loadDb();
    const order = db.orders.find((o) => o.id === req.params.id);
    if (!order) {
      res.status(404).json({ error: 'Order not found.' });
      return;
    }

    const input = parsed.data;
    if (input.deliverableUrl !== undefined && !isValidHttpUrl(input.deliverableUrl)) {
      res.status(400).json({ error: 'Deliverable URL must start with https:// or http://.' });
      return;
    }

    const previousStatus = order.status;
    const previousPaymentStatus = order.paymentStatus;
    const wasApproved = Boolean(order.ownerApproved);

    if (input.deliverableUrl !== undefined) {
      order.deliverableUrl = input.deliverableUrl;
    }

    if (input.rejectionReason !== undefined) {
      order.rejectionReason = input.rejectionReason;
    }

    if (typeof input.totalAmount === 'number' && input.totalAmount !== order.totalAmount) {
      const prevAmt = order.totalAmount;
      order.subtotal = input.totalAmount;
      order.discount = 0;
      order.totalAmount = Math.round(input.totalAmount * 100) / 100;
      order.pricingMode = 'custom';
      const pendingPayment = db.payments.find(
        (p) => p.orderId === order.id && p.status === 'pending'
      );
      if (pendingPayment) {
        pendingPayment.amount = order.totalAmount;
        pendingPayment.currency = 'INR';
      }
      appendTimeline(
        order,
        'agency',
        'PRGZ SOLVEY Owner',
        `Order price updated from ${formatCurrency(prevAmt)} to ${formatCurrency(order.totalAmount)}.`
      );
    }

    let ownerJustApproved = false;
    if (input.approveOrder || input.ownerApproved === true || input.status === 'approved') {
      if (!wasApproved) {
        ownerJustApproved = true;
        order.ownerApproved = true;
        order.approvedAt = new Date().toISOString();
        order.rejectionReason = undefined;
        const pendingPayment = db.payments.find(
          (p) => p.orderId === order.id && p.status === 'pending'
        );
        if (pendingPayment) {
          pendingPayment.referenceCode = `INV-${order.orderNumber}`;
          pendingPayment.notes = 'Owner approved — ready for customer payment.';
        }
        appendTimeline(
          order,
          'agency',
          'PRGZ SOLVEY Owner',
          `Owner approved order ${order.orderNumber} (${formatCurrency(order.totalAmount)}). Customer payment is now unlocked.`
        );
      }
      if (order.status === 'awaiting_approval' && (!input.status || input.status === 'approved')) {
        order.status = 'approved';
        order.progress = STATUS_PROGRESS_MAP.approved;
      }
    } else if (input.ownerApproved === false) {
      order.ownerApproved = false;
      if (order.status === 'approved') {
        order.status = 'awaiting_approval';
        order.progress = STATUS_PROGRESS_MAP.awaiting_approval;
      }
    }

    let paymentTransitionedToSucceeded = false;
    if (input.paymentStatus && input.paymentStatus !== previousPaymentStatus) {
      order.paymentStatus = input.paymentStatus;
      if (input.paymentStatus === 'succeeded') {
        paymentTransitionedToSucceeded = true;
        order.ownerApproved = true;
        if (!order.approvedAt) order.approvedAt = new Date().toISOString();
        let payment = db.payments.find((p) => p.orderId === order.id && p.status === 'pending');
        if (payment) {
          payment.status = 'succeeded';
          payment.currency = 'INR';
          payment.referenceCode = `TXN-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
          payment.notes = 'Marked paid by Owner.';
        } else {
          const receiptNumber = `RCP-${db.receiptSeq}`;
          db.receiptSeq += 1;
          payment = {
            id: makeId('pay'),
            receiptNumber,
            orderId: order.id,
            orderNumber: order.orderNumber,
            customerId: order.customerId,
            customerName: order.customerName,
            customerEmail: order.customerEmail,
            amount: order.totalAmount,
            currency: 'INR',
            method: order.paymentMethod,
            status: 'succeeded',
            referenceCode: `TXN-${Math.random().toString(36).slice(2, 8).toUpperCase()}`,
            notes: 'Recorded by Owner.',
            createdAt: new Date().toISOString(),
          };
          db.payments.unshift(payment);
        }
        appendTimeline(
          order,
          'system',
          'PRGZ SOLVEY Billing',
          `Payment marked Succeeded (${formatCurrency(order.totalAmount)}). Receipt ${payment.receiptNumber}.`
        );
      } else if (input.paymentStatus === 'refunded') {
        const payment = db.payments.find((p) => p.orderId === order.id && p.status === 'succeeded');
        if (payment) payment.status = 'refunded';
        appendTimeline(order, 'agency', 'PRGZ SOLVEY Owner', 'Payment status updated to Refunded.');
      }
    }

    if (input.status && input.status !== previousStatus && input.status !== order.status) {
      order.status = input.status;
      order.progress = STATUS_PROGRESS_MAP[input.status];
      appendTimeline(
        order,
        'agency',
        'PRGZ SOLVEY Owner',
        `Order stage moved to ${ORDER_STATUS_LABELS[input.status]}.`
      );
      if (input.status === 'cancelled' && input.rejectionReason) {
        appendTimeline(
          order,
          'agency',
          'PRGZ SOLVEY Owner',
          `Order declined: ${input.rejectionReason}`
        );
      }
    }

    if (input.note) {
      appendTimeline(order, 'agency', 'PRGZ SOLVEY Team', input.note);
    }

    order.updatedAt = new Date().toISOString();
    recalculateCustomerStats(db, order.customerId);

    const triggeredLogs = [];
    if (input.notifyCustomer) {
      const events = getAutomationEventsForStatusChange(
        previousStatus,
        order.status,
        paymentTransitionedToSucceeded
      );
      if (ownerJustApproved && !events.includes('order_approved')) {
        events.push('order_approved');
      }
      for (const evt of events) {
        const logs = await dispatchAutomationsForEvent(db, order, evt);
        triggeredLogs.push(...logs);
      }
    }

    saveDb(db);
    broadcastEvent({
      type: ownerJustApproved ? 'order:approved' : 'order:updated',
      orderId: order.id,
      orderNumber: order.orderNumber,
      status: order.status,
      summary: ownerJustApproved
        ? `Order ${order.orderNumber} approved — payment unlocked.`
        : `Order ${order.orderNumber} updated to ${ORDER_STATUS_LABELS[order.status]}.`,
    });
    res.json({ order, triggeredLogs });
  });

  app.post('/api/admin/orders/:id/notify', requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
    const schema = z.object({
      event: z.enum(['order_confirmed', 'order_approved', 'payment_successful', 'order_ready']),
      channels: z.array(z.enum(['whatsapp', 'email'])).min(1).max(2),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Select a valid event and channel.' });
      return;
    }
    const db = loadDb();
    const order = db.orders.find((o) => o.id === req.params.id);
    if (!order) {
      res.status(404).json({ error: 'Order not found.' });
      return;
    }
    const logs = await dispatchAutomationsForEvent(
      db,
      order,
      parsed.data.event as AutomationEvent,
      { channels: parsed.data.channels as AutomationChannel[], ignoreOptIn: true }
    );
    appendTimeline(
      order,
      'system',
      'PRGZ SOLVEY Automation',
      `Manual ${parsed.data.event.replace('_', ' ')} dispatch triggered via ${parsed.data.channels.join(' & ')}.`
    );
    saveDb(db);
    broadcastEvent({
      type: 'automation:sent',
      orderId: order.id,
      orderNumber: order.orderNumber,
      summary: `Notification dispatched for ${order.orderNumber}.`,
    });
    res.json({ order, logs });
  });

  app.patch('/api/admin/customers/:id', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const parsed = updateCustomerSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid customer update.' });
      return;
    }
    const db = loadDb();
    const customer = db.customers.find((c) => c.id === req.params.id);
    if (!customer) {
      res.status(404).json({ error: 'Customer not found.' });
      return;
    }
    if (parsed.data.name !== undefined) customer.name = parsed.data.name;
    if (parsed.data.phone !== undefined) customer.phone = parsed.data.phone;
    if (parsed.data.company !== undefined) customer.company = parsed.data.company;
    if (parsed.data.country !== undefined) customer.country = parsed.data.country;
    if (parsed.data.notes !== undefined) customer.notes = parsed.data.notes;
    saveDb(db);
    res.json({ customer: toPublicCustomer(customer) });
  });

  app.post(
    '/api/admin/customers/:id/reset-password',
    requireAdmin,
    (req: AuthenticatedRequest, res: Response) => {
      setNoStoreHeaders(res);
      const db = loadDb();
      const customer = db.customers.find((c) => c.id === req.params.id);
      if (!customer) {
        res.status(404).json({ error: 'Customer not found.' });
        return;
      }
      if (!customer.passwordHash) {
        res.status(400).json({
          error: 'This customer is a guest profile with no login credentials to reset.',
        });
        return;
      }
      const temporaryPassword = generateStrongTemporaryPassword(16);
      customer.passwordHash = hashPassword(temporaryPassword);
      customer.hasAccount = true;
      customer.mustChangePassword = true;
      customer.tokenVersion = (customer.tokenVersion ?? 0) + 1;
      saveDb(db);
      res.json({
        temporaryPassword,
        customer: toPublicCustomer(customer),
      });
    }
  );

  app.delete(
    '/api/admin/customers/:id/login',
    requireAdmin,
    (req: AuthenticatedRequest, res: Response) => {
      setNoStoreHeaders(res);
      const db = loadDb();
      const customer = db.customers.find((c) => c.id === req.params.id);
      if (!customer) {
        res.status(404).json({ error: 'Customer not found.' });
        return;
      }
      if (!customer.passwordHash) {
        res.status(400).json({
          error: 'This customer does not have an active login to remove.',
        });
        return;
      }
      // Remove only login credentials and invalidate active sessions; preserve CRM profile and all order/payment/message records.
      delete customer.passwordHash;
      delete customer.username;
      customer.hasAccount = false;
      customer.mustChangePassword = false;
      customer.tokenVersion = (customer.tokenVersion ?? 0) + 1;
      saveDb(db);
      res.json({
        customer: toPublicCustomer(customer),
      });
    }
  );

  app.get('/api/admin/email/status', requireAdmin, (_req: AuthenticatedRequest, res: Response) => {
    setNoStoreHeaders(res);
    res.json({ status: getEmailProviderStatus() });
  });

  app.post('/api/admin/email/test', requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
    setNoStoreHeaders(res);
    const parsed = testEmailSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Enter a valid email address.' });
      return;
    }
    const providerStatus = getEmailProviderStatus();
    const result = await sendResendEmail(
      parsed.data.to,
      'PRGZ SOLVEY · Test Email Delivery',
      [
        'Hello,',
        '',
        'This is a test email triggered from your PRGZ SOLVEY Owner Website.',
        'If you received this message, your Resend email integration is working correctly.',
        '',
        `Sender: ${providerStatus.emailFrom}`,
        `Timestamp: ${new Date().toISOString()}`,
      ].join('\n')
    );

    if (!result.ok) {
      res.status(result.mode === 'unconfigured' ? 400 : 502).json({
        ok: false,
        mode: result.mode,
        status: result.status,
        error: result.error || 'Email delivery failed.',
        providerStatus,
      });
      return;
    }

    res.json({
      ok: true,
      mode: result.mode,
      status: result.status,
      providerId: result.providerId,
      message:
        result.mode === 'mock'
          ? `Captured test email in mock mode (${result.providerId}).`
          : `Test email accepted by Resend${result.providerId ? ` (ID: ${result.providerId})` : ''}.`,
      providerStatus,
    });
  });

  app.post('/api/admin/services', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const parsed = servicePayloadSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid service package.' });
      return;
    }
    const db = loadDb();
    const service = {
      id: makeId('srv'),
      ...parsed.data,
    };
    db.services.push(service);
    saveDb(db);
    broadcastEvent({ type: 'services:updated', summary: 'Service catalog updated.' });
    res.status(201).json({ service });
  });

  app.patch('/api/admin/services/:id', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const parsed = servicePayloadSchema.partial().safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid service update.' });
      return;
    }
    const db = loadDb();
    const service = db.services.find((s) => s.id === req.params.id);
    if (!service) {
      res.status(404).json({ error: 'Service package not found.' });
      return;
    }
    Object.assign(service, parsed.data);
    saveDb(db);
    broadcastEvent({ type: 'services:updated', summary: 'Service catalog updated.' });
    res.json({ service });
  });

  app.delete('/api/admin/services/:id', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const db = loadDb();
    const idx = db.services.findIndex((s) => s.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Service not found.' });
      return;
    }
    db.services.splice(idx, 1);
    saveDb(db);
    broadcastEvent({ type: 'services:updated', summary: 'Service catalog updated.' });
    res.json({ deleted: true });
  });

  app.patch('/api/admin/templates/:id', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const parsed = updateTemplateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid template update.' });
      return;
    }
    const db = loadDb();
    const template = db.templates.find((t) => t.id === req.params.id);
    if (!template) {
      res.status(404).json({ error: 'Template not found.' });
      return;
    }
    template.subject = parsed.data.subject;
    template.body = parsed.data.body;
    template.enabled = parsed.data.enabled;
    template.updatedAt = new Date().toISOString();
    saveDb(db);
    res.json({ template });
  });

  app.patch('/api/admin/inquiries/:id', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const schema = z.object({
      status: z.enum(['new', 'contacted', 'converted', 'archived']),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid inquiry status.' });
      return;
    }
    const db = loadDb();
    const inquiry = db.inquiries.find((i) => i.id === req.params.id);
    if (!inquiry) {
      res.status(404).json({ error: 'Inquiry not found.' });
      return;
    }
    inquiry.status = parsed.data.status;
    saveDb(db);
    res.json({ inquiry });
  });

  app.use('/api/*', (_req: Request, res: Response) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  // --- Frontend Serving ---
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      const indexHtml = path.join(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`PRGZ SOLVEY server running on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});

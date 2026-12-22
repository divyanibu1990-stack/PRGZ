// server.ts
import "dotenv/config";
import express from "express";
import fs2 from "node:fs";
import path2 from "node:path";
import { z } from "zod";
import { createServer as createViteServer } from "vite";

// src/utils/agencyLogic.ts
var ORDER_STATUS_LABELS = {
  confirmed: "Order Confirmed",
  paid: "Payment Received",
  in_progress: "In Production",
  review: "Client Review",
  ready: "Order Ready",
  delivered: "Delivered",
  cancelled: "Cancelled"
};
var STATUS_PROGRESS_MAP = {
  confirmed: 15,
  paid: 30,
  in_progress: 55,
  review: 78,
  ready: 92,
  delivered: 100,
  cancelled: 0
};
function calculateOrderTotals(basePrice, addOnPrices, discountAmount = 0) {
  const safeBase = Number.isFinite(basePrice) && basePrice > 0 ? basePrice : 0;
  const addOnsSum = addOnPrices.reduce(
    (sum, price) => sum + (Number.isFinite(price) && price > 0 ? price : 0),
    0
  );
  const subtotal = Math.round((safeBase + addOnsSum) * 100) / 100;
  const safeDiscount = Number.isFinite(discountAmount) && discountAmount > 0 ? Math.min(subtotal, Math.round(discountAmount * 100) / 100) : 0;
  const totalAmount = Math.round((subtotal - safeDiscount) * 100) / 100;
  return { subtotal, discount: safeDiscount, totalAmount };
}
function normalizePhoneForWhatsApp(rawPhone) {
  const digits = rawPhone.replace(/[^\d]/g, "");
  if (digits.length < 7) return "";
  return digits.slice(0, 15);
}
function buildWhatsAppLink(rawPhone, message) {
  const normalized = normalizePhoneForWhatsApp(rawPhone);
  if (!normalized) return "";
  return `https://wa.me/${normalized}?text=${encodeURIComponent(message)}`;
}
function renderTemplateMessage(template, variables) {
  return template.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_match, key) => {
    const val = variables[key];
    return val === void 0 || val === null ? "" : String(val);
  });
}
function getAutomationEventsForStatusChange(previousStatus, nextStatus, paymentTransitionedToSucceeded) {
  const events = [];
  if (previousStatus === null && nextStatus === "confirmed") {
    events.push("order_confirmed");
  }
  if (paymentTransitionedToSucceeded) {
    events.push("payment_successful");
  }
  if (nextStatus === "ready" && previousStatus !== "ready") {
    events.push("order_ready");
  }
  return events;
}
function resolveOrderPrice(packagePrice, addOnPrices, customAmount) {
  if (typeof customAmount === "number" && Number.isFinite(customAmount) && customAmount >= 0) {
    const rounded = Math.round(customAmount * 100) / 100;
    return { subtotal: rounded, discount: 0, totalAmount: rounded, pricingMode: "custom" };
  }
  const totals = calculateOrderTotals(packagePrice, addOnPrices);
  return { ...totals, pricingMode: "fixed" };
}
function formatCurrency(amount, currency = "USD") {
  try {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency,
      maximumFractionDigits: amount % 1 === 0 ? 0 : 2
    }).format(amount);
  } catch {
    return `$${amount.toFixed(2)}`;
  }
}
function formatDateShort(isoDate) {
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return "\u2014";
  return date.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric"
  });
}
function isValidHttpUrl(value) {
  if (!value.trim()) return true;
  try {
    const parsed = new URL(value.trim());
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}
var AGENCY_ADD_ONS = [
  {
    id: "addon-priority",
    name: "Priority 7-Day Sprint",
    price: 450,
    description: "Dedicated daily engineering milestones with accelerated QA handoff."
  },
  {
    id: "addon-automation",
    name: "WhatsApp & Email Workflow Pack",
    price: 380,
    description: "Automated order confirmation, payment receipt, and delivery notifications wired to your backend."
  },
  {
    id: "addon-seo",
    name: "Technical SEO & Analytics Setup",
    price: 290,
    description: "Structured metadata, sitemap, social share cards, and conversion funnel tracking."
  },
  {
    id: "addon-care",
    name: "60-Day Post-Launch Care",
    price: 320,
    description: "Bug fixes, dependency updates, and deployment support for two months after launch."
  }
];

// server/auth.ts
import crypto from "node:crypto";
var SESSION_SECRET = process.env.SESSION_SECRET && process.env.SESSION_SECRET.trim().length >= 16 ? process.env.SESSION_SECRET.trim() : crypto.randomBytes(32).toString("hex");
var TOKEN_TTL_MS = 1e3 * 60 * 60 * 24;
function hashPassword(plain) {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(plain, salt, 64).toString("hex");
  return `${salt}:${derived}`;
}
function verifyPassword(plain, storedHash) {
  if (!storedHash || !storedHash.includes(":")) return false;
  const [salt, keyHex] = storedHash.split(":");
  if (!salt || !keyHex) return false;
  try {
    const keyBuf = Buffer.from(keyHex, "hex");
    const derived = crypto.scryptSync(plain, salt, 64);
    if (keyBuf.length !== derived.length) return false;
    return crypto.timingSafeEqual(keyBuf, derived);
  } catch {
    return false;
  }
}
function safeCompareStrings(a, b) {
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) {
    const hashA = crypto.createHash("sha256").update(bufA).digest();
    const hashB = crypto.createHash("sha256").update(bufB).digest();
    crypto.timingSafeEqual(hashA, hashB);
    return false;
  }
  return crypto.timingSafeEqual(bufA, bufB);
}
function base64UrlEncode(input) {
  return Buffer.from(input).toString("base64").replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
}
function base64UrlDecode(input) {
  const normalized = input.replace(/-/g, "+").replace(/_/g, "/");
  const padLen = (4 - normalized.length % 4) % 4;
  return Buffer.from(normalized + "=".repeat(padLen), "base64").toString("utf8");
}
function signToken(payload) {
  const fullPayload = {
    ...payload,
    exp: Date.now() + TOKEN_TTL_MS
  };
  const encoded = base64UrlEncode(JSON.stringify(fullPayload));
  const sig = base64UrlEncode(
    crypto.createHmac("sha256", SESSION_SECRET).update(encoded).digest()
  );
  return `${encoded}.${sig}`;
}
function verifyToken(token) {
  if (!token || typeof token !== "string") return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return null;
  const expectedSig = base64UrlEncode(
    crypto.createHmac("sha256", SESSION_SECRET).update(encoded).digest()
  );
  if (!safeCompareStrings(sig, expectedSig)) return null;
  try {
    const parsed = JSON.parse(base64UrlDecode(encoded));
    if (!parsed || typeof parsed.exp !== "number" || Date.now() > parsed.exp) {
      return null;
    }
    if (parsed.role !== "customer" && parsed.role !== "admin") return null;
    if (!parsed.sub || !parsed.email) return null;
    return parsed;
  } catch {
    return null;
  }
}
function extractBearerToken(req) {
  const header = req.headers.authorization;
  if (!header || !header.startsWith("Bearer ")) return null;
  return header.slice(7).trim() || null;
}
function optionalAuth(req, _res, next) {
  const token = extractBearerToken(req);
  if (token) {
    const payload = verifyToken(token);
    if (payload) {
      req.user = payload;
    }
  }
  next();
}
function requireAuth(req, res, next) {
  const token = extractBearerToken(req);
  if (!token) {
    res.status(401).json({ error: "Authentication required." });
    return;
  }
  const payload = verifyToken(token);
  if (!payload) {
    res.status(401).json({ error: "Session expired. Please sign in again." });
    return;
  }
  req.user = payload;
  next();
}
function requireAdmin(req, res, next) {
  const token = extractBearerToken(req);
  if (!token) {
    res.status(401).json({ error: "Admin sign-in required." });
    return;
  }
  const payload = verifyToken(token);
  if (!payload || payload.role !== "admin") {
    res.status(403).json({ error: "Administrator privileges required." });
    return;
  }
  req.user = payload;
  next();
}

// server/db.ts
import fs from "node:fs";
import path from "node:path";
import crypto2 from "node:crypto";
var DATA_DIR = path.resolve(process.cwd(), "data");
var DB_FILE = path.join(DATA_DIR, "prgz-solvey-db.json");
function isoDaysAgo(days, hourOffset = 10) {
  const d = new Date(Date.now() - days * 24 * 60 * 60 * 1e3);
  d.setUTCHours(hourOffset, 15, 0, 0);
  return d.toISOString();
}
function isoDaysAhead(days) {
  const d = new Date(Date.now() + days * 24 * 60 * 60 * 1e3);
  d.setUTCHours(17, 0, 0, 0);
  return d.toISOString();
}
function createSeedDatabase() {
  const services = [
    {
      id: "srv-brand-web",
      name: "Brand Flagship Website",
      category: "Web Experience",
      tagline: "Editorial agency-grade landing and conversion architecture.",
      description: "Custom responsive frontend with conversion-tested storytelling, motion polish, technical SEO metadata, and integrated lead capture connected directly to your inbox and WhatsApp.",
      price: 1200,
      deliveryDays: 10,
      revisions: 3,
      features: [
        "Custom UI design system in your brand palette",
        "Mobile-first responsive build with fast page loads",
        "Lead inquiry form with instant email notification",
        "Analytics, OpenGraph metadata, and launch support"
      ],
      featured: false,
      active: true
    },
    {
      id: "srv-fullstack-platform",
      name: "Full-Stack Web Platform",
      category: "Web Application",
      tagline: "End-to-end frontend, backend API, database, and admin console.",
      description: "Built for businesses launching a client-ready product: secure customer authentication, REST API backend, persistent database, customer dashboard, and a comprehensive admin workspace.",
      price: 3400,
      deliveryDays: 21,
      revisions: 4,
      features: [
        "React TypeScript frontend & Express API backend",
        "Persistent database schema with role-based access",
        "Customer portal & executive admin dashboard",
        "Automated order, payment & delivery notifications"
      ],
      featured: true,
      active: true
    },
    {
      id: "srv-ecommerce-auto",
      name: "Commerce & Automation Suite",
      category: "E-Commerce",
      tagline: "Online storefront wired with live payment tracking and WhatsApp updates.",
      description: "A complete ordering engine with product catalog, checkout pipeline, receipt invoicing, CRM customer profiles, and automated WhatsApp + Email alerts at every stage.",
      price: 2600,
      deliveryDays: 16,
      revisions: 3,
      features: [
        "Dynamic service/product catalog & checkout flow",
        "Payment records, receipts & CSV financial export",
        "WhatsApp & Email template automation engine",
        "Customer CRM with order history & internal notes"
      ],
      featured: true,
      active: true
    },
    {
      id: "srv-admin-dashboard",
      name: "Custom SaaS & Admin Console",
      category: "Internal Tools",
      tagline: "High-density analytics, operations tables, and workflow controls.",
      description: "Replace scattered spreadsheets with a unified command center featuring interactive revenue charts, customer segmentation, role permissions, and instant exports.",
      price: 2100,
      deliveryDays: 14,
      revisions: 3,
      features: [
        "Interactive revenue & cohort analytics charts",
        "Searchable customer, order, and purchase ledgers",
        "One-click CSV export and audit history timeline",
        "API webhooks for third-party CRM integration"
      ],
      featured: false,
      active: true
    },
    {
      id: "srv-mobile-pwa",
      name: "Mobile Web & Client App",
      category: "Mobile Experience",
      tagline: "Thumb-friendly client app experience across iOS, Android, and desktop.",
      description: "Deliver a polished installable progressive web app with smooth navigation, offline resilience, live order status updates, and direct customer messaging.",
      price: 2900,
      deliveryDays: 18,
      revisions: 3,
      features: [
        "Installable Progressive Web App architecture",
        "Dedicated customer status tracker & notifications",
        "Responsive dark/light interface engineering",
        "Performance profiling and cross-device QA"
      ],
      featured: false,
      active: true
    },
    {
      id: "srv-retainer-care",
      name: "Growth Engineering Retainer",
      category: "Ongoing Partner",
      tagline: "Monthly engineering sprints, automation tuning, and priority support.",
      description: "Keep your product evolving after launch with dedicated weekly feature drops, infrastructure monitoring, conversion experiments, and direct Slack or WhatsApp access.",
      price: 1800,
      deliveryDays: 30,
      revisions: 6,
      features: [
        "40 hours of senior full-stack engineering per month",
        "Continuous UI polish and new feature launches",
        "WhatsApp & email funnel optimization",
        "Priority same-day bug resolution SLA"
      ],
      featured: false,
      active: true
    }
  ];
  const customers = [
    {
      id: "cust-101",
      name: "Rohan Mehta",
      email: "rohan@veltraxlabs.com",
      phone: "+1 415 555 0148",
      company: "Veltrax Labs",
      country: "United States",
      notes: "Enterprise SaaS client. Prefers WhatsApp summaries every Friday.",
      totalOrders: 2,
      totalSpent: 5850,
      hasAccount: false,
      createdAt: isoDaysAgo(58),
      lastActiveAt: isoDaysAgo(1)
    },
    {
      id: "cust-102",
      name: "Maya Krishnan",
      email: "maya@nordicatelier.co",
      phone: "+44 7700 900421",
      company: "Nordic Atelier",
      country: "United Kingdom",
      notes: "Launching autumn collection storefront with automated customer receipts.",
      totalOrders: 1,
      totalSpent: 2980,
      hasAccount: false,
      createdAt: isoDaysAgo(34),
      lastActiveAt: isoDaysAgo(2)
    },
    {
      id: "cust-103",
      name: "Daniel Brooks",
      email: "daniel@kestrelpay.io",
      phone: "+1 646 555 0194",
      company: "Kestrel Pay",
      country: "United States",
      notes: "Requested clean dark-mode operations portal for finance analysts.",
      totalOrders: 1,
      totalSpent: 2420,
      hasAccount: false,
      createdAt: isoDaysAgo(21),
      lastActiveAt: isoDaysAgo(3)
    },
    {
      id: "cust-104",
      name: "Ananya Nair",
      email: "ananya@soliswellness.in",
      phone: "+91 98450 22190",
      company: "Solis Wellness",
      country: "India",
      notes: "Interested in booking automation plus recurring WhatsApp reminders.",
      totalOrders: 1,
      totalSpent: 1650,
      hasAccount: false,
      createdAt: isoDaysAgo(12),
      lastActiveAt: isoDaysAgo(1)
    },
    {
      id: "cust-105",
      name: "Lucas Meyer",
      email: "lucas@helvetialogistics.ch",
      phone: "+41 79 555 0162",
      company: "Helvetia Logistics",
      country: "Switzerland",
      notes: "Awaiting invoice approval before final production kickoff.",
      totalOrders: 1,
      totalSpent: 0,
      hasAccount: false,
      createdAt: isoDaysAgo(4),
      lastActiveAt: isoDaysAgo(1)
    }
  ];
  const orders = [
    {
      id: "ord-1001",
      orderNumber: "PS-1041",
      customerId: "cust-101",
      customerName: "Rohan Mehta",
      customerEmail: "rohan@veltraxlabs.com",
      customerPhone: "+1 415 555 0148",
      serviceId: "srv-fullstack-platform",
      serviceName: "Full-Stack Web Platform",
      addOns: [{ id: "addon-priority", name: "Priority 7-Day Sprint", price: 450 }],
      projectTitle: "Veltrax B2B Client Portal",
      projectBrief: "Multi-tenant onboarding portal with API usage analytics, billing receipts, and automated order status alerts.",
      subtotal: 3850,
      discount: 0,
      totalAmount: 3850,
      status: "delivered",
      paymentStatus: "succeeded",
      paymentMethod: "card",
      dueDate: isoDaysAgo(14),
      deliverableUrl: "https://prgzsolvey.agency/handoff/veltrax-portal",
      whatsappOptIn: true,
      emailOptIn: true,
      progress: 100,
      timeline: [
        {
          id: "tl-1",
          author: "system",
          authorName: "PRGZ SOLVEY Automation",
          message: "Order PS-1041 confirmed. Welcome WhatsApp and Email notices dispatched.",
          createdAt: isoDaysAgo(46)
        },
        {
          id: "tl-2",
          author: "system",
          authorName: "PRGZ SOLVEY Billing",
          message: "Payment of $3,850 succeeded via Card. Receipt RCP-501 issued.",
          createdAt: isoDaysAgo(45)
        },
        {
          id: "tl-3",
          author: "agency",
          authorName: "PRGZ SOLVEY Engineering",
          message: "Final QA passed and production handoff link published. Order marked Delivered.",
          createdAt: isoDaysAgo(15)
        }
      ],
      createdAt: isoDaysAgo(46),
      updatedAt: isoDaysAgo(15)
    },
    {
      id: "ord-1002",
      orderNumber: "PS-1042",
      customerId: "cust-101",
      customerName: "Rohan Mehta",
      customerEmail: "rohan@veltraxlabs.com",
      customerPhone: "+1 415 555 0148",
      serviceId: "srv-retainer-care",
      serviceName: "Growth Engineering Retainer",
      addOns: [{ id: "addon-seo", name: "Technical SEO & Analytics Setup", price: 200 }],
      projectTitle: "Q4 Feature Sprint & Analytics",
      projectBrief: "Monthly sprint covering funnel optimization, webhook monitoring, and executive export reports.",
      subtotal: 2e3,
      discount: 0,
      totalAmount: 2e3,
      status: "in_progress",
      paymentStatus: "succeeded",
      paymentMethod: "bank_transfer",
      dueDate: isoDaysAhead(11),
      deliverableUrl: "",
      whatsappOptIn: true,
      emailOptIn: true,
      progress: 55,
      timeline: [
        {
          id: "tl-4",
          author: "system",
          authorName: "PRGZ SOLVEY Automation",
          message: "Order PS-1042 confirmed and payment verified ($2,000).",
          createdAt: isoDaysAgo(18)
        },
        {
          id: "tl-5",
          author: "agency",
          authorName: "PRGZ SOLVEY Engineering",
          message: "Completed webhook retry logic; moving to dashboard chart polish.",
          createdAt: isoDaysAgo(2)
        }
      ],
      createdAt: isoDaysAgo(18),
      updatedAt: isoDaysAgo(2)
    },
    {
      id: "ord-1003",
      orderNumber: "PS-1043",
      customerId: "cust-102",
      customerName: "Maya Krishnan",
      customerEmail: "maya@nordicatelier.co",
      customerPhone: "+44 7700 900421",
      serviceId: "srv-ecommerce-auto",
      serviceName: "Commerce & Automation Suite",
      addOns: [{ id: "addon-automation", name: "WhatsApp & Email Workflow Pack", price: 380 }],
      projectTitle: "Nordic Atelier Flagship Store",
      projectBrief: "Minimalist online storefront with instant WhatsApp order confirmations and invoice email templates.",
      subtotal: 2980,
      discount: 0,
      totalAmount: 2980,
      status: "ready",
      paymentStatus: "succeeded",
      paymentMethod: "card",
      dueDate: isoDaysAhead(2),
      deliverableUrl: "https://prgzsolvey.agency/handoff/nordic-atelier",
      whatsappOptIn: true,
      emailOptIn: true,
      progress: 92,
      timeline: [
        {
          id: "tl-6",
          author: "system",
          authorName: "PRGZ SOLVEY Automation",
          message: "Payment of $2,980 received. Production initiated.",
          createdAt: isoDaysAgo(22)
        },
        {
          id: "tl-7",
          author: "agency",
          authorName: "PRGZ SOLVEY Engineering",
          message: "Order is ready for final client handoff. Automated WhatsApp & Email notices sent.",
          createdAt: isoDaysAgo(2)
        }
      ],
      createdAt: isoDaysAgo(23),
      updatedAt: isoDaysAgo(2)
    },
    {
      id: "ord-1004",
      orderNumber: "PS-1044",
      customerId: "cust-103",
      customerName: "Daniel Brooks",
      customerEmail: "daniel@kestrelpay.io",
      customerPhone: "+1 646 555 0194",
      serviceId: "srv-admin-dashboard",
      serviceName: "Custom SaaS & Admin Console",
      addOns: [{ id: "addon-care", name: "60-Day Post-Launch Care", price: 320 }],
      projectTitle: "Kestrel Operations Command Center",
      projectBrief: "Real-time transaction table, merchant onboarding status, and CSV compliance exports.",
      subtotal: 2420,
      discount: 0,
      totalAmount: 2420,
      status: "review",
      paymentStatus: "succeeded",
      paymentMethod: "stripe_link",
      dueDate: isoDaysAhead(4),
      deliverableUrl: "https://prgzsolvey.agency/preview/kestrel-ops",
      whatsappOptIn: true,
      emailOptIn: true,
      progress: 78,
      timeline: [
        {
          id: "tl-8",
          author: "system",
          authorName: "PRGZ SOLVEY Automation",
          message: "Order PS-1044 confirmed and paid ($2,420).",
          createdAt: isoDaysAgo(16)
        },
        {
          id: "tl-9",
          author: "client",
          authorName: "Daniel Brooks",
          message: "Layout looks crisp. Please add a date range selector on the payout ledger.",
          createdAt: isoDaysAgo(3)
        }
      ],
      createdAt: isoDaysAgo(16),
      updatedAt: isoDaysAgo(3)
    },
    {
      id: "ord-1005",
      orderNumber: "PS-1045",
      customerId: "cust-104",
      customerName: "Ananya Nair",
      customerEmail: "ananya@soliswellness.in",
      customerPhone: "+91 98450 22190",
      serviceId: "srv-brand-web",
      serviceName: "Brand Flagship Website",
      addOns: [{ id: "addon-priority", name: "Priority 7-Day Sprint", price: 450 }],
      projectTitle: "Solis Booking & Studio Site",
      projectBrief: "Modern studio showcase with direct package booking and WhatsApp appointment notifications.",
      subtotal: 1650,
      discount: 0,
      totalAmount: 1650,
      status: "paid",
      paymentStatus: "succeeded",
      paymentMethod: "upi",
      dueDate: isoDaysAhead(8),
      deliverableUrl: "",
      whatsappOptIn: true,
      emailOptIn: true,
      progress: 30,
      timeline: [
        {
          id: "tl-10",
          author: "system",
          authorName: "PRGZ SOLVEY Automation",
          message: "Payment of $1,650 confirmed via UPI. Kickoff scheduled.",
          createdAt: isoDaysAgo(6)
        }
      ],
      createdAt: isoDaysAgo(7),
      updatedAt: isoDaysAgo(6)
    },
    {
      id: "ord-1006",
      orderNumber: "PS-1046",
      customerId: "cust-105",
      customerName: "Lucas Meyer",
      customerEmail: "lucas@helvetialogistics.ch",
      customerPhone: "+41 79 555 0162",
      serviceId: "srv-fullstack-platform",
      serviceName: "Full-Stack Web Platform",
      addOns: [{ id: "addon-automation", name: "WhatsApp & Email Workflow Pack", price: 380 }],
      projectTitle: "Helvetia Dispatch Tracker",
      projectBrief: "Customer shipment dashboard with live milestone updates and automated dispatch alerts.",
      subtotal: 3780,
      discount: 0,
      totalAmount: 3780,
      status: "confirmed",
      paymentStatus: "pending",
      paymentMethod: "bank_transfer",
      dueDate: isoDaysAhead(21),
      deliverableUrl: "",
      whatsappOptIn: true,
      emailOptIn: true,
      progress: 15,
      timeline: [
        {
          id: "tl-11",
          author: "system",
          authorName: "PRGZ SOLVEY Automation",
          message: "Order PS-1046 confirmed. Awaiting invoice settlement to begin sprint.",
          createdAt: isoDaysAgo(3)
        }
      ],
      createdAt: isoDaysAgo(3),
      updatedAt: isoDaysAgo(3)
    }
  ];
  const payments = [
    {
      id: "pay-501",
      receiptNumber: "RCP-501",
      orderId: "ord-1001",
      orderNumber: "PS-1041",
      customerId: "cust-101",
      customerName: "Rohan Mehta",
      customerEmail: "rohan@veltraxlabs.com",
      amount: 3850,
      currency: "USD",
      method: "card",
      status: "succeeded",
      referenceCode: "TXN-9F42K8",
      notes: "Full project payment received.",
      createdAt: isoDaysAgo(135)
    },
    {
      id: "pay-502",
      receiptNumber: "RCP-502",
      orderId: "ord-1002",
      orderNumber: "PS-1042",
      customerId: "cust-101",
      customerName: "Rohan Mehta",
      customerEmail: "rohan@veltraxlabs.com",
      amount: 2e3,
      currency: "USD",
      method: "bank_transfer",
      status: "succeeded",
      referenceCode: "WIRE-72914",
      notes: "Retainer invoice settled.",
      createdAt: isoDaysAgo(98)
    },
    {
      id: "pay-503",
      receiptNumber: "RCP-503",
      orderId: "ord-1003",
      orderNumber: "PS-1043",
      customerId: "cust-102",
      customerName: "Maya Krishnan",
      customerEmail: "maya@nordicatelier.co",
      amount: 2980,
      currency: "USD",
      method: "card",
      status: "succeeded",
      referenceCode: "TXN-3C88M1",
      notes: "Checkout completed via client portal.",
      createdAt: isoDaysAgo(66)
    },
    {
      id: "pay-504",
      receiptNumber: "RCP-504",
      orderId: "ord-1004",
      orderNumber: "PS-1044",
      customerId: "cust-103",
      customerName: "Daniel Brooks",
      customerEmail: "daniel@kestrelpay.io",
      amount: 2420,
      currency: "USD",
      method: "stripe_link",
      status: "succeeded",
      referenceCode: "TXN-5H19Q4",
      notes: "Payment link cleared immediately.",
      createdAt: isoDaysAgo(34)
    },
    {
      id: "pay-505",
      receiptNumber: "RCP-505",
      orderId: "ord-1005",
      orderNumber: "PS-1045",
      customerId: "cust-104",
      customerName: "Ananya Nair",
      customerEmail: "ananya@soliswellness.in",
      amount: 1650,
      currency: "USD",
      method: "upi",
      status: "succeeded",
      referenceCode: "UPI-64120988",
      notes: "Instant UPI transfer verified.",
      createdAt: isoDaysAgo(6)
    },
    {
      id: "pay-506",
      receiptNumber: "RCP-506",
      orderId: "ord-1006",
      orderNumber: "PS-1046",
      customerId: "cust-105",
      customerName: "Lucas Meyer",
      customerEmail: "lucas@helvetialogistics.ch",
      amount: 3780,
      currency: "USD",
      method: "bank_transfer",
      status: "pending",
      referenceCode: "INV-PENDING-1046",
      notes: "Net-7 wire transfer awaiting confirmation.",
      createdAt: isoDaysAgo(3)
    }
  ];
  const now = (/* @__PURE__ */ new Date()).toISOString();
  const templates = [
    {
      id: "tpl-wa-confirmed",
      event: "order_confirmed",
      channel: "whatsapp",
      name: "WhatsApp \u2014 Order Confirmed",
      subject: "Order Confirmed",
      body: "Hi {{customerName}}, thank you for choosing PRGZ SOLVEY. Your order {{orderNumber}} ({{serviceName}}) for {{amount}} is confirmed! Track live updates inside your Client Portal. Expected delivery: {{dueDate}}.",
      enabled: true,
      updatedAt: now
    },
    {
      id: "tpl-email-confirmed",
      event: "order_confirmed",
      channel: "email",
      name: "Email \u2014 Order Confirmed",
      subject: "PRGZ SOLVEY \xB7 Order {{orderNumber}} Confirmed",
      body: "Hello {{customerName}},\n\nWe have officially received and confirmed your project order {{orderNumber}} \u2014 {{projectTitle}} ({{serviceName}}).\n\nTotal: {{amount}}\nTarget Delivery: {{dueDate}}\n\nYou can review your brief, invoices, and live production status anytime in the PRGZ SOLVEY Client Portal.\n\nWarm regards,\nPRGZ SOLVEY Team",
      enabled: true,
      updatedAt: now
    },
    {
      id: "tpl-wa-paid",
      event: "payment_successful",
      channel: "whatsapp",
      name: "WhatsApp \u2014 Payment Successful",
      subject: "Payment Successful",
      body: "Payment confirmed! Hi {{customerName}}, we received {{amount}} for order {{orderNumber}} ({{serviceName}}). Our engineering team has unlocked your production sprint and will keep you updated at every milestone.",
      enabled: true,
      updatedAt: now
    },
    {
      id: "tpl-email-paid",
      event: "payment_successful",
      channel: "email",
      name: "Email \u2014 Payment Successful",
      subject: "PRGZ SOLVEY \xB7 Payment Receipt for {{orderNumber}}",
      body: "Hello {{customerName}},\n\nYour payment of {{amount}} for order {{orderNumber}} ({{projectTitle}}) has succeeded.\n\nService: {{serviceName}}\nPayment Status: Succeeded\nTarget Completion: {{dueDate}}\n\nYour project is now queued in active production. You will automatically receive your next alert as soon as your deliverables are ready for handoff.\n\nPRGZ SOLVEY Billing Desk",
      enabled: true,
      updatedAt: now
    },
    {
      id: "tpl-wa-ready",
      event: "order_ready",
      channel: "whatsapp",
      name: "WhatsApp \u2014 Order Is Ready",
      subject: "Order Ready",
      body: "Great news, {{customerName}}! Your PRGZ SOLVEY order {{orderNumber}} ({{projectTitle}}) is ready for final review and launch. Deliverable link: {{deliverableUrl}} \u2014 Reply here if you would like any final tweaks!",
      enabled: true,
      updatedAt: now
    },
    {
      id: "tpl-email-ready",
      event: "order_ready",
      channel: "email",
      name: "Email \u2014 Order Is Ready",
      subject: "PRGZ SOLVEY \xB7 Order {{orderNumber}} Is Ready for Delivery",
      body: "Hello {{customerName}},\n\nYour project {{projectTitle}} ({{orderNumber}}) has passed QA and is now ready for review and handoff.\n\nDeliverable Link: {{deliverableUrl}}\n\nSign in to your Client Portal to approve final delivery, download your receipt, or send a revision note directly to our engineers.\n\nThank you for building with PRGZ SOLVEY!",
      enabled: true,
      updatedAt: now
    }
  ];
  const readyMsg = "Great news, Maya Krishnan! Your PRGZ SOLVEY order PS-1043 (Nordic Atelier Flagship Store) is ready for final review and launch. Deliverable link: https://prgzsolvey.agency/handoff/nordic-atelier";
  const automationLogs = [
    {
      id: "log-1",
      orderId: "ord-1003",
      orderNumber: "PS-1043",
      customerId: "cust-102",
      customerName: "Maya Krishnan",
      event: "order_ready",
      channel: "whatsapp",
      recipient: "+44 7700 900421",
      subject: "Order Ready",
      messagePreview: readyMsg,
      deliveryMode: "sandbox_ready",
      status: "sent",
      whatsappLaunchUrl: buildWhatsAppLink("+44 7700 900421", readyMsg),
      createdAt: isoDaysAgo(2)
    },
    {
      id: "log-2",
      orderId: "ord-1003",
      orderNumber: "PS-1043",
      customerId: "cust-102",
      customerName: "Maya Krishnan",
      event: "order_ready",
      channel: "email",
      recipient: "maya@nordicatelier.co",
      subject: "PRGZ SOLVEY \xB7 Order PS-1043 Is Ready for Delivery",
      messagePreview: "Hello Maya Krishnan, Your project Nordic Atelier Flagship Store (PS-1043) has passed QA and is now ready for review and handoff.",
      deliveryMode: "sandbox_ready",
      status: "sent",
      createdAt: isoDaysAgo(2)
    },
    {
      id: "log-3",
      orderId: "ord-1005",
      orderNumber: "PS-1045",
      customerId: "cust-104",
      customerName: "Ananya Nair",
      event: "payment_successful",
      channel: "whatsapp",
      recipient: "+91 98450 22190",
      subject: "Payment Successful",
      messagePreview: "Payment confirmed! Hi Ananya Nair, we received $1,650 for order PS-1045 (Brand Flagship Website). Our engineering team has unlocked your sprint.",
      deliveryMode: "sandbox_ready",
      status: "sent",
      whatsappLaunchUrl: buildWhatsAppLink(
        "+91 98450 22190",
        "Payment confirmed! Hi Ananya Nair, we received $1,650 for order PS-1045 (Brand Flagship Website)."
      ),
      createdAt: isoDaysAgo(6)
    },
    {
      id: "log-4",
      orderId: "ord-1006",
      orderNumber: "PS-1046",
      customerId: "cust-105",
      customerName: "Lucas Meyer",
      event: "order_confirmed",
      channel: "email",
      recipient: "lucas@helvetialogistics.ch",
      subject: "PRGZ SOLVEY \xB7 Order PS-1046 Confirmed",
      messagePreview: "Hello Lucas Meyer, We have officially received and confirmed your project order PS-1046 \u2014 Helvetia Dispatch Tracker ($3,780).",
      deliveryMode: "sandbox_ready",
      status: "sent",
      createdAt: isoDaysAgo(3)
    }
  ];
  const inquiries = [
    {
      id: "inq-201",
      name: "Siddharth Rao",
      email: "sid@aurorafit.co",
      phone: "+91 99001 44521",
      company: "Aurora Fitness Studio",
      serviceInterest: "Commerce & Automation Suite",
      budgetRange: "$2,500 \u2013 $5,000",
      message: "We need a membership booking site that sends automatic WhatsApp confirmations and monthly payment reminders.",
      status: "new",
      createdAt: isoDaysAgo(1)
    },
    {
      id: "inq-202",
      name: "Claire Bennett",
      email: "claire@meridianlegal.com",
      phone: "+1 312 555 0175",
      company: "Meridian Legal Group",
      serviceInterest: "Full-Stack Web Platform",
      budgetRange: "$5,000 \u2013 $10,000",
      message: "Looking for a dark, executive client portal where our clients can upload briefs and check case progress.",
      status: "contacted",
      createdAt: isoDaysAgo(4)
    }
  ];
  return {
    adminCredentialHash: null,
    adminEmail: "admin@prgzsolvey.agency",
    adminName: "PRGZ SOLVEY Admin",
    services,
    customers,
    orders,
    payments,
    templates,
    automationLogs,
    inquiries,
    orderSeq: 1047,
    receiptSeq: 507
  };
}
var cachedDb = null;
function ensureDir() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}
function loadDb() {
  if (cachedDb) return cachedDb;
  ensureDir();
  if (fs.existsSync(DB_FILE)) {
    try {
      const raw = fs.readFileSync(DB_FILE, "utf8");
      const parsed = JSON.parse(raw);
      if (parsed && Array.isArray(parsed.services) && Array.isArray(parsed.orders)) {
        cachedDb = parsed;
        return cachedDb;
      }
    } catch {
    }
  }
  const seeded = createSeedDatabase();
  saveDb(seeded);
  return seeded;
}
function saveDb(db) {
  ensureDir();
  cachedDb = db;
  const tmpFile = `${DB_FILE}.${crypto2.randomBytes(4).toString("hex")}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(db, null, 2), "utf8");
  fs.renameSync(tmpFile, DB_FILE);
}
function toPublicCustomer(c) {
  const { passwordHash: _removed, ...rest } = c;
  return { ...rest, hasAccount: Boolean(c.passwordHash) };
}
function recalculateCustomerStats(db, customerId) {
  const customer = db.customers.find((c) => c.id === customerId);
  if (!customer) return;
  const customerOrders = db.orders.filter(
    (o) => o.customerId === customerId && o.status !== "cancelled"
  );
  const customerPayments = db.payments.filter(
    (p) => p.customerId === customerId && p.status === "succeeded"
  );
  customer.totalOrders = customerOrders.length;
  customer.totalSpent = Math.round(customerPayments.reduce((sum, p) => sum + p.amount, 0) * 100) / 100;
}
function makeId(prefix) {
  return `${prefix}-${Date.now().toString(36)}-${crypto2.randomBytes(3).toString("hex")}`;
}

// server/automation.ts
function getAutomationConfigStatus() {
  const whatsappLive = Boolean(
    process.env.WHATSAPP_API_TOKEN?.trim() && process.env.WHATSAPP_PHONE_NUMBER_ID?.trim()
  );
  const emailLive = Boolean(process.env.RESEND_API_KEY?.trim());
  const emailFrom = process.env.EMAIL_FROM?.trim() || "orders@prgzsolvey.agency";
  return { whatsappLive, emailLive, emailFrom };
}
async function sendWhatsAppCloudMessage(phone, text) {
  const token = process.env.WHATSAPP_API_TOKEN?.trim();
  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID?.trim();
  const normalizedPhone = normalizePhoneForWhatsApp(phone);
  if (!token || !phoneNumberId || !normalizedPhone) {
    return { ok: false, error: "Missing WhatsApp Cloud API credentials or valid phone." };
  }
  const endpoint = `https://graph.facebook.com/v20.0/${encodeURIComponent(phoneNumberId)}/messages`;
  const res = await fetch(endpoint, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      messaging_product: "whatsapp",
      to: normalizedPhone,
      type: "text",
      text: { body: text }
    })
  });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    return { ok: false, error: `WhatsApp API error (${res.status}): ${body.slice(0, 160)}` };
  }
  return { ok: true };
}
async function sendResendEmail(to, subject, text) {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  const from = process.env.EMAIL_FROM?.trim() || "orders@prgzsolvey.agency";
  if (!apiKey) {
    return { ok: false, error: "Missing Resend API key." };
  }
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      from,
      to: [to],
      subject,
      text
    })
  });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    return { ok: false, error: `Email API error (${res.status}): ${body.slice(0, 160)}` };
  }
  return { ok: true };
}
async function dispatchAutomationsForEvent(db, order, event, options) {
  const createdLogs = [];
  const config = getAutomationConfigStatus();
  const channels = options?.channels ?? ["whatsapp", "email"];
  const variables = {
    customerName: order.customerName,
    orderNumber: order.orderNumber,
    serviceName: order.serviceName,
    projectTitle: order.projectTitle,
    amount: formatCurrency(order.totalAmount),
    dueDate: formatDateShort(order.dueDate),
    deliverableUrl: order.deliverableUrl || "Available inside your Client Portal"
  };
  for (const channel of channels) {
    if (!options?.ignoreOptIn) {
      if (channel === "whatsapp" && !order.whatsappOptIn) continue;
      if (channel === "email" && !order.emailOptIn) continue;
    }
    const template = db.templates.find(
      (t) => t.event === event && t.channel === channel && t.enabled
    );
    if (!template) continue;
    const subject = renderTemplateMessage(template.subject, variables);
    const body = renderTemplateMessage(template.body, variables);
    const recipient = channel === "whatsapp" ? order.customerPhone : order.customerEmail;
    let deliveryMode = "sandbox_ready";
    let status = "sent";
    let errorMessage;
    if (channel === "whatsapp" && config.whatsappLive) {
      deliveryMode = "live";
      const result = await sendWhatsAppCloudMessage(order.customerPhone, body).catch((e) => ({
        ok: false,
        error: e instanceof Error ? e.message : "Network error"
      }));
      if (!result.ok) {
        status = "failed";
        errorMessage = result.error;
      }
    } else if (channel === "email" && config.emailLive) {
      deliveryMode = "live";
      const result = await sendResendEmail(order.customerEmail, subject, body).catch((e) => ({
        ok: false,
        error: e instanceof Error ? e.message : "Network error"
      }));
      if (!result.ok) {
        status = "failed";
        errorMessage = result.error;
      }
    }
    const logEntry = {
      id: makeId("log"),
      orderId: order.id,
      orderNumber: order.orderNumber,
      customerId: order.customerId,
      customerName: order.customerName,
      event,
      channel,
      recipient,
      subject,
      messagePreview: body,
      deliveryMode,
      status,
      whatsappLaunchUrl: channel === "whatsapp" ? buildWhatsAppLink(order.customerPhone, body) : void 0,
      errorMessage,
      createdAt: (/* @__PURE__ */ new Date()).toISOString()
    };
    db.automationLogs.unshift(logEntry);
    createdLogs.push(logEntry);
  }
  if (db.automationLogs.length > 300) {
    db.automationLogs = db.automationLogs.slice(0, 300);
  }
  return createdLogs;
}

// server.ts
var PORT = Number(process.env.PORT) || 3e3;
var registerSchema = z.object({
  name: z.string().trim().min(2).max(100),
  email: z.string().trim().email().max(150),
  phone: z.string().trim().min(7).max(30),
  company: z.string().trim().max(100).optional().default(""),
  country: z.string().trim().max(80).optional().default(""),
  password: z.string().min(6).max(120)
});
var loginSchema = z.object({
  email: z.string().trim().email().max(150),
  password: z.string().min(1).max(120)
});
var adminPasswordSchema = z.object({
  password: z.string().min(6, "Password must be at least 6 characters.").max(120)
});
var createOrderSchema = z.object({
  serviceId: z.string().trim().min(1).max(80),
  addOnIds: z.array(z.string().trim().max(80)).max(10).optional().default([]),
  customerName: z.string().trim().min(2).max(100),
  customerEmail: z.string().trim().email().max(150),
  customerPhone: z.string().trim().min(7).max(30),
  company: z.string().trim().max(100).optional().default(""),
  country: z.string().trim().max(80).optional().default(""),
  projectTitle: z.string().trim().min(3).max(120),
  projectBrief: z.string().trim().min(10).max(2e3),
  paymentMethod: z.enum(["card", "upi", "bank_transfer", "stripe_link"]).default("card"),
  payNow: z.boolean().optional().default(false),
  whatsappOptIn: z.boolean().optional().default(true),
  emailOptIn: z.boolean().optional().default(true),
  accountPassword: z.string().min(6).max(120).optional().or(z.literal("")),
  customAmount: z.number().finite().min(1).max(1e6).optional()
});
var payOrderSchema = z.object({
  method: z.enum(["card", "upi", "bank_transfer", "stripe_link"]).optional(),
  referenceCode: z.string().trim().max(80).optional(),
  email: z.string().trim().email().optional()
});
var orderLookupSchema = z.object({
  orderNumber: z.string().trim().min(3).max(40),
  email: z.string().trim().email().max(150)
});
var inquirySchema = z.object({
  name: z.string().trim().min(2).max(100),
  email: z.string().trim().email().max(150),
  phone: z.string().trim().min(7).max(30),
  company: z.string().trim().max(100).optional().default(""),
  serviceInterest: z.string().trim().min(2).max(120),
  budgetRange: z.string().trim().min(2).max(80),
  message: z.string().trim().min(10).max(2e3)
});
var updateOrderSchema = z.object({
  status: z.enum(["confirmed", "paid", "in_progress", "review", "ready", "delivered", "cancelled"]).optional(),
  paymentStatus: z.enum(["pending", "succeeded", "refunded", "failed"]).optional(),
  deliverableUrl: z.string().trim().max(300).optional(),
  totalAmount: z.number().finite().min(0).max(1e6).optional(),
  note: z.string().trim().max(800).optional(),
  notifyCustomer: z.boolean().optional().default(true)
});
var servicePayloadSchema = z.object({
  name: z.string().trim().min(3).max(100),
  category: z.string().trim().min(2).max(60),
  tagline: z.string().trim().min(5).max(160),
  description: z.string().trim().min(10).max(800),
  price: z.number().finite().min(0).max(5e5),
  deliveryDays: z.number().int().min(1).max(365),
  revisions: z.number().int().min(0).max(50),
  features: z.array(z.string().trim().min(2).max(140)).min(1).max(10),
  featured: z.boolean().optional().default(false),
  active: z.boolean().optional().default(true)
});
var updateCustomerSchema = z.object({
  name: z.string().trim().min(2).max(100).optional(),
  phone: z.string().trim().min(7).max(30).optional(),
  company: z.string().trim().max(100).optional(),
  country: z.string().trim().max(80).optional(),
  notes: z.string().trim().max(1e3).optional()
});
var updateTemplateSchema = z.object({
  subject: z.string().trim().min(2).max(180),
  body: z.string().trim().min(10).max(2e3),
  enabled: z.boolean()
});
function buildAdminOverview(db) {
  const succeededPayments = db.payments.filter((p) => p.status === "succeeded");
  const totalRevenue = Math.round(succeededPayments.reduce((sum, p) => sum + p.amount, 0) * 100) / 100;
  const pendingRevenue = Math.round(
    db.orders.filter((o) => o.paymentStatus === "pending" && o.status !== "cancelled").reduce((sum, o) => sum + o.totalAmount, 0) * 100
  ) / 100;
  const activeOrders = db.orders.filter(
    (o) => o.status === "confirmed" || o.status === "paid" || o.status === "in_progress" || o.status === "review"
  ).length;
  const readyOrders = db.orders.filter((o) => o.status === "ready").length;
  const paidOrdersCount = db.orders.filter((o) => o.paymentStatus === "succeeded").length;
  const conversionRate = db.orders.length > 0 ? Math.round(paidOrdersCount / db.orders.length * 100) : 0;
  const months = [];
  const now = /* @__PURE__ */ new Date();
  for (let i = 5; i >= 0; i -= 1) {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1));
    const key = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
    const label = d.toLocaleDateString("en-US", { month: "short" });
    months.push({ month: label, key, revenue: 0, orders: 0 });
  }
  for (const p of succeededPayments) {
    const d = new Date(p.createdAt);
    const key = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
    const bucket = months.find((m) => m.key === key);
    if (bucket) bucket.revenue = Math.round((bucket.revenue + p.amount) * 100) / 100;
  }
  for (const o of db.orders) {
    const d = new Date(o.createdAt);
    const key = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
    const bucket = months.find((m) => m.key === key);
    if (bucket) bucket.orders += 1;
  }
  const statuses = [
    "confirmed",
    "paid",
    "in_progress",
    "review",
    "ready",
    "delivered"
  ];
  const ordersByStatus = statuses.map((status) => ({
    status,
    label: ORDER_STATUS_LABELS[status],
    count: db.orders.filter((o) => o.status === status).length
  }));
  const serviceAgg = /* @__PURE__ */ new Map();
  for (const o of db.orders) {
    if (o.status === "cancelled") continue;
    const prev = serviceAgg.get(o.serviceName) || {
      serviceName: o.serviceName,
      revenue: 0,
      count: 0
    };
    prev.count += 1;
    if (o.paymentStatus === "succeeded") prev.revenue += o.totalAmount;
    serviceAgg.set(o.serviceName, prev);
  }
  const topServices = Array.from(serviceAgg.values()).sort((a, b) => b.revenue - a.revenue).slice(0, 5);
  return {
    totalRevenue,
    pendingRevenue,
    totalOrders: db.orders.length,
    activeOrders,
    readyOrders,
    totalCustomers: db.customers.length,
    conversionRate,
    automationSentCount: db.automationLogs.filter((l) => l.status === "sent").length,
    openInquiries: db.inquiries.filter((i) => i.status === "new").length,
    monthlyRevenue: months.map(({ month, revenue, orders }) => ({ month, revenue, orders })),
    ordersByStatus,
    topServices
  };
}
function getEnvAdminPasscode() {
  return process.env.ADMIN_PASSCODE?.trim() || "";
}
function appendTimeline(order, author, authorName, message) {
  order.timeline.push({
    id: makeId("tl"),
    author,
    authorName,
    message,
    createdAt: (/* @__PURE__ */ new Date()).toISOString()
  });
  order.updatedAt = (/* @__PURE__ */ new Date()).toISOString();
}
async function startServer() {
  const app = express();
  app.disable("x-powered-by");
  app.use(express.json({ limit: "1mb" }));
  loadDb();
  app.get("/api/health", (_req, res) => {
    res.json({ ok: true, service: "PRGZ SOLVEY API" });
  });
  app.get("/api/public/catalog", (_req, res) => {
    const db = loadDb();
    res.json({
      services: db.services.filter((s) => s.active),
      addOns: AGENCY_ADD_ONS,
      automationMode: getAutomationConfigStatus()
    });
  });
  app.post("/api/public/inquiries", (req, res) => {
    const parsed = inquirySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || "Invalid inquiry data." });
      return;
    }
    const db = loadDb();
    const record = {
      id: makeId("inq"),
      ...parsed.data,
      status: "new",
      createdAt: (/* @__PURE__ */ new Date()).toISOString()
    };
    db.inquiries.unshift(record);
    saveDb(db);
    res.status(201).json({ inquiry: record });
  });
  app.post("/api/public/orders", optionalAuth, async (req, res) => {
    const parsed = createOrderSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || "Invalid order details." });
      return;
    }
    const input = parsed.data;
    const db = loadDb();
    const service = db.services.find((s) => s.id === input.serviceId && s.active);
    if (!service) {
      res.status(404).json({ error: "Selected service package was not found." });
      return;
    }
    const selectedAddOns = AGENCY_ADD_ONS.filter((a) => input.addOnIds.includes(a.id)).map((a) => ({
      id: a.id,
      name: a.name,
      price: a.price
    }));
    const hasCustomPrice = typeof input.customAmount === "number" && input.customAmount >= 1;
    const totals = resolveOrderPrice(
      service.price,
      selectedAddOns.map((a) => a.price),
      hasCustomPrice ? input.customAmount : void 0
    );
    const settleNow = input.payNow && !hasCustomPrice && service.price > 0;
    const emailNormalized = input.customerEmail.toLowerCase();
    let customer = db.customers.find((c) => c.email.toLowerCase() === emailNormalized);
    let issuedToken;
    if (!customer) {
      customer = {
        id: makeId("cust"),
        name: input.customerName,
        email: emailNormalized,
        phone: input.customerPhone,
        company: input.company || "",
        country: input.country || "",
        notes: "",
        totalOrders: 0,
        totalSpent: 0,
        hasAccount: Boolean(input.accountPassword),
        passwordHash: input.accountPassword ? hashPassword(input.accountPassword) : void 0,
        createdAt: (/* @__PURE__ */ new Date()).toISOString(),
        lastActiveAt: (/* @__PURE__ */ new Date()).toISOString()
      };
      db.customers.unshift(customer);
    } else {
      customer.name = input.customerName;
      customer.phone = input.customerPhone;
      if (input.company) customer.company = input.company;
      if (input.country) customer.country = input.country;
      customer.lastActiveAt = (/* @__PURE__ */ new Date()).toISOString();
      if (input.accountPassword && !customer.passwordHash) {
        customer.passwordHash = hashPassword(input.accountPassword);
        customer.hasAccount = true;
      }
    }
    if (input.accountPassword && customer.passwordHash && verifyPassword(input.accountPassword, customer.passwordHash)) {
      issuedToken = signToken({
        sub: customer.id,
        role: "customer",
        email: customer.email,
        name: customer.name
      });
    }
    const orderNumber = `PS-${db.orderSeq}`;
    db.orderSeq += 1;
    const dueDate = new Date(Date.now() + service.deliveryDays * 24 * 60 * 60 * 1e3).toISOString();
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const order = {
      id: makeId("ord"),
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
      status: settleNow ? "paid" : "confirmed",
      paymentStatus: settleNow ? "succeeded" : "pending",
      paymentMethod: input.paymentMethod,
      dueDate,
      deliverableUrl: "",
      whatsappOptIn: input.whatsappOptIn,
      emailOptIn: input.emailOptIn,
      progress: settleNow ? STATUS_PROGRESS_MAP.paid : STATUS_PROGRESS_MAP.confirmed,
      timeline: [],
      createdAt: now,
      updatedAt: now
    };
    appendTimeline(
      order,
      "system",
      "PRGZ SOLVEY Automation",
      hasCustomPrice ? `Custom quote order ${orderNumber} submitted for ${service.name} (proposed budget: ${formatCurrency(order.totalAmount)}). Awaiting confirmation.` : `Order ${orderNumber} created for ${service.name} (${formatCurrency(order.totalAmount)}).`
    );
    const receiptNumber = `RCP-${db.receiptSeq}`;
    db.receiptSeq += 1;
    const payment = {
      id: makeId("pay"),
      receiptNumber,
      orderId: order.id,
      orderNumber: order.orderNumber,
      customerId: customer.id,
      customerName: customer.name,
      customerEmail: customer.email,
      amount: order.totalAmount,
      currency: "USD",
      method: input.paymentMethod,
      status: settleNow ? "succeeded" : "pending",
      referenceCode: settleNow ? `TXN-${Math.random().toString(36).slice(2, 8).toUpperCase()}` : `INV-${orderNumber}`,
      notes: settleNow ? "Paid immediately during checkout." : hasCustomPrice ? "Custom price proposal pending review." : "Pending payment settlement.",
      createdAt: now
    };
    if (settleNow) {
      appendTimeline(
        order,
        "system",
        "PRGZ SOLVEY Billing",
        `Payment of ${formatCurrency(order.totalAmount)} succeeded via ${input.paymentMethod.replace("_", " ").toUpperCase()}. Receipt ${receiptNumber} generated.`
      );
    }
    db.orders.unshift(order);
    db.payments.unshift(payment);
    recalculateCustomerStats(db, customer.id);
    const automationLogs = [];
    const confirmedLogs = await dispatchAutomationsForEvent(db, order, "order_confirmed");
    automationLogs.push(...confirmedLogs);
    if (settleNow) {
      const paidLogs = await dispatchAutomationsForEvent(db, order, "payment_successful");
      automationLogs.push(...paidLogs);
    }
    saveDb(db);
    res.status(201).json({
      order,
      payment,
      automationLogs,
      token: issuedToken,
      user: issuedToken ? {
        role: "customer",
        id: customer.id,
        name: customer.name,
        email: customer.email,
        phone: customer.phone,
        company: customer.company
      } : void 0
    });
  });
  app.post("/api/public/orders/:id/pay", optionalAuth, async (req, res) => {
    const parsed = payOrderSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({ error: "Invalid payment payload." });
      return;
    }
    const db = loadDb();
    const order = db.orders.find((o) => o.id === req.params.id);
    if (!order) {
      res.status(404).json({ error: "Order not found." });
      return;
    }
    const isOwner = req.user?.role === "customer" && req.user.sub === order.customerId;
    const isAdminUser = req.user?.role === "admin";
    const emailMatches = parsed.data.email && parsed.data.email.toLowerCase() === order.customerEmail.toLowerCase();
    if (!isOwner && !isAdminUser && !emailMatches) {
      res.status(403).json({ error: "Verify your order email or sign in to complete payment." });
      return;
    }
    if (order.paymentStatus === "succeeded") {
      const existingPayment = db.payments.find((p) => p.orderId === order.id && p.status === "succeeded");
      res.json({ order, payment: existingPayment, automationLogs: [] });
      return;
    }
    const method = parsed.data.method ?? order.paymentMethod;
    order.paymentMethod = method;
    order.paymentStatus = "succeeded";
    if (order.status === "confirmed") {
      order.status = "paid";
      order.progress = STATUS_PROGRESS_MAP.paid;
    }
    let payment = db.payments.find((p) => p.orderId === order.id && p.status === "pending");
    const refCode = parsed.data.referenceCode || `TXN-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
    if (payment) {
      payment.status = "succeeded";
      payment.method = method;
      payment.referenceCode = refCode;
      payment.notes = "Payment confirmed and verified.";
      payment.createdAt = (/* @__PURE__ */ new Date()).toISOString();
    } else {
      const receiptNumber = `RCP-${db.receiptSeq}`;
      db.receiptSeq += 1;
      payment = {
        id: makeId("pay"),
        receiptNumber,
        orderId: order.id,
        orderNumber: order.orderNumber,
        customerId: order.customerId,
        customerName: order.customerName,
        customerEmail: order.customerEmail,
        amount: order.totalAmount,
        currency: "USD",
        method,
        status: "succeeded",
        referenceCode: refCode,
        notes: "Payment confirmed and verified.",
        createdAt: (/* @__PURE__ */ new Date()).toISOString()
      };
      db.payments.unshift(payment);
    }
    appendTimeline(
      order,
      "system",
      "PRGZ SOLVEY Billing",
      `Payment of ${formatCurrency(order.totalAmount)} succeeded (${refCode}). Receipt ${payment.receiptNumber} issued.`
    );
    recalculateCustomerStats(db, order.customerId);
    const automationLogs = await dispatchAutomationsForEvent(db, order, "payment_successful");
    saveDb(db);
    res.json({ order, payment, automationLogs });
  });
  app.post("/api/public/orders/lookup", (req, res) => {
    const parsed = orderLookupSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Enter both a valid order number and email address." });
      return;
    }
    const db = loadDb();
    const order = db.orders.find(
      (o) => o.orderNumber.toLowerCase() === parsed.data.orderNumber.toLowerCase() && o.customerEmail.toLowerCase() === parsed.data.email.toLowerCase()
    );
    if (!order) {
      res.status(404).json({ error: "No matching order found for that order number and email." });
      return;
    }
    const payments = db.payments.filter((p) => p.orderId === order.id);
    const automationLogs = db.automationLogs.filter((l) => l.orderId === order.id);
    res.json({ order, payments, automationLogs });
  });
  app.post("/api/auth/register", (req, res) => {
    const parsed = registerSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || "Invalid registration data." });
      return;
    }
    const db = loadDb();
    const emailNorm = parsed.data.email.toLowerCase();
    let customer = db.customers.find((c) => c.email.toLowerCase() === emailNorm);
    if (customer && customer.passwordHash) {
      res.status(409).json({ error: "An account with this email already exists. Please sign in." });
      return;
    }
    const passwordHash = hashPassword(parsed.data.password);
    if (customer) {
      customer.name = parsed.data.name;
      customer.phone = parsed.data.phone;
      if (parsed.data.company) customer.company = parsed.data.company;
      if (parsed.data.country) customer.country = parsed.data.country;
      customer.passwordHash = passwordHash;
      customer.hasAccount = true;
      customer.lastActiveAt = (/* @__PURE__ */ new Date()).toISOString();
    } else {
      customer = {
        id: makeId("cust"),
        name: parsed.data.name,
        email: emailNorm,
        phone: parsed.data.phone,
        company: parsed.data.company || "",
        country: parsed.data.country || "",
        notes: "",
        totalOrders: 0,
        totalSpent: 0,
        hasAccount: true,
        passwordHash,
        createdAt: (/* @__PURE__ */ new Date()).toISOString(),
        lastActiveAt: (/* @__PURE__ */ new Date()).toISOString()
      };
      db.customers.unshift(customer);
    }
    saveDb(db);
    const token = signToken({
      sub: customer.id,
      role: "customer",
      email: customer.email,
      name: customer.name
    });
    res.status(201).json({
      token,
      user: {
        role: "customer",
        id: customer.id,
        name: customer.name,
        email: customer.email,
        phone: customer.phone,
        company: customer.company
      }
    });
  });
  app.post("/api/auth/login", (req, res) => {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Enter a valid email and password." });
      return;
    }
    const db = loadDb();
    const customer = db.customers.find(
      (c) => c.email.toLowerCase() === parsed.data.email.toLowerCase()
    );
    if (!customer || !customer.passwordHash || !verifyPassword(parsed.data.password, customer.passwordHash)) {
      res.status(401).json({ error: "Invalid email or password." });
      return;
    }
    customer.lastActiveAt = (/* @__PURE__ */ new Date()).toISOString();
    saveDb(db);
    const token = signToken({
      sub: customer.id,
      role: "customer",
      email: customer.email,
      name: customer.name
    });
    res.json({
      token,
      user: {
        role: "customer",
        id: customer.id,
        name: customer.name,
        email: customer.email,
        phone: customer.phone,
        company: customer.company
      }
    });
  });
  app.get("/api/auth/me", requireAuth, (req, res) => {
    const user = req.user;
    if (user.role === "admin") {
      const db2 = loadDb();
      res.json({
        user: {
          role: "admin",
          id: "admin",
          name: db2.adminName,
          email: db2.adminEmail
        }
      });
      return;
    }
    const db = loadDb();
    const customer = db.customers.find((c) => c.id === user.sub);
    if (!customer) {
      res.status(404).json({ error: "Account not found." });
      return;
    }
    res.json({
      user: {
        role: "customer",
        id: customer.id,
        name: customer.name,
        email: customer.email,
        phone: customer.phone,
        company: customer.company
      }
    });
  });
  app.get("/api/customer/dashboard", requireAuth, (req, res) => {
    if (req.user?.role !== "customer") {
      res.status(403).json({ error: "Customer account required." });
      return;
    }
    const db = loadDb();
    const customer = db.customers.find((c) => c.id === req.user.sub);
    if (!customer) {
      res.status(404).json({ error: "Customer profile not found." });
      return;
    }
    const orders = db.orders.filter((o) => o.customerId === customer.id);
    const payments = db.payments.filter((p) => p.customerId === customer.id);
    const automationLogs = db.automationLogs.filter((l) => l.customerId === customer.id);
    res.json({
      customer: toPublicCustomer(customer),
      orders,
      payments,
      automationLogs
    });
  });
  app.post("/api/customer/orders/:id/message", requireAuth, (req, res) => {
    const message = typeof req.body?.message === "string" ? req.body.message.trim() : "";
    if (message.length < 2 || message.length > 800) {
      res.status(400).json({ error: "Message must be between 2 and 800 characters." });
      return;
    }
    const db = loadDb();
    const order = db.orders.find((o) => o.id === req.params.id);
    if (!order || order.customerId !== req.user?.sub) {
      res.status(404).json({ error: "Order not found." });
      return;
    }
    appendTimeline(order, "client", order.customerName, message);
    saveDb(db);
    res.json({ order });
  });
  app.post("/api/customer/orders/:id/approve", requireAuth, (req, res) => {
    const db = loadDb();
    const order = db.orders.find((o) => o.id === req.params.id);
    if (!order || order.customerId !== req.user?.sub) {
      res.status(404).json({ error: "Order not found." });
      return;
    }
    if (order.status !== "ready") {
      res.status(400).json({ error: "Only orders marked Ready can be approved as Delivered." });
      return;
    }
    order.status = "delivered";
    order.progress = 100;
    appendTimeline(order, "client", order.customerName, "Approved final deliverable and completed order.");
    saveDb(db);
    res.json({ order });
  });
  app.get("/api/admin/status", (_req, res) => {
    const db = loadDb();
    const envPasscodeSet = Boolean(getEnvAdminPasscode());
    const claimed = Boolean(db.adminCredentialHash);
    res.json({
      configuredViaEnv: envPasscodeSet,
      claimed,
      needsFirstRunSetup: !envPasscodeSet && !claimed
    });
  });
  app.post("/api/admin/claim", (req, res) => {
    const db = loadDb();
    if (getEnvAdminPasscode()) {
      res.status(409).json({
        error: "ADMIN_PASSCODE is already configured via environment variables."
      });
      return;
    }
    if (db.adminCredentialHash) {
      res.status(409).json({
        error: "Admin password has already been claimed. Please sign in."
      });
      return;
    }
    const parsed = adminPasswordSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || "Invalid password." });
      return;
    }
    db.adminCredentialHash = hashPassword(parsed.data.password);
    saveDb(db);
    const token = signToken({
      sub: "admin",
      role: "admin",
      email: db.adminEmail,
      name: db.adminName
    });
    res.status(201).json({
      token,
      user: {
        role: "admin",
        id: "admin",
        name: db.adminName,
        email: db.adminEmail
      }
    });
  });
  app.post("/api/admin/login", (req, res) => {
    const parsed = adminPasswordSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Enter your admin password." });
      return;
    }
    const db = loadDb();
    const envPasscode = getEnvAdminPasscode();
    let valid = false;
    if (envPasscode) {
      valid = safeCompareStrings(parsed.data.password, envPasscode);
    } else if (db.adminCredentialHash) {
      valid = verifyPassword(parsed.data.password, db.adminCredentialHash);
    } else {
      res.status(409).json({
        error: "No admin password is set yet. Use the first-run setup form to claim it."
      });
      return;
    }
    if (!valid) {
      res.status(401).json({ error: "Incorrect admin password." });
      return;
    }
    const token = signToken({
      sub: "admin",
      role: "admin",
      email: db.adminEmail,
      name: db.adminName
    });
    res.json({
      token,
      user: {
        role: "admin",
        id: "admin",
        name: db.adminName,
        email: db.adminEmail
      }
    });
  });
  app.get("/api/admin/dashboard", requireAdmin, (_req, res) => {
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
      automationConfig: getAutomationConfigStatus()
    });
  });
  app.patch("/api/admin/orders/:id", requireAdmin, async (req, res) => {
    const parsed = updateOrderSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || "Invalid order update." });
      return;
    }
    const db = loadDb();
    const order = db.orders.find((o) => o.id === req.params.id);
    if (!order) {
      res.status(404).json({ error: "Order not found." });
      return;
    }
    const input = parsed.data;
    if (input.deliverableUrl !== void 0 && !isValidHttpUrl(input.deliverableUrl)) {
      res.status(400).json({ error: "Deliverable URL must start with https:// or http://." });
      return;
    }
    const previousStatus = order.status;
    const previousPaymentStatus = order.paymentStatus;
    if (input.deliverableUrl !== void 0) {
      order.deliverableUrl = input.deliverableUrl;
    }
    if (typeof input.totalAmount === "number" && input.totalAmount !== order.totalAmount) {
      const prevAmt = order.totalAmount;
      order.subtotal = input.totalAmount;
      order.discount = 0;
      order.totalAmount = Math.round(input.totalAmount * 100) / 100;
      order.pricingMode = "custom";
      const pendingPayment = db.payments.find(
        (p) => p.orderId === order.id && p.status === "pending"
      );
      if (pendingPayment) {
        pendingPayment.amount = order.totalAmount;
      }
      appendTimeline(
        order,
        "agency",
        "PRGZ SOLVEY Admin",
        `Order price updated from ${formatCurrency(prevAmt)} to ${formatCurrency(order.totalAmount)}.`
      );
    }
    let paymentTransitionedToSucceeded = false;
    if (input.paymentStatus && input.paymentStatus !== previousPaymentStatus) {
      order.paymentStatus = input.paymentStatus;
      if (input.paymentStatus === "succeeded") {
        paymentTransitionedToSucceeded = true;
        let payment = db.payments.find((p) => p.orderId === order.id && p.status === "pending");
        if (payment) {
          payment.status = "succeeded";
          payment.referenceCode = `TXN-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
          payment.notes = "Marked paid by Admin.";
        } else {
          const receiptNumber = `RCP-${db.receiptSeq}`;
          db.receiptSeq += 1;
          payment = {
            id: makeId("pay"),
            receiptNumber,
            orderId: order.id,
            orderNumber: order.orderNumber,
            customerId: order.customerId,
            customerName: order.customerName,
            customerEmail: order.customerEmail,
            amount: order.totalAmount,
            currency: "USD",
            method: order.paymentMethod,
            status: "succeeded",
            referenceCode: `TXN-${Math.random().toString(36).slice(2, 8).toUpperCase()}`,
            notes: "Recorded by Admin.",
            createdAt: (/* @__PURE__ */ new Date()).toISOString()
          };
          db.payments.unshift(payment);
        }
        appendTimeline(
          order,
          "system",
          "PRGZ SOLVEY Billing",
          `Payment marked Succeeded (${formatCurrency(order.totalAmount)}). Receipt ${payment.receiptNumber}.`
        );
      } else if (input.paymentStatus === "refunded") {
        const payment = db.payments.find((p) => p.orderId === order.id && p.status === "succeeded");
        if (payment) payment.status = "refunded";
        appendTimeline(order, "agency", "PRGZ SOLVEY Admin", "Payment status updated to Refunded.");
      }
    }
    if (input.status && input.status !== previousStatus) {
      order.status = input.status;
      order.progress = STATUS_PROGRESS_MAP[input.status];
      appendTimeline(
        order,
        "agency",
        "PRGZ SOLVEY Admin",
        `Order stage moved to ${ORDER_STATUS_LABELS[input.status]}.`
      );
    }
    if (input.note) {
      appendTimeline(order, "agency", "PRGZ SOLVEY Team", input.note);
    }
    order.updatedAt = (/* @__PURE__ */ new Date()).toISOString();
    recalculateCustomerStats(db, order.customerId);
    const triggeredLogs = [];
    if (input.notifyCustomer) {
      const events = getAutomationEventsForStatusChange(
        previousStatus,
        order.status,
        paymentTransitionedToSucceeded
      );
      for (const evt of events) {
        const logs = await dispatchAutomationsForEvent(db, order, evt);
        triggeredLogs.push(...logs);
      }
    }
    saveDb(db);
    res.json({ order, triggeredLogs });
  });
  app.post("/api/admin/orders/:id/notify", requireAdmin, async (req, res) => {
    const schema = z.object({
      event: z.enum(["order_confirmed", "payment_successful", "order_ready"]),
      channels: z.array(z.enum(["whatsapp", "email"])).min(1).max(2)
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Select a valid event and channel." });
      return;
    }
    const db = loadDb();
    const order = db.orders.find((o) => o.id === req.params.id);
    if (!order) {
      res.status(404).json({ error: "Order not found." });
      return;
    }
    const logs = await dispatchAutomationsForEvent(
      db,
      order,
      parsed.data.event,
      { channels: parsed.data.channels, ignoreOptIn: true }
    );
    appendTimeline(
      order,
      "system",
      "PRGZ SOLVEY Automation",
      `Manual ${parsed.data.event.replace("_", " ")} dispatch triggered via ${parsed.data.channels.join(" & ")}.`
    );
    saveDb(db);
    res.json({ order, logs });
  });
  app.patch("/api/admin/customers/:id", requireAdmin, (req, res) => {
    const parsed = updateCustomerSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || "Invalid customer update." });
      return;
    }
    const db = loadDb();
    const customer = db.customers.find((c) => c.id === req.params.id);
    if (!customer) {
      res.status(404).json({ error: "Customer not found." });
      return;
    }
    if (parsed.data.name !== void 0) customer.name = parsed.data.name;
    if (parsed.data.phone !== void 0) customer.phone = parsed.data.phone;
    if (parsed.data.company !== void 0) customer.company = parsed.data.company;
    if (parsed.data.country !== void 0) customer.country = parsed.data.country;
    if (parsed.data.notes !== void 0) customer.notes = parsed.data.notes;
    saveDb(db);
    res.json({ customer: toPublicCustomer(customer) });
  });
  app.post("/api/admin/services", requireAdmin, (req, res) => {
    const parsed = servicePayloadSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || "Invalid service package." });
      return;
    }
    const db = loadDb();
    const service = {
      id: makeId("srv"),
      ...parsed.data
    };
    db.services.push(service);
    saveDb(db);
    res.status(201).json({ service });
  });
  app.patch("/api/admin/services/:id", requireAdmin, (req, res) => {
    const parsed = servicePayloadSchema.partial().safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || "Invalid service update." });
      return;
    }
    const db = loadDb();
    const service = db.services.find((s) => s.id === req.params.id);
    if (!service) {
      res.status(404).json({ error: "Service package not found." });
      return;
    }
    Object.assign(service, parsed.data);
    saveDb(db);
    res.json({ service });
  });
  app.delete("/api/admin/services/:id", requireAdmin, (req, res) => {
    const db = loadDb();
    const idx = db.services.findIndex((s) => s.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: "Service not found." });
      return;
    }
    db.services.splice(idx, 1);
    saveDb(db);
    res.json({ deleted: true });
  });
  app.patch("/api/admin/templates/:id", requireAdmin, (req, res) => {
    const parsed = updateTemplateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || "Invalid template update." });
      return;
    }
    const db = loadDb();
    const template = db.templates.find((t) => t.id === req.params.id);
    if (!template) {
      res.status(404).json({ error: "Template not found." });
      return;
    }
    template.subject = parsed.data.subject;
    template.body = parsed.data.body;
    template.enabled = parsed.data.enabled;
    template.updatedAt = (/* @__PURE__ */ new Date()).toISOString();
    saveDb(db);
    res.json({ template });
  });
  app.patch("/api/admin/inquiries/:id", requireAdmin, (req, res) => {
    const schema = z.object({
      status: z.enum(["new", "contacted", "converted", "archived"])
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Invalid inquiry status." });
      return;
    }
    const db = loadDb();
    const inquiry = db.inquiries.find((i) => i.id === req.params.id);
    if (!inquiry) {
      res.status(404).json({ error: "Inquiry not found." });
      return;
    }
    inquiry.status = parsed.data.status;
    saveDb(db);
    res.json({ inquiry });
  });
  app.use("/api/*", (_req, res) => {
    res.status(404).json({ error: "API endpoint not found." });
  });
  const isProd = process.env.NODE_ENV === "production";
  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa"
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path2.resolve(process.cwd(), "dist");
    app.use(express.static(distDir));
    app.get("*", (_req, res) => {
      const indexHtml = path2.join(distDir, "index.html");
      if (fs2.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send("Build output not found.");
      }
    });
  }
  app.listen(PORT, "0.0.0.0", () => {
    console.log(`PRGZ SOLVEY server running on http://localhost:${PORT}`);
  });
}
startServer().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});

import type {
  AutomationChannel,
  AutomationEvent,
  AutomationLog,
  OrderRecord,
} from '../src/shared/types';
import {
  buildWhatsAppLink,
  formatCurrency,
  formatDateShort,
  normalizePhoneForWhatsApp,
  renderTemplateMessage,
} from '../src/utils/agencyLogic';
import { makeId, type DatabaseSchema } from './db';

export function getAutomationConfigStatus(): {
  whatsappLive: boolean;
  emailLive: boolean;
  emailFrom: string;
} {
  const whatsappLive = Boolean(
    process.env.WHATSAPP_API_TOKEN?.trim() &&
      process.env.WHATSAPP_PHONE_NUMBER_ID?.trim()
  );
  const emailLive = Boolean(process.env.RESEND_API_KEY?.trim());
  const emailFrom = process.env.EMAIL_FROM?.trim() || 'orders@prgzsolvey.agency';
  return { whatsappLive, emailLive, emailFrom };
}

async function sendWhatsAppCloudMessage(
  phone: string,
  text: string
): Promise<{ ok: boolean; error?: string }> {
  const token = process.env.WHATSAPP_API_TOKEN?.trim();
  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID?.trim();
  const normalizedPhone = normalizePhoneForWhatsApp(phone);
  if (!token || !phoneNumberId || !normalizedPhone) {
    return { ok: false, error: 'Missing WhatsApp Cloud API credentials or valid phone.' };
  }
  const endpoint = `https://graph.facebook.com/v20.0/${encodeURIComponent(phoneNumberId)}/messages`;
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      messaging_product: 'whatsapp',
      to: normalizedPhone,
      type: 'text',
      text: { body: text },
    }),
  });
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    return { ok: false, error: `WhatsApp API error (${res.status}): ${body.slice(0, 160)}` };
  }
  return { ok: true };
}

async function sendResendEmail(
  to: string,
  subject: string,
  text: string
): Promise<{ ok: boolean; error?: string }> {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  const from = process.env.EMAIL_FROM?.trim() || 'orders@prgzsolvey.agency';
  if (!apiKey) {
    return { ok: false, error: 'Missing Resend API key.' };
  }
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from,
      to: [to],
      subject,
      text,
    }),
  });
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    return { ok: false, error: `Email API error (${res.status}): ${body.slice(0, 160)}` };
  }
  return { ok: true };
}

export async function dispatchAutomationsForEvent(
  db: DatabaseSchema,
  order: OrderRecord,
  event: AutomationEvent,
  options?: { channels?: AutomationChannel[]; ignoreOptIn?: boolean }
): Promise<AutomationLog[]> {
  const createdLogs: AutomationLog[] = [];
  const config = getAutomationConfigStatus();
  const channels = options?.channels ?? ['whatsapp', 'email'];

  const variables = {
    customerName: order.customerName,
    orderNumber: order.orderNumber,
    serviceName: order.serviceName,
    projectTitle: order.projectTitle,
    amount: formatCurrency(order.totalAmount),
    dueDate: formatDateShort(order.dueDate),
    deliverableUrl: order.deliverableUrl || 'Available inside your Client Portal',
  };

  for (const channel of channels) {
    if (!options?.ignoreOptIn) {
      if (channel === 'whatsapp' && !order.whatsappOptIn) continue;
      if (channel === 'email' && !order.emailOptIn) continue;
    }

    const template = db.templates.find(
      (t) => t.event === event && t.channel === channel && t.enabled
    );
    if (!template) continue;

    const subject = renderTemplateMessage(template.subject, variables);
    const body = renderTemplateMessage(template.body, variables);
    const recipient = channel === 'whatsapp' ? order.customerPhone : order.customerEmail;

    let deliveryMode: 'live' | 'sandbox_ready' = 'sandbox_ready';
    let status: 'sent' | 'queued' | 'failed' = 'sent';
    let errorMessage: string | undefined;

    if (channel === 'whatsapp' && config.whatsappLive) {
      deliveryMode = 'live';
      const result = await sendWhatsAppCloudMessage(order.customerPhone, body).catch((e) => ({
        ok: false,
        error: e instanceof Error ? e.message : 'Network error',
      }));
      if (!result.ok) {
        status = 'failed';
        errorMessage = result.error;
      }
    } else if (channel === 'email' && config.emailLive) {
      deliveryMode = 'live';
      const result = await sendResendEmail(order.customerEmail, subject, body).catch((e) => ({
        ok: false,
        error: e instanceof Error ? e.message : 'Network error',
      }));
      if (!result.ok) {
        status = 'failed';
        errorMessage = result.error;
      }
    }

    const logEntry: AutomationLog = {
      id: makeId('log'),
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
      whatsappLaunchUrl:
        channel === 'whatsapp' ? buildWhatsAppLink(order.customerPhone, body) : undefined,
      errorMessage,
      createdAt: new Date().toISOString(),
    };

    db.automationLogs.unshift(logEntry);
    createdLogs.push(logEntry);
  }

  // Bound automation logs cleanly to latest 300 entries
  if (db.automationLogs.length > 300) {
    db.automationLogs = db.automationLogs.slice(0, 300);
  }

  return createdLogs;
}

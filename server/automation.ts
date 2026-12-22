import fs from 'node:fs';
import path from 'node:path';
import type {
  AutomationChannel,
  AutomationEvent,
  AutomationLog,
  EmailProviderStatus,
  OrderRecord,
} from '../src/shared/types';
import {
  buildWhatsAppLink,
  formatCurrency,
  formatDateShort,
  isValidSenderEmail,
  normalizePhoneForWhatsApp,
  renderTemplateMessage,
} from '../src/utils/agencyLogic';
import { makeId, type DatabaseSchema } from './db';

const DEFAULT_FALLBACK_FROM = 'orders@prgzsolvey.agency';

export interface EmailSendResult {
  ok: boolean;
  mode: 'live' | 'mock' | 'unconfigured';
  status?: number;
  providerId?: string;
  error?: string;
}

export function getEmailProviderStatus(): EmailProviderStatus {
  const apiKeySet = Boolean(process.env.RESEND_API_KEY?.trim());
  const rawFrom = process.env.EMAIL_FROM?.trim() || '';
  const emailFromConfigured = Boolean(rawFrom);
  const emailFrom = rawFrom || DEFAULT_FALLBACK_FROM;
  const emailFromValid = isValidSenderEmail(emailFrom);
  const usingDefaultFrom = !emailFromConfigured;
  const mockMode = Boolean(process.env.PRGZ_MOCK_EMAIL_FILE?.trim());

  const setupInstructions: string[] = [];
  if (!apiKeySet) {
    setupInstructions.push(
      'Create an API key in Resend (https://resend.com/api-keys) and set RESEND_API_KEY in your server environment secrets.'
    );
  }
  if (!emailFromConfigured) {
    setupInstructions.push(
      `Set EMAIL_FROM to a sender address on your verified Resend domain (currently falling back to "${DEFAULT_FALLBACK_FROM}", which Resend will reject unless that domain is verified).`
    );
  } else if (!emailFromValid) {
    setupInstructions.push(
      'Fix EMAIL_FROM format. Use either "noreply@yourdomain.com" or "PRGZ SOLVEY <noreply@yourdomain.com>".'
    );
  } else {
    setupInstructions.push(
      'Ensure the domain used in EMAIL_FROM is verified in Resend (SPF & DKIM DNS records active).'
    );
  }
  if (mockMode) {
    setupInstructions.push(
      'Mock email capture mode is active (PRGZ_MOCK_EMAIL_FILE is set). No live emails are being transmitted.'
    );
  }

  const configured = apiKeySet && emailFromConfigured && emailFromValid;

  return {
    configured,
    apiKeySet,
    emailFrom,
    emailFromConfigured,
    emailFromValid,
    usingDefaultFrom,
    mockMode,
    setupInstructions: configured && !mockMode ? [] : setupInstructions,
  };
}

export function getAutomationConfigStatus(): {
  whatsappLive: boolean;
  emailLive: boolean;
  emailFrom: string;
  emailStatus: EmailProviderStatus;
} {
  const whatsappLive = Boolean(
    process.env.WHATSAPP_API_TOKEN?.trim() &&
      process.env.WHATSAPP_PHONE_NUMBER_ID?.trim()
  );
  const emailStatus = getEmailProviderStatus();
  return {
    whatsappLive,
    emailLive: emailStatus.configured || emailStatus.mockMode,
    emailFrom: emailStatus.emailFrom,
    emailStatus,
  };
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

export async function sendResendEmail(
  to: string,
  subject: string,
  text: string
): Promise<EmailSendResult> {
  const mockFile = process.env.PRGZ_MOCK_EMAIL_FILE?.trim();
  const status = getEmailProviderStatus();

  // Optional isolated test capture mode (never active unless PRGZ_MOCK_EMAIL_FILE is explicitly set)
  if (mockFile) {
    try {
      const resolved = path.resolve(mockFile);
      const dir = path.dirname(resolved);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      const record = {
        id: makeId('mockmail'),
        from: status.emailFrom,
        to,
        subject,
        text,
        createdAt: new Date().toISOString(),
      };
      fs.appendFileSync(resolved, JSON.stringify(record) + '\n', 'utf8');
      return { ok: true, mode: 'mock', status: 200, providerId: record.id };
    } catch (err) {
      return {
        ok: false,
        mode: 'mock',
        error: err instanceof Error ? err.message : 'Unable to write mock email capture.',
      };
    }
  }

  const apiKey = process.env.RESEND_API_KEY?.trim();
  if (!apiKey) {
    return {
      ok: false,
      mode: 'unconfigured',
      error: 'RESEND_API_KEY is not configured on the server.',
    };
  }
  if (!status.emailFromConfigured) {
    return {
      ok: false,
      mode: 'unconfigured',
      error: 'EMAIL_FROM is not configured. Set EMAIL_FROM to a verified Resend sender address.',
    };
  }
  if (!status.emailFromValid) {
    return {
      ok: false,
      mode: 'unconfigured',
      error: `EMAIL_FROM ("${status.emailFrom}") is not a valid sender address format.`,
    };
  }

  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: status.emailFrom,
        to: [to],
        subject,
        text,
      }),
    });

    const rawText = await res.text().catch(() => '');
    let parsed: Record<string, unknown> | null = null;
    try {
      parsed = rawText ? (JSON.parse(rawText) as Record<string, unknown>) : null;
    } catch {
      parsed = null;
    }

    if (!res.ok) {
      const apiMsg =
        (parsed && typeof parsed.message === 'string' && parsed.message) ||
        (parsed && typeof parsed.name === 'string' && parsed.name) ||
        rawText.slice(0, 200) ||
        `HTTP ${res.status}`;
      return {
        ok: false,
        mode: 'live',
        status: res.status,
        error: `Resend rejected email (${res.status}): ${apiMsg}`,
      };
    }

    const providerId =
      parsed && typeof parsed.id === 'string' ? parsed.id : undefined;
    return {
      ok: true,
      mode: 'live',
      status: res.status,
      providerId,
    };
  } catch (err) {
    return {
      ok: false,
      mode: 'live',
      error: `Network error calling Resend: ${err instanceof Error ? err.message : 'Unknown error'}`,
    };
  }
}

export async function sendVerificationEmail(params: {
  to: string;
  name: string;
  verifyUrl: string;
  expiresHours: number;
}): Promise<EmailSendResult> {
  const subject = 'PRGZ SOLVEY · Verify your email address';
  const text = [
    `Hello ${params.name},`,
    '',
    'Thank you for creating your PRGZ SOLVEY Client Portal account.',
    'Please verify your email address using the single-use link below:',
    '',
    params.verifyUrl,
    '',
    `This verification link expires in ${params.expiresHours} hours and can only be used once.`,
    'For your security, we never send passwords by email.',
    '',
    'If you did not create this account, you can safely ignore this message.',
    '',
    'PRGZ SOLVEY Team',
  ].join('\n');
  return sendResendEmail(params.to, subject, text);
}

export async function sendPasswordResetEmail(params: {
  to: string;
  name: string;
  resetUrl: string;
  expiresMinutes: number;
}): Promise<EmailSendResult> {
  const subject = 'PRGZ SOLVEY · Reset your password';
  const text = [
    `Hello ${params.name},`,
    '',
    'We received a request to reset the password for your PRGZ SOLVEY Client Portal account.',
    'Use the single-use link below to choose a new password:',
    '',
    params.resetUrl,
    '',
    `This link expires in ${params.expiresMinutes} minutes and can only be used once.`,
    'For your security, we never send passwords by email.',
    '',
    'If you did not request a password reset, you can safely ignore this email. Your password will remain unchanged.',
    '',
    'PRGZ SOLVEY Team',
  ].join('\n');
  return sendResendEmail(params.to, subject, text);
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

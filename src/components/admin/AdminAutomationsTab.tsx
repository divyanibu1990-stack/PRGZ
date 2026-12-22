import { useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  Mail,
  MessageCircle,
  RefreshCw,
  Save,
  Send,
} from 'lucide-react';
import type {
  AutomationLog,
  AutomationTemplate,
  EmailProviderStatus,
} from '../../shared/types';
import { formatDateTime } from '../../utils/agencyLogic';
import { ApiError, apiFetch } from '../../utils/api';

interface AdminAutomationsTabProps {
  templates: AutomationTemplate[];
  logs: AutomationLog[];
  config: {
    whatsappLive: boolean;
    emailLive: boolean;
    emailFrom: string;
    emailStatus?: EmailProviderStatus;
  };
  onTemplateUpdated: (tpl: AutomationTemplate) => void;
  onEmailStatusRefreshed?: (status: EmailProviderStatus) => void;
}

export function AdminAutomationsTab({
  templates,
  logs,
  config,
  onTemplateUpdated,
  onEmailStatusRefreshed,
}: AdminAutomationsTabProps) {
  const [channelFilter, setChannelFilter] = useState<'all' | 'whatsapp' | 'email'>('all');
  const [editingId, setEditingId] = useState<string | null>(templates[0]?.id || null);
  const [draft, setDraft] = useState<{ subject: string; body: string; enabled: boolean }>({
    subject: templates[0]?.subject || '',
    body: templates[0]?.body || '',
    enabled: templates[0]?.enabled ?? true,
  });
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  const [emailStatus, setEmailStatus] = useState<EmailProviderStatus | null>(
    config.emailStatus || null
  );
  const [checkingEmail, setCheckingEmail] = useState(false);
  const [testRecipient, setTestRecipient] = useState('');
  const [sendingTest, setSendingTest] = useState(false);
  const [testResult, setTestResult] = useState<{
    ok: boolean;
    message: string;
    mode?: string;
    providerId?: string;
  } | null>(null);

  const activeEmailStatus = emailStatus || config.emailStatus || null;

  const selectTemplate = (tpl: AutomationTemplate) => {
    setEditingId(tpl.id);
    setDraft({ subject: tpl.subject, body: tpl.body, enabled: tpl.enabled });
    setNotice('');
    setError('');
  };

  const activeTemplate = templates.find((t) => t.id === editingId) || templates[0];

  async function handleSaveTemplate() {
    if (!activeTemplate) return;
    setSaving(true);
    setNotice('');
    setError('');
    try {
      const res = await apiFetch<{ template: AutomationTemplate }>(
        `/api/admin/templates/${activeTemplate.id}`,
        {
          method: 'PATCH',
          body: JSON.stringify(draft),
        }
      );
      onTemplateUpdated(res.template);
      setNotice(`Saved "${res.template.name}". Future order events will use this template.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save template.');
    } finally {
      setSaving(false);
    }
  }

  async function handleRefreshEmailStatus() {
    setCheckingEmail(true);
    try {
      const res = await apiFetch<{ status: EmailProviderStatus }>('/api/admin/email/status');
      setEmailStatus(res.status);
      onEmailStatusRefreshed?.(res.status);
    } catch {
      // Leave current display intact on transient errors
    } finally {
      setCheckingEmail(false);
    }
  }

  async function handleSendTestEmail(e: FormEvent) {
    e.preventDefault();
    const to = testRecipient.trim();
    if (!to) return;
    setSendingTest(true);
    setTestResult(null);
    try {
      const res = await apiFetch<{
        ok: boolean;
        mode: string;
        providerId?: string;
        message: string;
        providerStatus: EmailProviderStatus;
      }>('/api/admin/email/test', {
        method: 'POST',
        body: JSON.stringify({ to }),
      });
      setEmailStatus(res.providerStatus);
      onEmailStatusRefreshed?.(res.providerStatus);
      setTestResult({
        ok: true,
        mode: res.mode,
        providerId: res.providerId,
        message: res.message,
      });
    } catch (err) {
      if (err instanceof ApiError && err.data?.providerStatus) {
        const nextStatus = err.data.providerStatus as EmailProviderStatus;
        setEmailStatus(nextStatus);
        onEmailStatusRefreshed?.(nextStatus);
      }
      setTestResult({
        ok: false,
        message: err instanceof Error ? err.message : 'Test email failed.',
      });
    } finally {
      setSendingTest(false);
    }
  }

  const filteredLogs =
    channelFilter === 'all'
      ? logs
      : logs.filter((l) => l.channel === channelFilter);

  const emailBadgeText = activeEmailStatus?.mockMode
    ? 'Mock Capture Mode'
    : activeEmailStatus?.configured
    ? 'Resend Configured'
    : 'Setup Required';
  const emailBadgeColor = activeEmailStatus?.mockMode
    ? 'text-[#fbbf24]'
    : activeEmailStatus?.configured
    ? 'text-[#34d399]'
    : 'text-[#f87171]';

  return (
    <div className="space-y-8">
      {/* Integration Status Summary */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-5 rounded-xl border border-[rgba(148,163,184,0.14)] bg-[#0e121c] p-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <MessageCircle className="w-5 h-5 text-[#9b6bff]" />
                <h3 className="text-sm font-semibold text-[#f4f6fb]">WhatsApp Cloud API</h3>
              </div>
              <span className={`text-xs font-medium ${config.whatsappLive ? 'text-[#34d399]' : 'text-[#93c5fd]'}`}>
                {config.whatsappLive ? 'Live API Connected' : 'Preview + Direct wa.me Links'}
              </span>
            </div>
            <p className="mt-2.5 text-xs leading-relaxed text-[#98a2b8]">
              Set <span className="font-mono text-[#d8def0]">WHATSAPP_API_TOKEN</span> and{' '}
              <span className="font-mono text-[#d8def0]">WHATSAPP_PHONE_NUMBER_ID</span> in server
              environment secrets for direct background sending. Every message also provides an instant
              one-click WhatsApp launch link below.
            </p>
          </div>
          <p className="mt-4 text-[11px] text-[#7c87a0]">
            Verification and password reset links are sent exclusively by email — never via WhatsApp.
          </p>
        </div>

        <div className="lg:col-span-7 rounded-xl border border-[rgba(148,163,184,0.14)] bg-[#0e121c] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <Mail className="w-5 h-5 text-[#5b93ff]" />
              <h3 className="text-sm font-semibold text-[#f4f6fb]">
                Email Status (Resend) &amp; Test Delivery
              </h3>
            </div>
            <div className="flex items-center gap-3">
              <span className={`text-xs font-medium ${emailBadgeColor}`}>{emailBadgeText}</span>
              <button
                type="button"
                onClick={handleRefreshEmailStatus}
                disabled={checkingEmail}
                className="inline-flex items-center gap-1 rounded-md border border-[rgba(148,163,184,0.22)] px-2 py-1 text-[11px] text-[#d8def0] hover:border-[#7c3aed] cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`w-3 h-3 ${checkingEmail ? 'animate-spin' : ''}`} />
                Refresh
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div className="rounded-lg border border-[rgba(148,163,184,0.12)] bg-[#070910] px-3 py-2.5">
              <p className="text-[11px] text-[#7c87a0]">RESEND_API_KEY</p>
              <p className={`mt-0.5 font-medium ${activeEmailStatus?.apiKeySet ? 'text-[#34d399]' : 'text-[#f87171]'}`}>
                {activeEmailStatus?.apiKeySet ? 'Configured on server' : 'Missing'}
              </p>
            </div>
            <div className="rounded-lg border border-[rgba(148,163,184,0.12)] bg-[#070910] px-3 py-2.5">
              <p className="text-[11px] text-[#7c87a0]">EMAIL_FROM</p>
              <p className="mt-0.5 font-mono text-[#d8def0] truncate" title={activeEmailStatus?.emailFrom || config.emailFrom}>
                {activeEmailStatus?.emailFrom || config.emailFrom}
              </p>
              <p
                className={`mt-0.5 text-[11px] ${
                  activeEmailStatus?.emailFromConfigured && activeEmailStatus?.emailFromValid
                    ? 'text-[#34d399]'
                    : 'text-[#fbbf24]'
                }`}
              >
                {activeEmailStatus?.emailFromConfigured
                  ? activeEmailStatus.emailFromValid
                    ? 'Configured (must be verified in Resend)'
                    : 'Invalid format'
                  : 'Using fallback default — set verified EMAIL_FROM'}
              </p>
            </div>
          </div>

          {activeEmailStatus && activeEmailStatus.setupInstructions.length > 0 && (
            <div className="rounded-lg border border-[#fbbf24]/30 bg-[#2a210d]/35 px-3.5 py-2.5 space-y-1.5">
              <p className="flex items-center gap-1.5 text-[11px] font-semibold text-[#fde68a]">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                Setup instructions
              </p>
              <ul className="list-disc pl-4 space-y-1 text-[11px] leading-relaxed text-[#fde68a]/90">
                {activeEmailStatus.setupInstructions.map((step) => (
                  <li key={step}>{step}</li>
                ))}
              </ul>
            </div>
          )}

          <form onSubmit={handleSendTestEmail} className="space-y-2.5 pt-1 border-t border-[rgba(148,163,184,0.12)]">
            <label htmlFor="owner-test-email" className="block text-xs font-medium text-[#d8def0]">
              Send Test Email
            </label>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                id="owner-test-email"
                type="email"
                required
                value={testRecipient}
                onChange={(e) => setTestRecipient(e.target.value)}
                placeholder="you@yourdomain.com"
                className="flex-1 rounded-lg border border-[rgba(148,163,184,0.2)] bg-[#070910] px-3 py-2 text-xs text-[#f4f6fb] focus:border-[#7c3aed] focus:outline-none"
              />
              <button
                type="submit"
                disabled={sendingTest}
                className="brand-accent-gradient inline-flex items-center justify-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold text-white whitespace-nowrap cursor-pointer disabled:opacity-60"
              >
                <Send className="w-3.5 h-3.5" />
                {sendingTest ? 'Sending…' : 'Send Test Email'}
              </button>
            </div>
            {testResult && (
              <div
                role="status"
                className={`flex items-start gap-2 rounded-lg border px-3 py-2 text-xs ${
                  testResult.ok
                    ? 'border-[#34d399]/35 bg-[#0b201a]/55 text-[#a7f3d0]'
                    : 'border-[#ef4444]/40 bg-[#2a1114]/55 text-[#fca5a5]'
                }`}
              >
                {testResult.ok ? (
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-[#34d399]" />
                ) : (
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-[#f87171]" />
                )}
                <span className="leading-relaxed">{testResult.message}</span>
              </div>
            )}
          </form>
        </div>
      </div>

      {/* Template Editor */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 space-y-2">
          <h3 className="text-sm font-semibold text-[#f4f6fb] mb-3">
            Automation Templates
          </h3>
          {templates.map((tpl) => (
            <button
              key={tpl.id}
              type="button"
              onClick={() => selectTemplate(tpl)}
              className={`w-full rounded-xl border p-3.5 text-left transition-colors cursor-pointer ${
                activeTemplate?.id === tpl.id
                  ? 'border-[#7c3aed] bg-[#141129]'
                  : 'border-[rgba(148,163,184,0.14)] bg-[#0e121c] hover:border-[rgba(148,163,184,0.28)]'
              }`}
            >
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="inline-flex items-center gap-1.5 text-[#f4f6fb] font-medium">
                  {tpl.channel === 'whatsapp' ? (
                    <MessageCircle className="w-3.5 h-3.5 text-[#9b6bff]" />
                  ) : (
                    <Mail className="w-3.5 h-3.5 text-[#5b93ff]" />
                  )}
                  {tpl.name}
                </span>
                <span className={tpl.enabled ? 'text-[#34d399]' : 'text-[#7c87a0]'}>
                  {tpl.enabled ? 'Active' : 'Paused'}
                </span>
              </div>
              <p className="mt-1 text-xs text-[#98a2b8] truncate">{tpl.subject}</p>
            </button>
          ))}
        </div>

        {activeTemplate && (
          <div className="lg:col-span-7 rounded-xl border border-[rgba(148,163,184,0.16)] bg-[#0e121c] p-6 space-y-4">
            <div className="flex items-center justify-between gap-4">
              <div>
                <h3 className="text-base font-semibold text-[#f4f6fb]">
                  {activeTemplate.name}
                </h3>
                <p className="text-xs text-[#7c87a0]">
                  Variables: {'{{customerName}}'}, {'{{orderNumber}}'}, {'{{serviceName}}'},{' '}
                  {'{{projectTitle}}'}, {'{{amount}}'}, {'{{dueDate}}'}, {'{{deliverableUrl}}'}
                </p>
              </div>
              <label className="inline-flex items-center gap-2 text-xs text-[#d8def0] cursor-pointer whitespace-nowrap">
                <input
                  type="checkbox"
                  checked={draft.enabled}
                  onChange={(e) => setDraft({ ...draft, enabled: e.target.checked })}
                  className="accent-[#7c3aed]"
                />
                Enabled
              </label>
            </div>

            <div>
              <label htmlFor="tpl-subject" className="block text-xs font-medium text-[#98a2b8] mb-1.5">
                Subject / Title
              </label>
              <input
                id="tpl-subject"
                type="text"
                value={draft.subject}
                onChange={(e) => setDraft({ ...draft, subject: e.target.value })}
                className="w-full rounded-lg border border-[rgba(148,163,184,0.2)] bg-[#070910] px-3.5 py-2 text-sm text-[#f4f6fb] focus:border-[#7c3aed] focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="tpl-body" className="block text-xs font-medium text-[#98a2b8] mb-1.5">
                Message Body
              </label>
              <textarea
                id="tpl-body"
                rows={7}
                value={draft.body}
                onChange={(e) => setDraft({ ...draft, body: e.target.value })}
                className="w-full rounded-lg border border-[rgba(148,163,184,0.2)] bg-[#070910] px-3.5 py-2.5 text-sm leading-relaxed text-[#f4f6fb] focus:border-[#7c3aed] focus:outline-none"
              />
            </div>

            {notice && <p className="text-xs text-[#34d399]">{notice}</p>}
            {error && <p className="text-xs text-[#f87171]">{error}</p>}

            <button
              type="button"
              disabled={saving}
              onClick={handleSaveTemplate}
              className="brand-accent-gradient inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold text-white cursor-pointer disabled:opacity-60"
            >
              <Save className="w-4 h-4" />
              {saving ? 'Saving…' : 'Save Template'}
            </button>
          </div>
        )}
      </div>

      {/* Automation Delivery Log */}
      <div className="rounded-xl border border-[rgba(148,163,184,0.14)] bg-[#0e121c] p-5">
        <div className="flex flex-wrap items-center justify-between gap-4 mb-4">
          <h3 className="text-sm font-semibold text-[#f4f6fb]">
            Dispatch History ({filteredLogs.length})
          </h3>
          <div className="flex items-center gap-1 rounded-lg border border-[rgba(148,163,184,0.14)] bg-[#080b12] p-1">
            {(['all', 'whatsapp', 'email'] as const).map((ch) => (
              <button
                key={ch}
                type="button"
                onClick={() => setChannelFilter(ch)}
                className={`rounded-md px-3 py-1 text-xs font-medium capitalize cursor-pointer ${
                  channelFilter === ch
                    ? 'bg-[#2563eb] text-white'
                    : 'text-[#98a2b8] hover:text-white'
                }`}
              >
                {ch}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[rgba(148,163,184,0.14)] text-[#7c87a0]">
              <tr>
                <th className="py-2.5 pr-4 font-medium">Order</th>
                <th className="py-2.5 pr-4 font-medium">Event</th>
                <th className="py-2.5 pr-4 font-medium">Channel</th>
                <th className="py-2.5 pr-4 font-medium">Recipient</th>
                <th className="py-2.5 pr-4 font-medium">Preview</th>
                <th className="py-2.5 pr-4 font-medium">Time</th>
                <th className="py-2.5 font-medium text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[rgba(148,163,184,0.08)]">
              {filteredLogs.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-[#7c87a0]">
                    No automated dispatches match this filter yet.
                  </td>
                </tr>
              ) : (
                filteredLogs.map((log) => (
                  <tr key={log.id} className="hover:bg-[#131826]/70">
                    <td className="py-3 pr-4 font-mono text-[#c4b5fd] whitespace-nowrap">
                      {log.orderNumber}
                    </td>
                    <td className="py-3 pr-4 text-[#f4f6fb] capitalize whitespace-nowrap">
                      {log.event.replace('_', ' ')}
                    </td>
                    <td className="py-3 pr-4 text-[#98a2b8] capitalize whitespace-nowrap">
                      {log.channel}
                    </td>
                    <td className="py-3 pr-4 text-[#d8def0] whitespace-nowrap">
                      {log.recipient}
                    </td>
                    <td className="py-3 pr-4 text-[#98a2b8] max-w-xs truncate">
                      {log.messagePreview}
                    </td>
                    <td className="py-3 pr-4 font-mono text-[#7c87a0] whitespace-nowrap">
                      {formatDateTime(log.createdAt)}
                    </td>
                    <td className="py-3 text-right whitespace-nowrap">
                      {log.whatsappLaunchUrl ? (
                        <a
                          href={log.whatsappLaunchUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-[#c4b5fd] hover:text-white"
                        >
                          Send WA
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      ) : (
                        <span className={log.status === 'failed' ? 'text-[#f87171]' : 'text-[#34d399]'}>
                          {log.deliveryMode === 'live' ? log.status : 'Logged'}
                        </span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

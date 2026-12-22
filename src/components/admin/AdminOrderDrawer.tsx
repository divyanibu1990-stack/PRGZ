import { useState } from 'react';
import { CheckCircle2, ExternalLink, Mail, MessageCircle, Send, X, XCircle } from 'lucide-react';
import type {
  AutomationEvent,
  AutomationLog,
  OrderRecord,
  OrderStatus,
  PaymentStatus,
} from '../../shared/types';
import {
  formatCurrency,
  formatDateShort,
  formatDateTime,
  ORDER_STATUS_LABELS,
} from '../../utils/agencyLogic';
import { apiFetch } from '../../utils/api';

interface AdminOrderDrawerProps {
  order: OrderRecord;
  onClose: () => void;
  onUpdated: (order: OrderRecord, newLogs: AutomationLog[]) => void;
}

export function AdminOrderDrawer({ order, onClose, onUpdated }: AdminOrderDrawerProps) {
  const [status, setStatus] = useState<OrderStatus>(order.status);
  const [paymentStatus, setPaymentStatus] = useState<PaymentStatus>(order.paymentStatus);
  const [totalAmountInput, setTotalAmountInput] = useState<string>(String(order.totalAmount));
  const [deliverableUrl, setDeliverableUrl] = useState(order.deliverableUrl);
  const [note, setNote] = useState('');
  const [notifyCustomer, setNotifyCustomer] = useState(true);
  const [saving, setSaving] = useState(false);
  const [manualBusy, setManualBusy] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState('');

  async function handleSave() {
    setSaving(true);
    setFeedback('');
    setError('');
    const parsedTotal = Number(totalAmountInput);
    if (!Number.isFinite(parsedTotal) || parsedTotal < 0) {
      setError('Enter a valid price amount (0 or higher).');
      setSaving(false);
      return;
    }
    try {
      const res = await apiFetch<{ order: OrderRecord; triggeredLogs: AutomationLog[] }>(
        `/api/admin/orders/${order.id}`,
        {
          method: 'PATCH',
          body: JSON.stringify({
            status,
            paymentStatus,
            deliverableUrl,
            totalAmount: parsedTotal,
            note: note.trim() || undefined,
            notifyCustomer,
          }),
        }
      );
      setNote('');
      onUpdated(res.order, res.triggeredLogs);
      if (res.triggeredLogs.length > 0) {
        setFeedback(
          `Saved changes & dispatched ${res.triggeredLogs.length} automated notification(s).`
        );
      } else {
        setFeedback('Order updated successfully.');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save order changes.');
    } finally {
      setSaving(false);
    }
  }

  async function handleApproveOrder() {
    setSaving(true);
    setFeedback('');
    setError('');
    const parsedTotal = Number(totalAmountInput);
    try {
      const res = await apiFetch<{ order: OrderRecord; triggeredLogs: AutomationLog[] }>(
        `/api/admin/orders/${order.id}`,
        {
          method: 'PATCH',
          body: JSON.stringify({
            approveOrder: true,
            ownerApproved: true,
            status: order.status === 'awaiting_approval' ? 'approved' : status,
            totalAmount: Number.isFinite(parsedTotal) && parsedTotal >= 0 ? parsedTotal : undefined,
            notifyCustomer: true,
          }),
        }
      );
      setStatus(res.order.status);
      onUpdated(res.order, res.triggeredLogs);
      setFeedback(
        `Order ${res.order.orderNumber} approved! Customer payment is now unlocked in real time and ${res.triggeredLogs.length} alert(s) dispatched.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to approve order.');
    } finally {
      setSaving(false);
    }
  }

  async function handleDeclineOrder() {
    setSaving(true);
    setFeedback('');
    setError('');
    try {
      const res = await apiFetch<{ order: OrderRecord; triggeredLogs: AutomationLog[] }>(
        `/api/admin/orders/${order.id}`,
        {
          method: 'PATCH',
          body: JSON.stringify({
            ownerApproved: false,
            status: 'cancelled',
            rejectionReason: note.trim() || 'Order declined by owner.',
            notifyCustomer: false,
          }),
        }
      );
      setStatus(res.order.status);
      setNote('');
      onUpdated(res.order, res.triggeredLogs);
      setFeedback(`Order ${res.order.orderNumber} declined and payment kept locked.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to decline order.');
    } finally {
      setSaving(false);
    }
  }

  async function handleManualNotify(event: AutomationEvent) {
    setManualBusy(true);
    setFeedback('');
    setError('');
    try {
      const res = await apiFetch<{ order: OrderRecord; logs: AutomationLog[] }>(
        `/api/admin/orders/${order.id}/notify`,
        {
          method: 'POST',
          body: JSON.stringify({ event, channels: ['whatsapp', 'email'] }),
        }
      );
      onUpdated(res.order, res.logs);
      setFeedback(
        `Sent "${event.replace('_', ' ')}" via WhatsApp & Email (${res.logs.length} logged).`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to dispatch notification.');
    } finally {
      setManualBusy(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/70 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="drawer-order-title"
    >
      <div className="flex h-full w-full max-w-xl flex-col border-l border-[rgba(148,163,184,0.2)] bg-[#0b0e17]">
        <div className="flex items-center justify-between border-b border-[rgba(148,163,184,0.14)] px-6 py-4">
          <div>
            <p className="font-mono text-xs text-[#c4b5fd]">{order.orderNumber}</p>
            <h2 id="drawer-order-title" className="text-lg font-semibold text-[#f4f6fb]">
              {order.projectTitle}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close order details"
            className="rounded-lg p-2 text-[#98a2b8] hover:bg-[#141928] hover:text-white cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {/* Client summary */}
          <div className="rounded-xl border border-[rgba(148,163,184,0.14)] bg-[#0e121c] p-4 text-sm space-y-1.5">
            <div className="flex justify-between gap-2">
              <span className="text-[#98a2b8]">Customer</span>
              <span className="font-medium text-[#f4f6fb]">{order.customerName}</span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-[#98a2b8]">Email</span>
              <span className="text-[#d8def0]">{order.customerEmail}</span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-[#98a2b8]">WhatsApp</span>
              <span className="font-mono text-[#d8def0]">{order.customerPhone}</span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-[#98a2b8]">Package</span>
              <span className="text-[#d8def0]">{order.serviceName}</span>
            </div>
            <div className="flex justify-between gap-2 pt-1 border-t border-[rgba(148,163,184,0.1)]">
              <span className="text-[#98a2b8]">Amount / Due</span>
              <span className="font-mono tabular-nums text-[#f4f6fb]">
                {formatCurrency(order.totalAmount)} · {formatDateShort(order.dueDate)}
              </span>
            </div>
          </div>

          {/* Owner Approval Control */}
          {!order.ownerApproved && order.status !== 'cancelled' && (
            <div className="rounded-xl border border-[#fbbf24]/35 bg-[#2a210d]/40 p-4 space-y-3">
              <div>
                <p className="text-sm font-semibold text-[#fef3c7]">
                  Owner Approval Required
                </p>
                <p className="mt-1 text-xs text-[#fcd34d]/90">
                  Customer payment is currently <strong>locked</strong>. You can adjust the INR price below if needed, then click Approve to unlock payment immediately in real time.
                </p>
              </div>
              <div className="flex flex-wrap gap-2.5">
                <button
                  type="button"
                  disabled={saving}
                  onClick={handleApproveOrder}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#059669] hover:bg-[#10b981] px-4 py-2 text-xs font-semibold text-white cursor-pointer disabled:opacity-60"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  Approve Order & Unlock Payment
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={handleDeclineOrder}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#f87171]/40 px-3.5 py-2 text-xs font-medium text-[#fca5a5] hover:bg-[#2a1216] cursor-pointer disabled:opacity-60"
                >
                  <XCircle className="w-4 h-4" />
                  Decline
                </button>
              </div>
            </div>
          )}

          {/* Workflow controls */}
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="ord-status" className="block text-xs font-medium text-[#98a2b8] mb-1.5">
                  Order Stage
                </label>
                <select
                  id="ord-status"
                  value={status}
                  onChange={(e) => setStatus(e.target.value as OrderStatus)}
                  className="w-full rounded-lg border border-[rgba(148,163,184,0.22)] bg-[#070910] px-3 py-2 text-sm text-[#f4f6fb] focus:border-[#7c3aed] focus:outline-none"
                >
                  {(Object.keys(ORDER_STATUS_LABELS) as OrderStatus[]).map((s) => (
                    <option key={s} value={s}>
                      {ORDER_STATUS_LABELS[s]}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="ord-pay" className="block text-xs font-medium text-[#98a2b8] mb-1.5">
                  Payment Status
                </label>
                <select
                  id="ord-pay"
                  value={paymentStatus}
                  onChange={(e) => setPaymentStatus(e.target.value as PaymentStatus)}
                  className="w-full rounded-lg border border-[rgba(148,163,184,0.22)] bg-[#070910] px-3 py-2 text-sm text-[#f4f6fb] focus:border-[#2563eb] focus:outline-none"
                >
                  <option value="pending">Pending</option>
                  <option value="succeeded">Paid (Succeeded)</option>
                  <option value="refunded">Refunded</option>
                  <option value="failed">Failed</option>
                </select>
              </div>
            </div>

            <div>
              <label htmlFor="ord-price" className="block text-xs font-medium text-[#98a2b8] mb-1.5">
                Custom Order Price (₹ INR)
              </label>
              <input
                id="ord-price"
                type="number"
                min={0}
                step="1"
                value={totalAmountInput}
                onChange={(e) => setTotalAmountInput(e.target.value)}
                className="w-full rounded-lg border border-[rgba(148,163,184,0.22)] bg-[#070910] px-3.5 py-2 text-sm font-mono text-[#f4f6fb] focus:border-[#7c3aed] focus:outline-none"
              />
              {order.pricingMode === 'custom' && (
                <p className="mt-1 text-[11px] text-[#93c5fd]">
                  Using custom quoted pricing — adjust anytime before final settlement.
                </p>
              )}
            </div>

            <div>
              <label htmlFor="ord-url" className="block text-xs font-medium text-[#98a2b8] mb-1.5">
                Deliverable / Preview URL
              </label>
              <input
                id="ord-url"
                type="url"
                value={deliverableUrl}
                onChange={(e) => setDeliverableUrl(e.target.value)}
                placeholder="https://prgzsolvey.agency/handoff/project"
                className="w-full rounded-lg border border-[rgba(148,163,184,0.22)] bg-[#070910] px-3.5 py-2 text-sm text-[#f4f6fb] focus:border-[#7c3aed] focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="ord-note" className="block text-xs font-medium text-[#98a2b8] mb-1.5">
                Timeline Update Note (optional)
              </label>
              <textarea
                id="ord-note"
                rows={2}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Add a milestone note visible to the client."
                className="w-full rounded-lg border border-[rgba(148,163,184,0.22)] bg-[#070910] px-3.5 py-2 text-sm text-[#f4f6fb] focus:border-[#7c3aed] focus:outline-none"
              />
            </div>

            <label className="inline-flex items-center gap-2 text-xs text-[#cbd5e1] cursor-pointer">
              <input
                type="checkbox"
                checked={notifyCustomer}
                onChange={(e) => setNotifyCustomer(e.target.checked)}
                className="accent-[#7c3aed]"
              />
              Auto-trigger WhatsApp & Email alerts on Approved, Paid, or Order Ready
            </label>

            {feedback && <p className="text-xs text-[#34d399]" role="status">{feedback}</p>}
            {error && <p className="text-xs text-[#f87171]" role="alert">{error}</p>}

            <button
              type="button"
              disabled={saving}
              onClick={handleSave}
              className="brand-accent-gradient w-full rounded-lg px-4 py-2.5 text-sm font-semibold text-white cursor-pointer disabled:opacity-60"
            >
              {saving ? 'Saving Updates…' : 'Save Order Changes'}
            </button>
          </div>

          {/* Manual Quick Dispatch */}
          <div className="border-t border-[rgba(148,163,184,0.14)] pt-5">
            <h3 className="text-xs font-semibold text-[#d8def0] mb-3">
              Send Instant Notification (WhatsApp & Email)
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {[
                { event: 'order_confirmed' as const, label: 'Order Received' },
                { event: 'order_approved' as const, label: 'Approved · Pay Unlocked' },
                { event: 'payment_successful' as const, label: 'Payment Success' },
                { event: 'order_ready' as const, label: 'Order Is Ready' },
              ].map((btn) => (
                <button
                  key={btn.event}
                  type="button"
                  disabled={manualBusy}
                  onClick={() => handleManualNotify(btn.event)}
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-[rgba(148,163,184,0.2)] bg-[#111625] px-3 py-2 text-xs font-medium text-[#d8def0] hover:border-[#7c3aed] cursor-pointer disabled:opacity-50 whitespace-nowrap"
                >
                  <Send className="w-3.5 h-3.5 text-[#9b6bff]" />
                  {btn.label}
                </button>
              ))}
            </div>
            <div className="mt-3 flex items-center gap-4 text-xs">
              <a
                href={`mailto:${order.customerEmail}?subject=${encodeURIComponent(`PRGZ SOLVEY · ${order.orderNumber}`)}`}
                className="inline-flex items-center gap-1 text-[#93c5fd] hover:text-white"
              >
                <Mail className="w-3.5 h-3.5" />
                Email Client
              </a>
              <a
                href={`https://wa.me/${order.customerPhone.replace(/[^\d]/g, '')}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-[#c4b5fd] hover:text-white"
              >
                <MessageCircle className="w-3.5 h-3.5" />
                Direct WhatsApp
                <ExternalLink className="w-3 h-3" />
              </a>
            </div>
          </div>

          {/* Brief & Timeline */}
          <div className="border-t border-[rgba(148,163,184,0.14)] pt-5 space-y-4">
            <div>
              <h3 className="text-xs font-semibold text-[#d8def0] mb-1.5">Project Brief</h3>
              <p className="text-xs leading-relaxed text-[#98a2b8]">{order.projectBrief}</p>
            </div>
            <div>
              <h3 className="text-xs font-semibold text-[#d8def0] mb-2">Timeline History</h3>
              <div className="space-y-2.5">
                {order.timeline.map((t) => (
                  <div key={t.id} className="border-b border-[rgba(148,163,184,0.08)] pb-2 last:border-b-0">
                    <div className="flex justify-between text-[11px]">
                      <span className="font-medium text-[#d8def0]">{t.authorName}</span>
                      <span className="font-mono text-[#7c87a0]">{formatDateTime(t.createdAt)}</span>
                    </div>
                    <p className="mt-0.5 text-xs text-[#98a2b8]">{t.message}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

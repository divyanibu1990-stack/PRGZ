import { useState } from 'react';
import { AlertTriangle, Check, Copy, KeyRound, ShieldAlert, UserX, X } from 'lucide-react';
import type { CustomerRecord } from '../../shared/types';

interface ResetPasswordConfirmModalProps {
  customer: CustomerRecord;
  busy: boolean;
  error: string;
  onCancel: () => void;
  onConfirm: () => void;
}

export function ResetPasswordConfirmModal({
  customer,
  busy,
  error,
  onCancel,
  onConfirm,
}: ResetPasswordConfirmModalProps) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="reset-pw-title"
    >
      <div className="w-full max-w-md rounded-2xl border border-[rgba(148,163,184,0.2)] bg-[#0e121c] p-6 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#7c3aed]/20 text-[#c4b5fd]">
              <KeyRound className="w-4 h-4" />
            </span>
            <div>
              <h3 id="reset-pw-title" className="text-base font-semibold text-[#f4f6fb]">
                Reset Customer Password
              </h3>
              <p className="text-xs text-[#98a2b8]">
                {customer.name}
                {customer.username ? ` (@${customer.username})` : ''}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            aria-label="Close reset password confirmation"
            className="text-[#7c87a0] hover:text-white cursor-pointer disabled:opacity-50"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <p className="text-xs leading-relaxed text-[#d8def0]">
          This generates a strong random temporary password for{' '}
          <span className="font-medium text-white">{customer.email}</span>, replaces their stored
          password hash, immediately signs out all of their active sessions, and requires them to
          choose a new password on their next sign-in.
        </p>

        <div className="rounded-lg border border-[#2563eb]/35 bg-[#0d1930]/50 px-3.5 py-2.5 text-[11px] text-[#bfdbfe]">
          Fallback option: use this if email password reset is unavailable. The temporary password
          will be displayed only once so you can share it privately with the customer.
        </div>

        {error && (
          <p className="text-xs text-[#f87171]" role="alert">
            {error}
          </p>
        )}

        <div className="flex justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            className="rounded-lg border border-[rgba(148,163,184,0.22)] px-4 py-2 text-xs font-medium text-[#d8def0] hover:bg-[#141928] cursor-pointer disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={busy}
            className="brand-accent-gradient rounded-lg px-4 py-2 text-xs font-semibold text-white cursor-pointer disabled:opacity-60"
          >
            {busy ? 'Generating…' : 'Generate Temp Password'}
          </button>
        </div>
      </div>
    </div>
  );
}

interface TempPasswordResultModalProps {
  customer: CustomerRecord;
  temporaryPassword: string;
  onClose: () => void;
}

export function TempPasswordResultModal({
  customer,
  temporaryPassword,
  onClose,
}: TempPasswordResultModalProps) {
  const [copied, setCopied] = useState(false);

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(temporaryPassword);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="temp-pw-title"
    >
      <div className="w-full max-w-md rounded-2xl border border-[#fbbf24]/35 bg-[#0e121c] p-6 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#fbbf24]/15 text-[#fde68a]">
              <ShieldAlert className="w-4 h-4" />
            </span>
            <div>
              <h3 id="temp-pw-title" className="text-base font-semibold text-[#f4f6fb]">
                Temporary Password Created
              </h3>
              <p className="text-xs text-[#98a2b8]">
                {customer.name}
                {customer.username ? ` (@${customer.username})` : ''}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close and clear temporary password"
            className="text-[#7c87a0] hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="rounded-xl border border-[rgba(148,163,184,0.2)] bg-[#070910] p-3.5">
          <p className="text-[11px] font-medium text-[#98a2b8] mb-2">
            One-time temporary password (not stored in plaintext)
          </p>
          <div className="flex items-center gap-2">
            <code
              data-testid="temp-password-value"
              className="flex-1 overflow-x-auto rounded-lg border border-[rgba(148,163,184,0.16)] bg-[#0b0e18] px-3 py-2 font-mono text-sm font-semibold tracking-wide text-[#fde68a] select-all"
            >
              {temporaryPassword}
            </code>
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-[rgba(148,163,184,0.24)] bg-[#141928] px-3 py-2 text-xs font-medium text-[#f4f6fb] hover:border-[#7c3aed] cursor-pointer"
            >
              {copied ? (
                <>
                  <Check className="w-3.5 h-3.5 text-[#34d399]" />
                  Copied
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  Copy
                </>
              )}
            </button>
          </div>
        </div>

        <div className="flex items-start gap-2 rounded-lg border border-[#fbbf24]/25 bg-[#2a210d]/40 px-3.5 py-2.5 text-[11px] leading-relaxed text-[#fde68a]">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>
            Share this temporary password privately with the customer. It will not be shown again
            once you close this window. All existing sessions for this customer have been signed
            out, and they must set a new password at next sign-in.
          </span>
        </div>

        <div className="flex justify-end pt-1">
          <button
            type="button"
            onClick={onClose}
            className="brand-accent-gradient rounded-lg px-4 py-2 text-xs font-semibold text-white cursor-pointer"
          >
            Done &amp; Clear
          </button>
        </div>
      </div>
    </div>
  );
}

interface DeleteLoginConfirmModalProps {
  customer: CustomerRecord;
  orderCount: number;
  busy: boolean;
  error: string;
  onCancel: () => void;
  onConfirm: () => void;
}

export function DeleteLoginConfirmModal({
  customer,
  orderCount,
  busy,
  error,
  onCancel,
  onConfirm,
}: DeleteLoginConfirmModalProps) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="delete-login-title"
    >
      <div className="w-full max-w-md rounded-2xl border border-[#ef4444]/35 bg-[#0e121c] p-6 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#ef4444]/15 text-[#f87171]">
              <UserX className="w-4 h-4" />
            </span>
            <div>
              <h3 id="delete-login-title" className="text-base font-semibold text-[#f4f6fb]">
                Delete Customer Login?
              </h3>
              <p className="text-xs text-[#98a2b8]">
                {customer.name}
                {customer.username ? ` (@${customer.username})` : ''}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            aria-label="Close delete login confirmation"
            className="text-[#7c87a0] hover:text-white cursor-pointer disabled:opacity-50"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <p className="text-xs leading-relaxed text-[#d8def0]">
          This removes only the login credentials (username and password hash) and immediately signs
          out all active sessions for <span className="font-medium text-white">{customer.email}</span>.
        </p>

        <div className="rounded-lg border border-[rgba(52,211,153,0.28)] bg-[#0b201a]/50 px-3.5 py-2.5 text-[11px] leading-relaxed text-[#a7f3d0]">
          Preserved safely: customer CRM profile, notes, and all{' '}
          <span className="font-semibold text-white">
            {orderCount} {orderCount === 1 ? 'order' : 'orders'}
          </span>
          , payments, receipts, project messages, and notification logs. The profile will revert to{' '}
          <span className="font-semibold text-white">Guest / Unclaimed</span> so the customer can
          reclaim it later with their order number and email.
        </div>

        {error && (
          <p className="text-xs text-[#f87171]" role="alert">
            {error}
          </p>
        )}

        <div className="flex justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            className="rounded-lg border border-[rgba(148,163,184,0.22)] px-4 py-2 text-xs font-medium text-[#d8def0] hover:bg-[#141928] cursor-pointer disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={busy}
            className="rounded-lg border border-[#ef4444]/50 bg-[#7f1d1d]/70 px-4 py-2 text-xs font-semibold text-[#fecaca] hover:bg-[#991b1b] cursor-pointer disabled:opacity-60"
          >
            {busy ? 'Removing Login…' : 'Delete Login'}
          </button>
        </div>
      </div>
    </div>
  );
}

import { useState, type FormEvent } from 'react';
import { ArrowLeft, Lock } from 'lucide-react';
import type { AuthUser } from '../../shared/types';
import { apiFetch, setAuthToken } from '../../utils/api';
import { BrandLogoMark } from '../BrandLogo';

interface AdminAuthGateProps {
  needsFirstRunSetup: boolean;
  configuredViaEnv: boolean;
  onAuthenticated: (user: AuthUser) => void;
  onOpenCustomerSite: () => void;
}

export function AdminAuthGate({
  needsFirstRunSetup,
  configuredViaEnv,
  onAuthenticated,
  onOpenCustomerSite,
}: AdminAuthGateProps) {
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');
    if (needsFirstRunSetup && password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    setBusy(true);
    try {
      const endpoint = needsFirstRunSetup ? '/api/admin/claim' : '/api/admin/login';
      const res = await apiFetch<{ token: string; user: AuthUser }>(endpoint, {
        method: 'POST',
        body: JSON.stringify({ password }),
      });
      setAuthToken(res.token);
      onAuthenticated(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#06070b] flex flex-col">
      <header className="border-b border-[rgba(148,163,184,0.14)] bg-[#090c14]">
        <div className="mx-auto flex h-16 max-w-[1280px] items-center justify-between px-5 sm:px-8">
          <div className="inline-flex items-center gap-2.5">
            <BrandLogoMark size={28} />
            <div>
              <p className="text-sm font-bold tracking-[0.06em] text-[#f4f6fb]">
                PRGZ SOLVEY
              </p>
              <p className="text-[11px] text-[#93c5fd]">Owner Website · Password Protected</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onOpenCustomerSite}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[rgba(148,163,184,0.22)] px-3.5 py-2 text-xs font-medium text-[#d8def0] hover:bg-[#141928] cursor-pointer whitespace-nowrap"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Customer Website
          </button>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center px-5 py-16">
        <div className="w-full max-w-md rounded-2xl border border-[rgba(148,163,184,0.18)] bg-[#0e121c] p-8">
          <div className="mb-5 flex items-center justify-between">
            <BrandLogoMark size={44} />
            <Lock className="w-5 h-5 text-[#9b6bff]" aria-hidden="true" />
          </div>
          <h1 className="text-2xl font-bold text-[#f4f6fb]">
            {needsFirstRunSetup ? 'Create Owner Password' : 'Owner Website Login'}
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-[#98a2b8]">
            {needsFirstRunSetup
              ? 'First-run setup: set your private Owner Password to unlock live order approvals, payment unlocking, customer CRM, INR analytics, and WhatsApp/Email automations.'
              : configuredViaEnv
              ? 'Sign in with your configured ADMIN_PASSCODE to open the private PRGZ SOLVEY Owner Website.'
              : 'Enter your private Owner Password to approve orders, unlock customer payments, and manage all PRGZ SOLVEY operations.'}
          </p>

          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            <div>
              <label htmlFor="adm-pass" className="block text-xs font-medium text-[#98a2b8] mb-1.5">
                {needsFirstRunSetup ? 'New Owner Password' : 'Owner Password'}
              </label>
              <input
                id="adm-pass"
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Minimum 6 characters"
                className="w-full rounded-lg border border-[rgba(148,163,184,0.22)] bg-[#070910] px-3.5 py-2.5 text-sm text-[#f4f6fb] focus:border-[#7c3aed] focus:outline-none"
              />
            </div>

            {needsFirstRunSetup && (
              <div>
                <label htmlFor="adm-confirm" className="block text-xs font-medium text-[#98a2b8] mb-1.5">
                  Confirm Owner Password
                </label>
                <input
                  id="adm-confirm"
                  type="password"
                  required
                  minLength={6}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter password"
                  className="w-full rounded-lg border border-[rgba(148,163,184,0.22)] bg-[#070910] px-3.5 py-2.5 text-sm text-[#f4f6fb] focus:border-[#7c3aed] focus:outline-none"
                />
              </div>
            )}

            {error && (
              <p className="text-xs text-[#f87171]" role="alert">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={busy}
              className="brand-accent-gradient w-full rounded-lg px-4 py-2.5 text-sm font-semibold text-white cursor-pointer disabled:opacity-60"
            >
              {busy
                ? needsFirstRunSetup
                  ? 'Saving Owner Password…'
                  : 'Verifying…'
                : needsFirstRunSetup
                ? 'Set Password & Open Owner Website'
                : 'Unlock Owner Website'}
            </button>
          </form>
        </div>
      </main>
    </div>
  );
}

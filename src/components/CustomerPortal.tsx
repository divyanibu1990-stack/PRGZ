import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  CheckCircle2,
  Clock,
  CreditCard,
  ExternalLink,
  Lock,
  LogOut,
  Mail,
  MessageCircle,
  Printer,
  Search,
  Send,
} from 'lucide-react';
import type {
  AuthUser,
  AutomationLog,
  CustomerRecord,
  OrderRecord,
  PaymentRecord,
  RealtimeEventPayload,
} from '../shared/types';
import {
  canCustomerPayOrder,
  formatCurrency,
  formatDateShort,
  formatDateTime,
  isValidHttpUrl,
  ORDER_STAGE_ORDER,
  ORDER_STATUS_LABELS,
} from '../utils/agencyLogic';
import { apiFetch, setAuthToken } from '../utils/api';
import { useRealtimeEvents } from '../hooks/useRealtimeEvents';
import { OrderStatusText, PaymentStatusText } from './StatusText';

interface CustomerPortalProps {
  currentUser: AuthUser | null;
  initialLookup?: { orderNumber: string; email: string } | null;
  onAuthChange: (user: AuthUser | null) => void;
  onStartProject: () => void;
}

export function CustomerPortal({
  currentUser,
  initialLookup,
  onAuthChange,
  onStartProject,
}: CustomerPortalProps) {
  const [authTab, setAuthTab] = useState<'lookup' | 'login' | 'register'>('lookup');
  const [lookupOrderNumber, setLookupOrderNumber] = useState(
    initialLookup?.orderNumber || ''
  );
  const [lookupEmail, setLookupEmail] = useState(initialLookup?.email || '');

  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [regForm, setRegForm] = useState({
    name: '',
    email: '',
    phone: '',
    company: '',
    password: '',
  });

  const [customer, setCustomer] = useState<CustomerRecord | null>(null);
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [logs, setLogs] = useState<AutomationLog[]>([]);
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);
  const [lookupMode, setLookupMode] = useState(false);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [statusNotice, setStatusNotice] = useState('');
  const [newMessage, setNewMessage] = useState('');
  const [receiptModal, setReceiptModal] = useState<PaymentRecord | null>(null);

  const activeOrder =
    orders.find((o) => o.id === selectedOrderId) || orders[0] || null;

  async function loadCustomerDashboard() {
    setBusy(true);
    setError('');
    try {
      const data = await apiFetch<{
        customer: CustomerRecord;
        orders: OrderRecord[];
        payments: PaymentRecord[];
        automationLogs: AutomationLog[];
      }>('/api/customer/dashboard');
      setCustomer(data.customer);
      setOrders(data.orders);
      setPayments(data.payments);
      setLogs(data.automationLogs);
      setLookupMode(false);
      if (data.orders[0]) setSelectedOrderId(data.orders[0].id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load portal data.');
    } finally {
      setBusy(false);
    }
  }

  async function runOrderLookup(orderNumber: string, email: string) {
    setBusy(true);
    setError('');
    try {
      const data = await apiFetch<{
        order: OrderRecord;
        payments: PaymentRecord[];
        automationLogs: AutomationLog[];
      }>('/api/public/orders/lookup', {
        method: 'POST',
        body: JSON.stringify({ orderNumber, email }),
      });
      setOrders([data.order]);
      setPayments(data.payments);
      setLogs(data.automationLogs);
      setSelectedOrderId(data.order.id);
      setCustomer(null);
      setLookupMode(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Order lookup failed.');
    } finally {
      setBusy(false);
    }
  }

  const handleRealtimeEvent = useCallback(
    (evt: RealtimeEventPayload) => {
      if (currentUser?.role === 'customer') {
        if (
          evt.type === 'order:approved' ||
          evt.type === 'order:paid' ||
          evt.type === 'order:updated' ||
          evt.type === 'order:message' ||
          evt.type === 'automation:sent'
        ) {
          loadCustomerDashboard();
          if (evt.type === 'order:approved') {
            setStatusNotice(`Live update: ${evt.summary || 'Your order has been approved — payment is now unlocked!'}`);
          }
        }
      } else if (lookupMode && activeOrder && evt.orderId === activeOrder.id) {
        runOrderLookup(activeOrder.orderNumber, activeOrder.customerEmail);
        if (evt.type === 'order:approved') {
          setStatusNotice(`Live update: Owner approved ${activeOrder.orderNumber}! Payment is now unlocked.`);
        } else if (evt.summary) {
          setStatusNotice(`Live update: ${evt.summary}`);
        }
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [currentUser?.role, lookupMode, activeOrder?.id, activeOrder?.orderNumber, activeOrder?.customerEmail]
  );

  const { connected: liveConnected } = useRealtimeEvents(
    handleRealtimeEvent,
    currentUser?.role === 'customer' || lookupMode
  );

  useEffect(() => {
    if (currentUser?.role === 'customer') {
      loadCustomerDashboard();
    } else if (initialLookup?.orderNumber && initialLookup?.email) {
      setLookupOrderNumber(initialLookup.orderNumber);
      setLookupEmail(initialLookup.email);
      runOrderLookup(initialLookup.orderNumber, initialLookup.email);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentUser?.id, initialLookup?.orderNumber, initialLookup?.email]);

  async function handleLookupSubmit(e: FormEvent) {
    e.preventDefault();
    await runOrderLookup(lookupOrderNumber, lookupEmail);
  }

  async function handleLogin(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const res = await apiFetch<{ token: string; user: AuthUser }>(
        '/api/auth/login',
        {
          method: 'POST',
          body: JSON.stringify({ email: loginEmail, password: loginPassword }),
        }
      );
      setAuthToken(res.token);
      onAuthChange(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign in failed.');
    } finally {
      setBusy(false);
    }
  }

  async function handleRegister(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const res = await apiFetch<{ token: string; user: AuthUser }>(
        '/api/auth/register',
        {
          method: 'POST',
          body: JSON.stringify(regForm),
        }
      );
      setAuthToken(res.token);
      onAuthChange(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Account creation failed.');
    } finally {
      setBusy(false);
    }
  }

  async function handlePayOrder(order: OrderRecord) {
    setBusy(true);
    setError('');
    setStatusNotice('');
    try {
      const res = await apiFetch<{
        order: OrderRecord;
        payment: PaymentRecord;
        automationLogs: AutomationLog[];
      }>(`/api/public/orders/${order.id}/pay`, {
        method: 'POST',
        body: JSON.stringify({
          method: order.paymentMethod,
          email: order.customerEmail,
        }),
      });
      setOrders((prev) => prev.map((o) => (o.id === order.id ? res.order : o)));
      if (res.payment) {
        setPayments((prev) => {
          const exists = prev.some((p) => p.id === res.payment.id);
          return exists
            ? prev.map((p) => (p.id === res.payment.id ? res.payment : p))
            : [res.payment, ...prev];
        });
      }
      if (res.automationLogs.length > 0) {
        setLogs((prev) => [...res.automationLogs, ...prev]);
      }
      setStatusNotice(
        `Payment confirmed for ${order.orderNumber}. WhatsApp & Email receipt notifications dispatched.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Payment could not be processed.');
    } finally {
      setBusy(false);
    }
  }

  async function handleSendMessage(e: FormEvent) {
    e.preventDefault();
    if (!activeOrder || !newMessage.trim()) return;
    setBusy(true);
    setError('');
    try {
      const res = await apiFetch<{ order: OrderRecord }>(
        `/api/customer/orders/${activeOrder.id}/message`,
        {
          method: 'POST',
          body: JSON.stringify({ message: newMessage.trim() }),
        }
      );
      setOrders((prev) => prev.map((o) => (o.id === activeOrder.id ? res.order : o)));
      setNewMessage('');
      setStatusNotice('Message added to your project timeline.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send message.');
    } finally {
      setBusy(false);
    }
  }

  async function handleApproveDelivery(order: OrderRecord) {
    setBusy(true);
    setError('');
    try {
      const res = await apiFetch<{ order: OrderRecord }>(
        `/api/customer/orders/${order.id}/approve`,
        { method: 'POST' }
      );
      setOrders((prev) => prev.map((o) => (o.id === order.id ? res.order : o)));
      setStatusNotice(`Order ${order.orderNumber} approved and marked Delivered.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to approve order.');
    } finally {
      setBusy(false);
    }
  }

  function handleSignOut() {
    setAuthToken(null);
    onAuthChange(null);
    setCustomer(null);
    setOrders([]);
    setPayments([]);
    setLogs([]);
    setLookupMode(false);
  }

  const showDashboard = currentUser?.role === 'customer' || lookupMode;

  return (
    <main className="min-h-[calc(100vh-4rem)] bg-[#06070b] py-10 px-5 sm:px-8">
      <div className="mx-auto max-w-[1280px]">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-[rgba(148,163,184,0.14)] pb-6">
          <div>
            <p className="text-xs font-medium text-[#c4b5fd]">
              PRGZ SOLVEY · Client Portal
              {showDashboard && liveConnected ? ' · Live Sync Active' : ''}
            </p>
            <h1 className="mt-1 text-2xl sm:text-3xl font-bold text-[#f4f6fb]">
              {showDashboard
                ? customer
                  ? `Welcome back, ${customer.name}`
                  : `Order ${activeOrder?.orderNumber || 'Tracking'}`
                : 'Track orders, receipts & updates'}
            </h1>
          </div>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onStartProject}
              className="brand-accent-gradient rounded-lg px-4 py-2 text-sm font-semibold text-white whitespace-nowrap shrink-0 cursor-pointer"
            >
              New Order
            </button>
            {showDashboard && (
              <button
                type="button"
                onClick={handleSignOut}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[rgba(148,163,184,0.22)] px-3.5 py-2 text-sm font-medium text-[#d8def0] hover:bg-[#101420] whitespace-nowrap shrink-0 cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
                {lookupMode ? 'Close Lookup' : 'Sign Out'}
              </button>
            )}
          </div>
        </div>

        {!showDashboard ? (
          <div className="mt-10 grid grid-cols-1 lg:grid-cols-12 gap-10">
            <div className="lg:col-span-6 rounded-2xl border border-[rgba(148,163,184,0.16)] bg-[#0e121c] p-6 sm:p-8">
              <div
                role="tablist"
                aria-label="Client access mode"
                className="mb-6 grid grid-cols-3 gap-1 rounded-lg border border-[rgba(148,163,184,0.14)] bg-[#080b12] p-1"
              >
                {[
                  { id: 'lookup' as const, label: 'Track Order' },
                  { id: 'login' as const, label: 'Sign In' },
                  { id: 'register' as const, label: 'Create Account' },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    role="tab"
                    type="button"
                    aria-selected={authTab === tab.id}
                    onClick={() => {
                      setAuthTab(tab.id);
                      setError('');
                    }}
                    className={`rounded-md py-2 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                      authTab === tab.id
                        ? 'bg-[#7c3aed] text-white'
                        : 'text-[#98a2b8] hover:text-white'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              {authTab === 'lookup' && (
                <form onSubmit={handleLookupSubmit} className="space-y-4">
                  <p className="text-sm text-[#98a2b8]">
                    View real-time order progress, download payment receipts, and inspect
                    dispatched WhatsApp & Email notifications using your order number.
                  </p>
                  <div>
                    <label htmlFor="lk-num" className="block text-xs font-medium text-[#98a2b8] mb-1.5">
                      Order Number
                    </label>
                    <input
                      id="lk-num"
                      type="text"
                      required
                      value={lookupOrderNumber}
                      onChange={(e) => setLookupOrderNumber(e.target.value)}
                      placeholder="PS-1046"
                      className="w-full rounded-lg border border-[rgba(148,163,184,0.2)] bg-[#070910] px-3.5 py-2.5 text-sm font-mono text-[#f4f6fb] focus:border-[#7c3aed] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label htmlFor="lk-email" className="block text-xs font-medium text-[#98a2b8] mb-1.5">
                      Order Email
                    </label>
                    <input
                      id="lk-email"
                      type="email"
                      required
                      value={lookupEmail}
                      onChange={(e) => setLookupEmail(e.target.value)}
                      placeholder="karthik@helvetialogistics.in"
                      className="w-full rounded-lg border border-[rgba(148,163,184,0.2)] bg-[#070910] px-3.5 py-2.5 text-sm text-[#f4f6fb] focus:border-[#7c3aed] focus:outline-none"
                    />
                  </div>
                  {error && <p className="text-xs text-[#f87171]" role="alert">{error}</p>}
                  <button
                    type="submit"
                    disabled={busy}
                    className="brand-accent-gradient inline-flex w-full items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-sm font-semibold text-white cursor-pointer disabled:opacity-60"
                  >
                    <Search className="w-4 h-4" />
                    {busy ? 'Looking up…' : 'View Order Status'}
                  </button>
                  <div className="flex flex-wrap justify-between gap-2 pt-1 text-xs">
                    <button
                      type="button"
                      onClick={() => {
                        setLookupOrderNumber('PS-1046');
                        setLookupEmail('karthik@helvetialogistics.in');
                        runOrderLookup('PS-1046', 'karthik@helvetialogistics.in');
                      }}
                      className="text-[#34d399] hover:text-white transition-colors cursor-pointer"
                    >
                      Try Approved order (PS-1046)
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setLookupOrderNumber('PS-1047');
                        setLookupEmail('priya@auroracraft.in');
                        runOrderLookup('PS-1047', 'priya@auroracraft.in');
                      }}
                      className="text-[#fbbf24] hover:text-white transition-colors cursor-pointer"
                    >
                      Try Pending Approval (PS-1047)
                    </button>
                  </div>
                </form>
              )}

              {authTab === 'login' && (
                <form onSubmit={handleLogin} className="space-y-4">
                  <div>
                    <label htmlFor="cu-email" className="block text-xs font-medium text-[#98a2b8] mb-1.5">
                      Email
                    </label>
                    <input
                      id="cu-email"
                      type="email"
                      required
                      value={loginEmail}
                      onChange={(e) => setLoginEmail(e.target.value)}
                      className="w-full rounded-lg border border-[rgba(148,163,184,0.2)] bg-[#070910] px-3.5 py-2.5 text-sm text-[#f4f6fb] focus:border-[#7c3aed] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label htmlFor="cu-pass" className="block text-xs font-medium text-[#98a2b8] mb-1.5">
                      Password
                    </label>
                    <input
                      id="cu-pass"
                      type="password"
                      required
                      value={loginPassword}
                      onChange={(e) => setLoginPassword(e.target.value)}
                      className="w-full rounded-lg border border-[rgba(148,163,184,0.2)] bg-[#070910] px-3.5 py-2.5 text-sm text-[#f4f6fb] focus:border-[#7c3aed] focus:outline-none"
                    />
                  </div>
                  {error && <p className="text-xs text-[#f87171]" role="alert">{error}</p>}
                  <button
                    type="submit"
                    disabled={busy}
                    className="brand-accent-gradient w-full rounded-lg px-4 py-2.5 text-sm font-semibold text-white cursor-pointer disabled:opacity-60"
                  >
                    {busy ? 'Signing in…' : 'Sign In to Portal'}
                  </button>
                </form>
              )}

              {authTab === 'register' && (
                <form onSubmit={handleRegister} className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label htmlFor="rg-name" className="block text-xs font-medium text-[#98a2b8] mb-1">
                        Full Name
                      </label>
                      <input
                        id="rg-name"
                        type="text"
                        required
                        value={regForm.name}
                        onChange={(e) => setRegForm({ ...regForm, name: e.target.value })}
                        className="w-full rounded-lg border border-[rgba(148,163,184,0.2)] bg-[#070910] px-3 py-2 text-sm text-[#f4f6fb] focus:border-[#7c3aed] focus:outline-none"
                      />
                    </div>
                    <div>
                      <label htmlFor="rg-phone" className="block text-xs font-medium text-[#98a2b8] mb-1">
                        WhatsApp Phone
                      </label>
                      <input
                        id="rg-phone"
                        type="tel"
                        required
                        value={regForm.phone}
                        onChange={(e) => setRegForm({ ...regForm, phone: e.target.value })}
                        className="w-full rounded-lg border border-[rgba(148,163,184,0.2)] bg-[#070910] px-3 py-2 text-sm text-[#f4f6fb] focus:border-[#7c3aed] focus:outline-none"
                      />
                    </div>
                  </div>
                  <div>
                    <label htmlFor="rg-email" className="block text-xs font-medium text-[#98a2b8] mb-1">
                      Email Address
                    </label>
                    <input
                      id="rg-email"
                      type="email"
                      required
                      value={regForm.email}
                      onChange={(e) => setRegForm({ ...regForm, email: e.target.value })}
                      className="w-full rounded-lg border border-[rgba(148,163,184,0.2)] bg-[#070910] px-3 py-2 text-sm text-[#f4f6fb] focus:border-[#7c3aed] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label htmlFor="rg-company" className="block text-xs font-medium text-[#98a2b8] mb-1">
                      Company (optional)
                    </label>
                    <input
                      id="rg-company"
                      type="text"
                      value={regForm.company}
                      onChange={(e) => setRegForm({ ...regForm, company: e.target.value })}
                      className="w-full rounded-lg border border-[rgba(148,163,184,0.2)] bg-[#070910] px-3 py-2 text-sm text-[#f4f6fb] focus:border-[#7c3aed] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label htmlFor="rg-pass" className="block text-xs font-medium text-[#98a2b8] mb-1">
                      Password
                    </label>
                    <input
                      id="rg-pass"
                      type="password"
                      required
                      minLength={6}
                      value={regForm.password}
                      onChange={(e) => setRegForm({ ...regForm, password: e.target.value })}
                      className="w-full rounded-lg border border-[rgba(148,163,184,0.2)] bg-[#070910] px-3 py-2 text-sm text-[#f4f6fb] focus:border-[#7c3aed] focus:outline-none"
                    />
                  </div>
                  {error && <p className="text-xs text-[#f87171]" role="alert">{error}</p>}
                  <button
                    type="submit"
                    disabled={busy}
                    className="brand-accent-gradient w-full rounded-lg px-4 py-2.5 text-sm font-semibold text-white cursor-pointer disabled:opacity-60"
                  >
                    {busy ? 'Creating Account…' : 'Create Client Account'}
                  </button>
                </form>
              )}
            </div>

            <div className="lg:col-span-6 flex flex-col justify-center space-y-6">
              <div className="border-t border-[rgba(148,163,184,0.16)] pt-6">
                <h2 className="text-lg font-semibold text-[#f4f6fb]">
                  Everything inside your client workspace
                </h2>
                <ul className="mt-4 space-y-3 text-sm text-[#98a2b8]">
                  <li>Live milestone tracker from Order Confirmed through final Delivered approval.</li>
                  <li>One-click payment settlement for pending invoices with instant numbered receipts.</li>
                  <li>Direct project timeline messaging to send feedback and revision notes.</li>
                  <li>Complete archive of every WhatsApp and Email update dispatched for your build.</li>
                </ul>
              </div>
            </div>
          </div>
        ) : (
          <div className="mt-8 space-y-8">
            {statusNotice && (
              <div className="rounded-lg border border-[#34d399]/35 bg-[#0c211c]/50 px-4 py-3 text-sm text-[#6ee7b7]">
                {statusNotice}
              </div>
            )}
            {error && (
              <div className="rounded-lg border border-[#f87171]/35 bg-[#2a1216]/50 px-4 py-3 text-sm text-[#fca5a5]">
                {error}
              </div>
            )}

            {/* KPI row */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="rounded-xl border border-[rgba(148,163,184,0.14)] bg-[#0e121c] p-5">
                <p className="text-xs text-[#98a2b8]">Orders</p>
                <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-[#f4f6fb]">
                  {orders.length}
                </p>
              </div>
              <div className="rounded-xl border border-[rgba(148,163,184,0.14)] bg-[#0e121c] p-5">
                <p className="text-xs text-[#98a2b8]">Total Paid</p>
                <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-[#f4f6fb]">
                  {formatCurrency(
                    payments
                      .filter((p) => p.status === 'succeeded')
                      .reduce((sum, p) => sum + p.amount, 0)
                  )}
                </p>
              </div>
              <div className="rounded-xl border border-[rgba(148,163,184,0.14)] bg-[#0e121c] p-5">
                <p className="text-xs text-[#98a2b8]">Ready for Review</p>
                <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-[#c4b5fd]">
                  {orders.filter((o) => o.status === 'ready').length}
                </p>
              </div>
              <div className="rounded-xl border border-[rgba(148,163,184,0.14)] bg-[#0e121c] p-5">
                <p className="text-xs text-[#98a2b8]">Alerts Dispatched</p>
                <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-[#93c5fd]">
                  {logs.length}
                </p>
              </div>
            </div>

            {orders.length === 0 ? (
              <div className="rounded-xl border border-[rgba(148,163,184,0.14)] bg-[#0e121c] p-12 text-center">
                <p className="text-lg font-semibold text-[#f4f6fb]">No orders yet</p>
                <p className="mt-2 text-sm text-[#98a2b8]">
                  Book your first agency package to track progress and receive automated WhatsApp and email updates.
                </p>
                <button
                  type="button"
                  onClick={onStartProject}
                  className="brand-accent-gradient mt-5 rounded-lg px-5 py-2.5 text-sm font-semibold text-white cursor-pointer"
                >
                  Start First Project
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-7">
                {/* Order selector column */}
                <div className="lg:col-span-4 space-y-3">
                  <h2 className="text-sm font-semibold text-[#d8def0]">Your Projects</h2>
                  {orders.map((order) => (
                    <button
                      key={order.id}
                      type="button"
                      onClick={() => setSelectedOrderId(order.id)}
                      className={`w-full rounded-xl border p-4 text-left transition-colors cursor-pointer ${
                        activeOrder?.id === order.id
                          ? 'border-[#7c3aed] bg-[#141129]'
                          : 'border-[rgba(148,163,184,0.14)] bg-[#0e121c] hover:border-[rgba(148,163,184,0.28)]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-mono text-[#93c5fd]">{order.orderNumber}</span>
                        <OrderStatusText status={order.status} />
                      </div>
                      <p className="mt-2 font-semibold text-sm text-[#f4f6fb]">
                        {order.projectTitle}
                      </p>
                      <p className="mt-1 text-xs text-[#98a2b8]">
                        {order.serviceName} ·{' '}
                        <span className="font-mono tabular-nums">
                          {formatCurrency(order.totalAmount)}
                        </span>
                      </p>
                    </button>
                  ))}
                </div>

                {/* Active order detail */}
                {activeOrder && (
                  <div className="lg:col-span-8 space-y-6">
                    <div className="rounded-xl border border-[rgba(148,163,184,0.16)] bg-[#0e121c] p-6">
                      <div className="flex flex-wrap items-start justify-between gap-4">
                        <div>
                          <p className="text-xs text-[#98a2b8]">
                            <span className="font-mono text-[#c4b5fd]">
                              {activeOrder.orderNumber}
                            </span>
                            <span className="mx-1.5">·</span>
                            <span>{activeOrder.serviceName}</span>
                            <span className="mx-1.5">·</span>
                            <span>Due {formatDateShort(activeOrder.dueDate)}</span>
                          </p>
                          <h2 className="mt-2 text-xl font-bold text-[#f4f6fb]">
                            {activeOrder.projectTitle}
                          </h2>
                          <p className="mt-2 text-sm text-[#98a2b8] leading-relaxed">
                            {activeOrder.projectBrief}
                          </p>
                        </div>
                        <div className="text-right">
                          <p className="font-mono text-2xl font-semibold tabular-nums text-[#f4f6fb]">
                            {formatCurrency(activeOrder.totalAmount)}
                          </p>
                          <p className="mt-1 text-xs">
                            <PaymentStatusText status={activeOrder.paymentStatus} />
                          </p>
                        </div>
                      </div>

                      {/* Stage progress bar */}
                      <div className="mt-6 border-t border-[rgba(148,163,184,0.12)] pt-5">
                        <div className="flex items-center justify-between text-xs text-[#98a2b8] mb-2">
                          <span>Progress</span>
                          <span className="font-mono tabular-nums">{activeOrder.progress}%</span>
                        </div>
                        <div className="h-2 w-full overflow-hidden rounded-full bg-[#1a2033]">
                          <div
                            className="h-full rounded-full bg-gradient-to-r from-[#7c3aed] to-[#2563eb] transition-all duration-300"
                            style={{ width: `${activeOrder.progress}%` }}
                          />
                        </div>
                        <div className="mt-3 grid grid-cols-3 sm:grid-cols-7 gap-2 text-[11px]">
                          {ORDER_STAGE_ORDER.map((stage, i) => {
                            const currentIdx = ORDER_STAGE_ORDER.indexOf(activeOrder.status);
                            const reached = currentIdx >= i && activeOrder.status !== 'cancelled';
                            return (
                              <span
                                key={stage}
                                className={reached ? 'text-[#d8def0] font-medium' : 'text-[#5c657c]'}
                              >
                                {stage === 'awaiting_approval'
                                  ? 'Approval'
                                  : stage === 'approved'
                                  ? 'Unlocked'
                                  : ORDER_STATUS_LABELS[stage]}
                              </span>
                            );
                          })}
                        </div>
                      </div>

                      {/* Action bar — enforces owner approval gate before payment */}
                      <div className="mt-6 flex flex-wrap items-center gap-3 border-t border-[rgba(148,163,184,0.12)] pt-5">
                        {activeOrder.paymentStatus === 'pending' &&
                          activeOrder.status !== 'cancelled' &&
                          !canCustomerPayOrder(activeOrder) && (
                            <div className="w-full flex items-start gap-3 rounded-lg border border-[#fbbf24]/30 bg-[#2a210d]/40 px-4 py-3 text-xs text-[#fde68a]">
                              <Lock className="w-4 h-4 shrink-0 mt-0.5 text-[#fbbf24]" />
                              <div>
                                <p className="font-semibold text-[#fef3c7] flex items-center gap-1.5">
                                  <Clock className="w-3.5 h-3.5" />
                                  Waiting for Owner Approval — Payment Locked
                                </p>
                                <p className="mt-0.5 text-[#fcd34d]/90">
                                  This page updates automatically in real time. As soon as the PRGZ SOLVEY owner approves your order, your <strong className="text-white">Pay {formatCurrency(activeOrder.totalAmount)}</strong> button will unlock here immediately.
                                </p>
                              </div>
                            </div>
                          )}

                        {canCustomerPayOrder(activeOrder) && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handlePayOrder(activeOrder)}
                            className="brand-accent-gradient inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold text-white cursor-pointer disabled:opacity-60"
                          >
                            <CreditCard className="w-4 h-4" />
                            Pay {formatCurrency(activeOrder.totalAmount)} Now
                          </button>
                        )}
                        {activeOrder.deliverableUrl && isValidHttpUrl(activeOrder.deliverableUrl) && (
                          <a
                            href={activeOrder.deliverableUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 rounded-lg border border-[#7c3aed]/50 bg-[#18122f] px-4 py-2 text-sm font-medium text-[#e9d5ff] hover:bg-[#221942]"
                          >
                            Open Deliverable
                            <ExternalLink className="w-4 h-4" />
                          </a>
                        )}
                        {currentUser?.role === 'customer' && activeOrder.status === 'ready' && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleApproveDelivery(activeOrder)}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-[#34d399]/50 bg-[#0d241f] px-4 py-2 text-sm font-medium text-[#6ee7b7] hover:bg-[#11312a] cursor-pointer"
                          >
                            <CheckCircle2 className="w-4 h-4" />
                            Approve Final Delivery
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Timeline & Revision Notes */}
                    <div className="rounded-xl border border-[rgba(148,163,184,0.14)] bg-[#0e121c] p-6">
                      <h3 className="text-sm font-semibold text-[#f4f6fb] mb-4">
                        Project Timeline & Messages
                      </h3>
                      <div className="space-y-3 max-h-64 overflow-y-auto pr-1">
                        {activeOrder.timeline.map((entry) => (
                          <div
                            key={entry.id}
                            className="border-b border-[rgba(148,163,184,0.09)] pb-3 last:border-b-0"
                          >
                            <div className="flex items-center justify-between gap-2 text-xs">
                              <span className="font-medium text-[#d8def0]">{entry.authorName}</span>
                              <span className="font-mono text-[#7c87a0]">
                                {formatDateTime(entry.createdAt)}
                              </span>
                            </div>
                            <p className="mt-1 text-sm text-[#98a2b8]">{entry.message}</p>
                          </div>
                        ))}
                      </div>

                      {currentUser?.role === 'customer' && (
                        <form onSubmit={handleSendMessage} className="mt-4 flex gap-2.5">
                          <input
                            type="text"
                            value={newMessage}
                            onChange={(e) => setNewMessage(e.target.value)}
                            placeholder="Send feedback or a revision note to our team…"
                            aria-label="Project message"
                            className="flex-1 rounded-lg border border-[rgba(148,163,184,0.2)] bg-[#070910] px-3.5 py-2 text-sm text-[#f4f6fb] focus:border-[#7c3aed] focus:outline-none"
                          />
                          <button
                            type="submit"
                            disabled={busy || !newMessage.trim()}
                            className="inline-flex items-center gap-1.5 rounded-lg bg-[#7c3aed] px-4 py-2 text-sm font-medium text-white hover:bg-[#8b5cf6] cursor-pointer disabled:opacity-50"
                          >
                            <Send className="w-4 h-4" />
                            Send
                          </button>
                        </form>
                      )}
                    </div>

                    {/* Receipts & Notification History */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                      <div className="rounded-xl border border-[rgba(148,163,184,0.14)] bg-[#0e121c] p-5">
                        <h3 className="text-sm font-semibold text-[#f4f6fb] mb-3">
                          Payment Receipts
                        </h3>
                        {payments.filter((p) => p.orderId === activeOrder.id).length === 0 ? (
                          <p className="text-xs text-[#7c87a0]">No payments recorded yet.</p>
                        ) : (
                          <div className="space-y-3">
                            {payments
                              .filter((p) => p.orderId === activeOrder.id)
                              .map((pay) => (
                                <div
                                  key={pay.id}
                                  className="flex items-center justify-between gap-3 border-b border-[rgba(148,163,184,0.1)] pb-2.5 last:border-b-0"
                                >
                                  <div>
                                    <p className="font-mono text-xs text-[#f4f6fb]">
                                      {pay.receiptNumber} · {formatCurrency(pay.amount)}
                                    </p>
                                    <p className="text-xs text-[#98a2b8]">
                                      <PaymentStatusText status={pay.status} /> · {formatDateShort(pay.createdAt)}
                                    </p>
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() => setReceiptModal(pay)}
                                    className="inline-flex items-center gap-1 text-xs font-medium text-[#93c5fd] hover:text-white cursor-pointer"
                                  >
                                    <Printer className="w-3.5 h-3.5" />
                                    Receipt
                                  </button>
                                </div>
                              ))}
                          </div>
                        )}
                      </div>

                      <div className="rounded-xl border border-[rgba(148,163,184,0.14)] bg-[#0e121c] p-5">
                        <h3 className="text-sm font-semibold text-[#f4f6fb] mb-3">
                          Automated Alerts Sent
                        </h3>
                        {logs.filter((l) => l.orderId === activeOrder.id).length === 0 ? (
                          <p className="text-xs text-[#7c87a0]">No alerts sent for this order yet.</p>
                        ) : (
                          <div className="space-y-3 max-h-56 overflow-y-auto pr-1">
                            {logs
                              .filter((l) => l.orderId === activeOrder.id)
                              .map((log) => (
                                <div
                                  key={log.id}
                                  className="border-b border-[rgba(148,163,184,0.1)] pb-2.5 last:border-b-0"
                                >
                                  <div className="flex items-center justify-between text-xs">
                                    <span className="inline-flex items-center gap-1.5 text-[#d8def0] font-medium">
                                      {log.channel === 'whatsapp' ? (
                                        <MessageCircle className="w-3.5 h-3.5 text-[#9b6bff]" />
                                      ) : (
                                        <Mail className="w-3.5 h-3.5 text-[#5b93ff]" />
                                      )}
                                      {log.event.replace('_', ' ')}
                                    </span>
                                    <span className="font-mono text-[#7c87a0]">
                                      {formatDateShort(log.createdAt)}
                                    </span>
                                  </div>
                                  <p className="mt-1 text-xs text-[#98a2b8] line-clamp-2">
                                    {log.messagePreview}
                                  </p>
                                </div>
                              ))}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Receipt Preview Modal */}
      {receiptModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label="Payment receipt"
        >
          <div className="w-full max-w-md rounded-2xl border border-[rgba(148,163,184,0.22)] bg-[#0e121c] p-6">
            <div className="flex items-start justify-between border-b border-[rgba(148,163,184,0.14)] pb-4">
              <div>
                <p className="text-sm font-bold tracking-[0.06em] text-[#f4f6fb]">PRGZ SOLVEY</p>
                <p className="text-xs text-[#98a2b8]">Official Payment Receipt</p>
              </div>
              <span className="font-mono text-xs text-[#c4b5fd]">{receiptModal.receiptNumber}</span>
            </div>
            <div className="mt-4 space-y-2.5 text-sm">
              <div className="flex justify-between">
                <span className="text-[#98a2b8]">Order</span>
                <span className="font-mono text-[#f4f6fb]">{receiptModal.orderNumber}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#98a2b8]">Client</span>
                <span className="text-[#f4f6fb]">{receiptModal.customerName}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#98a2b8]">Method</span>
                <span className="text-[#f4f6fb] capitalize">
                  {receiptModal.method.replace('_', ' ')}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#98a2b8]">Reference</span>
                <span className="font-mono text-[#f4f6fb]">{receiptModal.referenceCode}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#98a2b8]">Date</span>
                <span className="text-[#f4f6fb]">{formatDateShort(receiptModal.createdAt)}</span>
              </div>
              <div className="flex justify-between border-t border-[rgba(148,163,184,0.14)] pt-3 text-base font-semibold">
                <span className="text-[#d8def0]">Total Amount</span>
                <span className="font-mono tabular-nums text-[#f4f6fb]">
                  {formatCurrency(receiptModal.amount)}
                </span>
              </div>
            </div>
            <div className="mt-6 flex justify-end gap-2.5">
              <button
                type="button"
                onClick={() => window.print()}
                className="rounded-lg border border-[rgba(148,163,184,0.24)] px-4 py-2 text-xs font-medium text-[#d8def0] hover:bg-[#171d2f] cursor-pointer"
              >
                Print Receipt
              </button>
              <button
                type="button"
                onClick={() => setReceiptModal(null)}
                className="brand-accent-gradient rounded-lg px-4 py-2 text-xs font-semibold text-white cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}

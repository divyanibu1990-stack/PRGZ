import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ArrowLeft,
  BarChart3,
  Briefcase,
  CreditCard,
  Download,
  Inbox,
  KeyRound,
  Layers,
  LogOut,
  MessageSquare,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  UserX,
  Users,
  X,
} from 'lucide-react';
import type {
  AdminOverviewStats,
  AuthUser,
  AutomationLog,
  AutomationTemplate,
  CustomerRecord,
  EmailProviderStatus,
  InquiryRecord,
  OrderRecord,
  OrderStatus,
  PaymentRecord,
  RealtimeEventPayload,
  ServicePackage,
} from '../shared/types';
import {
  buildCsvDocument,
  formatCurrency,
  formatDateShort,
  formatPackagePrice,
  ORDER_STATUS_LABELS,
} from '../utils/agencyLogic';
import { apiFetch, downloadCsvFile, setAuthToken } from '../utils/api';
import { useRealtimeEvents } from '../hooks/useRealtimeEvents';
import { OrderStatusText, PaymentStatusText } from './StatusText';
import { BrandLogoMark } from './BrandLogo';
import { AdminAuthGate } from './admin/AdminAuthGate';
import { AdminAutomationsTab } from './admin/AdminAutomationsTab';
import { AdminOrderDrawer } from './admin/AdminOrderDrawer';
import {
  DeleteLoginConfirmModal,
  ResetPasswordConfirmModal,
  TempPasswordResultModal,
} from './admin/CustomerAccountModals';

type AdminTab =
  | 'overview'
  | 'orders'
  | 'customers'
  | 'purchases'
  | 'services'
  | 'automations'
  | 'inquiries';

interface AdminDashboardProps {
  currentUser: AuthUser | null;
  onAuthChange: (user: AuthUser | null) => void;
  onServicesChanged: () => void;
  onOpenCustomerSite: () => void;
}

export function AdminDashboard({
  currentUser,
  onAuthChange,
  onServicesChanged,
  onOpenCustomerSite,
}: AdminDashboardProps) {
  const [statusLoading, setStatusLoading] = useState(true);
  const [needsFirstRunSetup, setNeedsFirstRunSetup] = useState(false);
  const [configuredViaEnv, setConfiguredViaEnv] = useState(false);

  const [tab, setTab] = useState<AdminTab>('overview');
  const [stats, setStats] = useState<AdminOverviewStats | null>(null);
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [customers, setCustomers] = useState<CustomerRecord[]>([]);
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [services, setServices] = useState<ServicePackage[]>([]);
  const [templates, setTemplates] = useState<AutomationTemplate[]>([]);
  const [automationLogs, setAutomationLogs] = useState<AutomationLog[]>([]);
  const [inquiries, setInquiries] = useState<InquiryRecord[]>([]);
  const [automationConfig, setAutomationConfig] = useState<{
    whatsappLive: boolean;
    emailLive: boolean;
    emailFrom: string;
    emailStatus?: EmailProviderStatus;
  }>({
    whatsappLive: false,
    emailLive: false,
    emailFrom: 'orders@prgzsolvey.agency',
  });

  const [dataLoading, setDataLoading] = useState(false);
  const [liveNotice, setLiveNotice] = useState('');
  const [error, setError] = useState('');
  const [orderSearch, setOrderSearch] = useState('');
  const [orderStatusFilter, setOrderStatusFilter] = useState<'all' | OrderStatus>('all');
  const [customerSearch, setCustomerSearch] = useState('');
  const [paymentFilter, setPaymentFilter] = useState<'all' | 'succeeded' | 'pending' | 'refunded'>('all');

  const [selectedOrder, setSelectedOrder] = useState<OrderRecord | null>(null);
  const [selectedCustomer, setSelectedCustomer] = useState<CustomerRecord | null>(null);
  const [customerNotesDraft, setCustomerNotesDraft] = useState('');
  const [customerSaveNotice, setCustomerSaveNotice] = useState('');
  const [customerActionNotice, setCustomerActionNotice] = useState('');
  const [accountActionBusy, setAccountActionBusy] = useState(false);
  const [accountActionError, setAccountActionError] = useState('');
  const [resetConfirmCustomer, setResetConfirmCustomer] = useState<CustomerRecord | null>(null);
  const [tempPasswordResult, setTempPasswordResult] = useState<{
    customer: CustomerRecord;
    temporaryPassword: string;
  } | null>(null);
  const [deleteLoginCustomer, setDeleteLoginCustomer] = useState<CustomerRecord | null>(null);

  const [serviceModalOpen, setServiceModalOpen] = useState(false);
  const [editingService, setEditingService] = useState<ServicePackage | null>(null);
  const [serviceDraft, setServiceDraft] = useState({
    name: '',
    category: 'Web Application',
    tagline: '',
    description: '',
    price: 45000,
    deliveryDays: 14,
    revisions: 3,
    featuresText: '',
    featured: false,
    active: true,
  });

  useEffect(() => {
    apiFetch<{
      configuredViaEnv: boolean;
      claimed: boolean;
      needsFirstRunSetup: boolean;
    }>('/api/admin/status')
      .then((res) => {
        setNeedsFirstRunSetup(res.needsFirstRunSetup);
        setConfiguredViaEnv(res.configuredViaEnv);
      })
      .catch(() => {})
      .finally(() => setStatusLoading(false));
  }, []);

  const loadAdminDashboard = useCallback(async () => {
    setDataLoading(true);
    setError('');
    try {
      const data = await apiFetch<{
        stats: AdminOverviewStats;
        orders: OrderRecord[];
        customers: CustomerRecord[];
        payments: PaymentRecord[];
        services: ServicePackage[];
        templates: AutomationTemplate[];
        automationLogs: AutomationLog[];
        inquiries: InquiryRecord[];
        automationConfig: {
          whatsappLive: boolean;
          emailLive: boolean;
          emailFrom: string;
          emailStatus?: EmailProviderStatus;
        };
      }>('/api/admin/dashboard');
      setStats(data.stats);
      setOrders(data.orders);
      setCustomers(data.customers);
      setPayments(data.payments);
      setServices(data.services);
      setTemplates(data.templates);
      setAutomationLogs(data.automationLogs);
      setInquiries(data.inquiries);
      setAutomationConfig(data.automationConfig);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load owner website.');
    } finally {
      setDataLoading(false);
    }
  }, []);

  const handleRealtimeEvent = useCallback(
    (evt: RealtimeEventPayload) => {
      if (currentUser?.role !== 'admin') return;
      loadAdminDashboard();
      if (evt.summary) {
        setLiveNotice(evt.summary);
        setTimeout(() => {
          setLiveNotice((prev) => (prev === evt.summary ? '' : prev));
        }, 6000);
      }
    },
    [currentUser?.role, loadAdminDashboard]
  );

  const { connected: liveConnected } = useRealtimeEvents(
    handleRealtimeEvent,
    currentUser?.role === 'admin'
  );

  useEffect(() => {
    if (currentUser?.role === 'admin') {
      loadAdminDashboard();
    }
  }, [currentUser?.role, loadAdminDashboard]);

  const filteredOrders = useMemo(() => {
    return orders.filter((o) => {
      if (orderStatusFilter !== 'all' && o.status !== orderStatusFilter) return false;
      const q = orderSearch.trim().toLowerCase();
      if (!q) return true;
      return (
        o.orderNumber.toLowerCase().includes(q) ||
        o.customerName.toLowerCase().includes(q) ||
        o.customerEmail.toLowerCase().includes(q) ||
        o.projectTitle.toLowerCase().includes(q)
      );
    });
  }, [orders, orderSearch, orderStatusFilter]);

  const filteredCustomers = useMemo(() => {
    const q = customerSearch.trim().toLowerCase();
    if (!q) return customers;
    return customers.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        (c.username ? c.username.toLowerCase().includes(q) : false) ||
        c.email.toLowerCase().includes(q) ||
        c.company.toLowerCase().includes(q) ||
        c.phone.toLowerCase().includes(q)
    );
  }, [customers, customerSearch]);

  const filteredPayments = useMemo(() => {
    if (paymentFilter === 'all') return payments;
    return payments.filter((p) => p.status === paymentFilter);
  }, [payments, paymentFilter]);

  function handleExportCustomers() {
    const csv = buildCsvDocument(
      ['Name', 'Username', 'Email', 'Email Verified', 'Phone', 'Company', 'Country', 'Account', 'Orders', 'Total Spent', 'Notes'],
      customers.map((c) => [
        c.name,
        c.username || '',
        c.email,
        c.hasAccount ? (c.emailVerified ? 'Yes' : 'No') : '—',
        c.phone,
        c.company,
        c.country,
        c.hasAccount
          ? c.mustChangePassword
            ? 'Password Reset Pending'
            : 'Active Account'
          : 'Guest / Unclaimed',
        c.totalOrders,
        c.totalSpent,
        c.notes,
      ])
    );
    downloadCsvFile('prgz-solvey-customers.csv', csv);
  }

  function handleExportPayments() {
    const csv = buildCsvDocument(
      ['Receipt', 'Order', 'Customer', 'Email', 'Amount INR', 'Method', 'Status', 'Reference', 'Date'],
      payments.map((p) => [
        p.receiptNumber,
        p.orderNumber,
        p.customerName,
        p.customerEmail,
        p.amount,
        p.method,
        p.status,
        p.referenceCode,
        p.createdAt,
      ])
    );
    downloadCsvFile('prgz-solvey-purchases-inr.csv', csv);
  }

  function handleExportOrders() {
    const csv = buildCsvDocument(
      ['Order', 'Client', 'Email', 'Phone', 'Service', 'Project', 'Amount INR', 'Approved', 'Status', 'Payment', 'Due'],
      orders.map((o) => [
        o.orderNumber,
        o.customerName,
        o.customerEmail,
        o.customerPhone,
        o.serviceName,
        o.projectTitle,
        o.totalAmount,
        o.ownerApproved ? 'Yes' : 'Pending',
        o.status,
        o.paymentStatus,
        o.dueDate,
      ])
    );
    downloadCsvFile('prgz-solvey-orders-inr.csv', csv);
  }

  async function saveCustomerNotes() {
    if (!selectedCustomer) return;
    setCustomerSaveNotice('');
    try {
      const res = await apiFetch<{ customer: CustomerRecord }>(
        `/api/admin/customers/${selectedCustomer.id}`,
        {
          method: 'PATCH',
          body: JSON.stringify({ notes: customerNotesDraft }),
        }
      );
      setCustomers((prev) =>
        prev.map((c) => (c.id === res.customer.id ? res.customer : c))
      );
      setSelectedCustomer(res.customer);
      setCustomerSaveNotice('Customer notes saved.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save notes.');
    }
  }

  function openResetPasswordModal(customer: CustomerRecord) {
    setAccountActionError('');
    setCustomerActionNotice('');
    setResetConfirmCustomer(customer);
  }

  function openDeleteLoginModal(customer: CustomerRecord) {
    setAccountActionError('');
    setCustomerActionNotice('');
    setDeleteLoginCustomer(customer);
  }

  async function handleConfirmResetPassword() {
    if (!resetConfirmCustomer) return;
    setAccountActionBusy(true);
    setAccountActionError('');
    try {
      const res = await apiFetch<{
        temporaryPassword: string;
        customer: CustomerRecord;
      }>(`/api/admin/customers/${resetConfirmCustomer.id}/reset-password`, {
        method: 'POST',
      });
      setCustomers((prev) =>
        prev.map((c) => (c.id === res.customer.id ? res.customer : c))
      );
      setSelectedCustomer((prev) =>
        prev?.id === res.customer.id ? res.customer : prev
      );
      setResetConfirmCustomer(null);
      setTempPasswordResult({
        customer: res.customer,
        temporaryPassword: res.temporaryPassword,
      });
      setCustomerActionNotice(
        `Temporary password generated for ${res.customer.name}. Active sessions were invalidated.`
      );
    } catch (err) {
      setAccountActionError(
        err instanceof Error ? err.message : 'Unable to reset customer password.'
      );
    } finally {
      setAccountActionBusy(false);
    }
  }

  async function handleConfirmDeleteLogin() {
    if (!deleteLoginCustomer) return;
    setAccountActionBusy(true);
    setAccountActionError('');
    try {
      const res = await apiFetch<{ customer: CustomerRecord }>(
        `/api/admin/customers/${deleteLoginCustomer.id}/login`,
        { method: 'DELETE' }
      );
      setCustomers((prev) =>
        prev.map((c) => (c.id === res.customer.id ? res.customer : c))
      );
      setSelectedCustomer((prev) =>
        prev?.id === res.customer.id ? res.customer : prev
      );
      setDeleteLoginCustomer(null);
      setCustomerActionNotice(
        `Login removed for ${res.customer.name}. Profile reverted to Guest / Unclaimed and all orders, payments, and messages were preserved.`
      );
    } catch (err) {
      setAccountActionError(
        err instanceof Error ? err.message : 'Unable to remove customer login.'
      );
    } finally {
      setAccountActionBusy(false);
    }
  }

  function openNewServiceModal() {
    setEditingService(null);
    setServiceDraft({
      name: '',
      category: 'Web Application',
      tagline: '',
      description: '',
      price: 45000,
      deliveryDays: 14,
      revisions: 3,
      featuresText: 'Responsive UI\nBackend API\nAutomated notifications',
      featured: false,
      active: true,
    });
    setServiceModalOpen(true);
  }

  function openEditServiceModal(service: ServicePackage) {
    setEditingService(service);
    setServiceDraft({
      name: service.name,
      category: service.category,
      tagline: service.tagline,
      description: service.description,
      price: service.price,
      deliveryDays: service.deliveryDays,
      revisions: service.revisions,
      featuresText: service.features.join('\n'),
      featured: service.featured,
      active: service.active,
    });
    setServiceModalOpen(true);
  }

  async function handleSaveService(e: FormEvent) {
    e.preventDefault();
    const payload = {
      name: serviceDraft.name,
      category: serviceDraft.category,
      tagline: serviceDraft.tagline,
      description: serviceDraft.description,
      price: Number(serviceDraft.price),
      deliveryDays: Number(serviceDraft.deliveryDays),
      revisions: Number(serviceDraft.revisions),
      features: serviceDraft.featuresText
        .split('\n')
        .map((f) => f.trim())
        .filter(Boolean),
      featured: serviceDraft.featured,
      active: serviceDraft.active,
    };

    try {
      if (editingService) {
        const res = await apiFetch<{ service: ServicePackage }>(
          `/api/admin/services/${editingService.id}`,
          { method: 'PATCH', body: JSON.stringify(payload) }
        );
        setServices((prev) =>
          prev.map((s) => (s.id === res.service.id ? res.service : s))
        );
      } else {
        const res = await apiFetch<{ service: ServicePackage }>(
          '/api/admin/services',
          { method: 'POST', body: JSON.stringify(payload) }
        );
        setServices((prev) => [...prev, res.service]);
      }
      setServiceModalOpen(false);
      onServicesChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save service package.');
    }
  }

  async function handleDeleteService(id: string) {
    try {
      await apiFetch(`/api/admin/services/${id}`, { method: 'DELETE' });
      setServices((prev) => prev.filter((s) => s.id !== id));
      onServicesChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete service.');
    }
  }

  async function handleInquiryStatus(id: string, status: InquiryRecord['status']) {
    try {
      const res = await apiFetch<{ inquiry: InquiryRecord }>(
        `/api/admin/inquiries/${id}`,
        { method: 'PATCH', body: JSON.stringify({ status }) }
      );
      setInquiries((prev) => prev.map((i) => (i.id === id ? res.inquiry : i)));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update inquiry.');
    }
  }

  async function handleAdminLogout() {
    try {
      await apiFetch('/api/auth/logout', { method: 'POST' });
    } catch {
      // Clear local session regardless of network outcome
    }
    setAuthToken(null);
    onAuthChange(null);
  }

  if (statusLoading) {
    return (
      <main className="min-h-screen bg-[#06070b] flex items-center justify-center text-sm text-[#98a2b8]">
        Loading owner website…
      </main>
    );
  }

  if (currentUser?.role !== 'admin') {
    return (
      <AdminAuthGate
        needsFirstRunSetup={needsFirstRunSetup}
        configuredViaEnv={configuredViaEnv}
        onOpenCustomerSite={onOpenCustomerSite}
        onAuthenticated={(user) => {
          setNeedsFirstRunSetup(false);
          onAuthChange(user);
        }}
      />
    );
  }

  const navItems: { id: AdminTab; label: string; icon: typeof BarChart3; count?: number }[] = [
    { id: 'overview', label: 'Overview', icon: BarChart3 },
    { id: 'orders', label: 'Orders', icon: Briefcase, count: orders.length },
    { id: 'customers', label: 'Customers', icon: Users, count: customers.length },
    { id: 'purchases', label: 'Purchases', icon: CreditCard, count: payments.length },
    { id: 'services', label: 'Services', icon: Layers, count: services.length },
    { id: 'automations', label: 'Automations', icon: MessageSquare, count: automationLogs.length },
    {
      id: 'inquiries',
      label: 'Inquiries',
      icon: Inbox,
      count: inquiries.filter((i) => i.status === 'new').length || undefined,
    },
  ];

  return (
    <div className="min-h-screen bg-[#06070b] flex flex-col lg:flex-row">
      {/* Sidebar */}
      <aside className="w-full lg:w-64 shrink-0 border-b lg:border-b-0 lg:border-r border-[rgba(148,163,184,0.14)] bg-[#090c14] p-4 flex flex-col">
        <div className="flex items-center justify-between lg:justify-start gap-2.5 px-2 pb-4 border-b border-[rgba(148,163,184,0.12)]">
          <div className="inline-flex items-center gap-2.5">
            <BrandLogoMark size={30} />
            <div>
              <p className="text-sm font-bold tracking-[0.04em] text-[#f4f6fb]">PRGZ SOLVEY</p>
              <p className="text-[11px] text-[#93c5fd]">
                Owner Website{liveConnected ? ' · Live' : ''}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onOpenCustomerSite}
            className="lg:hidden inline-flex items-center gap-1 rounded-lg border border-[rgba(148,163,184,0.22)] px-2.5 py-1.5 text-[11px] text-[#d8def0]"
          >
            <ArrowLeft className="w-3 h-3" />
            Site
          </button>
        </div>

        <nav
          aria-label="Admin sections"
          className="flex lg:flex-col gap-1 overflow-x-auto lg:overflow-visible lg:mt-4"
        >
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`flex items-center justify-between gap-2.5 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-gradient-to-r from-[#7c3aed]/25 to-[#2563eb]/20 text-white border border-[#7c3aed]/35'
                    : 'text-[#98a2b8] hover:bg-[#121625] hover:text-[#f4f6fb] border border-transparent'
                }`}
              >
                <span className="inline-flex items-center gap-2.5">
                  <Icon className={`w-4 h-4 ${active ? 'text-[#c4b5fd]' : 'text-[#7c87a0]'}`} />
                  {item.label}
                </span>
                {item.count !== undefined && (
                  <span className="font-mono text-xs tabular-nums text-[#7c87a0]">
                    {item.count}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="hidden lg:flex flex-col gap-2 mt-auto pt-4 border-t border-[rgba(148,163,184,0.12)]">
          <button
            type="button"
            onClick={onOpenCustomerSite}
            className="flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-medium text-[#93c5fd] hover:bg-[#121625] hover:text-white cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Customer Website
          </button>
          <button
            type="button"
            onClick={loadAdminDashboard}
            className="flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-medium text-[#98a2b8] hover:bg-[#121625] hover:text-white cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${dataLoading ? 'animate-spin' : ''}`} />
            Refresh Data
          </button>
          <button
            type="button"
            onClick={handleAdminLogout}
            className="flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-medium text-[#98a2b8] hover:bg-[#121625] hover:text-white cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign Out
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 min-w-0 p-5 sm:p-8 max-w-[1440px]">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[rgba(148,163,184,0.12)] pb-5 mb-7">
          <div>
            <p className="text-xs text-[#7c87a0]">
              Owner Website · {navItems.find((n) => n.id === tab)?.label} · All amounts in INR (₹)
            </p>
            <h1 className="text-2xl font-bold text-[#f4f6fb]">
              {tab === 'overview' && 'Owner Analytics Overview'}
              {tab === 'orders' && 'Orders & Approval Pipeline'}
              {tab === 'customers' && 'Customer CRM Directory'}
              {tab === 'purchases' && 'Purchase & Payment Ledger (INR)'}
              {tab === 'services' && 'Service Packages Catalog'}
              {tab === 'automations' && 'WhatsApp & Email Automations'}
              {tab === 'inquiries' && 'Incoming Project Inquiries'}
            </h1>
          </div>
          <div className="flex items-center gap-2.5">
            {tab === 'orders' && (
              <button
                type="button"
                onClick={handleExportOrders}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[rgba(148,163,184,0.22)] px-3.5 py-2 text-xs font-medium text-[#d8def0] hover:bg-[#141928] cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                Export CSV
              </button>
            )}
            {tab === 'customers' && (
              <button
                type="button"
                onClick={handleExportCustomers}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[rgba(148,163,184,0.22)] px-3.5 py-2 text-xs font-medium text-[#d8def0] hover:bg-[#141928] cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                Export CSV
              </button>
            )}
            {tab === 'purchases' && (
              <button
                type="button"
                onClick={handleExportPayments}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[rgba(148,163,184,0.22)] px-3.5 py-2 text-xs font-medium text-[#d8def0] hover:bg-[#141928] cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                Export CSV
              </button>
            )}
            {tab === 'services' && (
              <button
                type="button"
                onClick={openNewServiceModal}
                className="brand-accent-gradient inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold text-white cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Package
              </button>
            )}
            <button
              type="button"
              onClick={handleAdminLogout}
              className="lg:hidden rounded-lg border border-[rgba(148,163,184,0.2)] px-3 py-2 text-xs text-[#d8def0]"
            >
              Sign Out
            </button>
          </div>
        </div>

        {liveNotice && (
          <div className="mb-6 rounded-lg border border-[#34d399]/35 bg-[#0c211c]/50 px-4 py-3 text-sm text-[#6ee7b7]">
            Live update: {liveNotice}
          </div>
        )}

        {error && (
          <div className="mb-6 rounded-lg border border-[#f87171]/35 bg-[#2a1216]/50 px-4 py-3 text-sm text-[#fca5a5]">
            {error}
          </div>
        )}

        {/* OVERVIEW TAB */}
        {tab === 'overview' && stats && (
          <div className="space-y-7">
            <div className="grid grid-cols-2 xl:grid-cols-4 gap-4">
              <div className="rounded-xl border border-[rgba(148,163,184,0.14)] bg-[#0e121c] p-5">
                <p className="text-xs text-[#98a2b8]">Collected Revenue</p>
                <p className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-[#f4f6fb]">
                  {formatCurrency(stats.totalRevenue)}
                </p>
                <p className="mt-1 text-xs text-[#7c87a0]">
                  {formatCurrency(stats.pendingRevenue)} pending
                </p>
              </div>
              <div className="rounded-xl border border-[rgba(148,163,184,0.14)] bg-[#0e121c] p-5">
                <p className="text-xs text-[#98a2b8]">Active Projects</p>
                <p className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-[#c4b5fd]">
                  {stats.activeOrders}
                </p>
                <p className="mt-1 text-xs text-[#7c87a0]">
                  {stats.readyOrders} ready for handoff
                </p>
              </div>
              <div className="rounded-xl border border-[rgba(148,163,184,0.14)] bg-[#0e121c] p-5">
                <p className="text-xs text-[#98a2b8]">Total Customers</p>
                <p className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-[#93c5fd]">
                  {stats.totalCustomers}
                </p>
                <p className="mt-1 text-xs text-[#7c87a0]">
                  {stats.conversionRate}% paid order rate
                </p>
              </div>
              <div className="rounded-xl border border-[rgba(148,163,184,0.14)] bg-[#0e121c] p-5">
                <p className="text-xs text-[#98a2b8]">Automations Sent</p>
                <p className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-[#f4f6fb]">
                  {stats.automationSentCount}
                </p>
                <p className="mt-1 text-xs text-[#7c87a0]">
                  {stats.openInquiries} {stats.openInquiries === 1 ? 'new inquiry' : 'new inquiries'}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
              <div className="xl:col-span-7 rounded-xl border border-[rgba(148,163,184,0.14)] bg-[#0e121c] p-5">
                <h2 className="text-sm font-semibold text-[#f4f6fb] mb-4">
                  Monthly Revenue Trend
                </h2>
                <div className="h-64 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={stats.monthlyRevenue}>
                      <defs>
                        <linearGradient id="revGrad" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="#7c3aed" stopOpacity={0.45} />
                          <stop offset="95%" stopColor="#2563eb" stopOpacity={0.02} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.1)" />
                      <XAxis dataKey="month" stroke="#7c87a0" fontSize={12} />
                      <YAxis
                        stroke="#7c87a0"
                        fontSize={12}
                        tickFormatter={(v) => `₹${Math.round(Number(v) / 1000)}k`}
                      />
                      <Tooltip
                        formatter={(value) => [formatCurrency(Number(value)), 'Revenue']}
                        contentStyle={{
                          backgroundColor: '#0b0e17',
                          border: '1px solid rgba(148,163,184,0.2)',
                          borderRadius: '8px',
                          color: '#f4f6fb',
                          fontSize: '12px',
                        }}
                      />
                      <Area
                        type="monotone"
                        dataKey="revenue"
                        stroke="#8b5cf6"
                        strokeWidth={2.5}
                        dot={{ r: 4, fill: '#8b5cf6', stroke: '#0e121c', strokeWidth: 2 }}
                        activeDot={{ r: 6, fill: '#93c5fd' }}
                        isAnimationActive={false}
                        fill="url(#revGrad)"
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="xl:col-span-5 rounded-xl border border-[rgba(148,163,184,0.14)] bg-[#0e121c] p-5">
                <h2 className="text-sm font-semibold text-[#f4f6fb] mb-4">
                  Orders by Stage
                </h2>
                <div className="h-64 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={stats.ordersByStatus}
                      margin={{ top: 4, right: 8, left: -12, bottom: 0 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.1)" />
                      <XAxis
                        dataKey="status"
                        stroke="#7c87a0"
                        fontSize={10}
                        interval={0}
                        tickMargin={6}
                        padding={{ left: 6, right: 6 }}
                        tickFormatter={(st) => {
                          const map: Record<string, string> = {
                            awaiting_approval: 'Approve',
                            approved: 'Open',
                            confirmed: 'Confirm',
                            paid: 'Paid',
                            in_progress: 'Build',
                            review: 'Review',
                            ready: 'Ready',
                            delivered: 'Done',
                          };
                          return map[String(st)] || String(st);
                        }}
                      />
                      <YAxis stroke="#7c87a0" fontSize={12} allowDecimals={false} />
                      <Tooltip
                        labelFormatter={(st) =>
                          ORDER_STATUS_LABELS[st as OrderStatus] || String(st)
                        }
                        contentStyle={{
                          backgroundColor: '#0b0e17',
                          border: '1px solid rgba(148,163,184,0.2)',
                          borderRadius: '8px',
                          color: '#f4f6fb',
                          fontSize: '12px',
                        }}
                      />
                      <Bar
                        dataKey="count"
                        fill="#2563eb"
                        radius={[6, 6, 0, 0]}
                        isAnimationActive={false}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </div>

            {/* Recent orders */}
            <div className="rounded-xl border border-[rgba(148,163,184,0.14)] bg-[#0e121c] p-5">
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-sm font-semibold text-[#f4f6fb]">Recent Orders</h2>
                <button
                  type="button"
                  onClick={() => setTab('orders')}
                  className="text-xs font-medium text-[#93c5fd] hover:text-white cursor-pointer"
                >
                  View All Orders
                </button>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-[rgba(148,163,184,0.14)] text-[#7c87a0]">
                    <tr>
                      <th className="py-2.5 pr-4 font-medium">Order</th>
                      <th className="py-2.5 pr-4 font-medium">Client</th>
                      <th className="py-2.5 pr-4 font-medium">Project</th>
                      <th className="py-2.5 pr-4 font-medium">Stage</th>
                      <th className="py-2.5 pr-4 font-medium">Payment</th>
                      <th className="py-2.5 text-right font-medium">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[rgba(148,163,184,0.08)]">
                    {orders.slice(0, 5).map((o) => (
                      <tr
                        key={o.id}
                        onClick={() => setSelectedOrder(o)}
                        className="hover:bg-[#141928] cursor-pointer"
                      >
                        <td className="py-3 pr-4 font-mono text-[#c4b5fd] whitespace-nowrap">
                          {o.orderNumber}
                        </td>
                        <td className="py-3 pr-4 text-[#f4f6fb] whitespace-nowrap">
                          {o.customerName}
                        </td>
                        <td className="py-3 pr-4 text-[#d8def0]">{o.projectTitle}</td>
                        <td className="py-3 pr-4">
                          <OrderStatusText status={o.status} />
                        </td>
                        <td className="py-3 pr-4">
                          <PaymentStatusText status={o.paymentStatus} />
                        </td>
                        <td className="py-3 text-right font-mono tabular-nums text-[#f4f6fb] whitespace-nowrap">
                          {formatCurrency(o.totalAmount)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* ORDERS TAB */}
        {tab === 'orders' && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="relative w-full sm:w-80">
                <Search className="absolute left-3 top-2.5 w-4 h-4 text-[#7c87a0]" />
                <input
                  type="text"
                  value={orderSearch}
                  onChange={(e) => setOrderSearch(e.target.value)}
                  placeholder="Search order, client, or project…"
                  aria-label="Search orders"
                  className="w-full rounded-lg border border-[rgba(148,163,184,0.2)] bg-[#0e121c] pl-9 pr-3 py-2 text-sm text-[#f4f6fb] focus:border-[#7c3aed] focus:outline-none"
                />
              </div>
              <div className="flex flex-wrap gap-1 rounded-lg border border-[rgba(148,163,184,0.14)] bg-[#090c14] p-1">
                {(
                  [
                    'all',
                    'awaiting_approval',
                    'approved',
                    'paid',
                    'in_progress',
                    'review',
                    'ready',
                    'delivered',
                  ] as const
                ).map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setOrderStatusFilter(st)}
                    className={`rounded-md px-2.5 py-1 text-xs font-medium cursor-pointer whitespace-nowrap ${
                      orderStatusFilter === st
                        ? 'bg-[#7c3aed] text-white'
                        : 'text-[#98a2b8] hover:text-white'
                    }`}
                  >
                    {st === 'all'
                      ? 'All'
                      : st === 'awaiting_approval'
                      ? 'Awaiting'
                      : st === 'approved'
                      ? 'Approved'
                      : ORDER_STATUS_LABELS[st].split(' ')[0]}
                  </button>
                ))}
              </div>
            </div>

            <div className="rounded-xl border border-[rgba(148,163,184,0.14)] bg-[#0e121c] overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[rgba(148,163,184,0.14)] text-[#7c87a0]">
                  <tr>
                    <th className="px-4 py-3 font-medium">Order</th>
                    <th className="px-4 py-3 font-medium">Client</th>
                    <th className="px-4 py-3 font-medium">Service</th>
                    <th className="px-4 py-3 font-medium">Stage</th>
                    <th className="px-4 py-3 font-medium">Payment</th>
                    <th className="px-4 py-3 font-medium">Due Date</th>
                    <th className="px-4 py-3 font-medium text-right">Amount</th>
                    <th className="px-4 py-3 font-medium text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[rgba(148,163,184,0.08)]">
                  {filteredOrders.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="py-10 text-center text-[#7c87a0]">
                        No orders match your filter.
                      </td>
                    </tr>
                  ) : (
                    filteredOrders.map((o) => (
                      <tr key={o.id} className="hover:bg-[#141928]">
                        <td className="px-4 py-3 font-mono text-[#c4b5fd] whitespace-nowrap">
                          {o.orderNumber}
                        </td>
                        <td className="px-4 py-3">
                          <p className="font-medium text-[#f4f6fb] whitespace-nowrap">
                            {o.customerName}
                          </p>
                          <p className="text-[#7c87a0]">{o.customerEmail}</p>
                        </td>
                        <td className="px-4 py-3 text-[#d8def0]">
                          <p className="font-medium">{o.projectTitle}</p>
                          <p className="text-[#7c87a0]">{o.serviceName}</p>
                        </td>
                        <td className="px-4 py-3">
                          <OrderStatusText status={o.status} />
                        </td>
                        <td className="px-4 py-3">
                          <PaymentStatusText status={o.paymentStatus} />
                        </td>
                        <td className="px-4 py-3 font-mono text-[#98a2b8] whitespace-nowrap">
                          {formatDateShort(o.dueDate)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-[#f4f6fb] whitespace-nowrap">
                          {formatCurrency(o.totalAmount)}
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => setSelectedOrder(o)}
                            className={`rounded-md border px-3 py-1.5 text-xs font-medium cursor-pointer ${
                              !o.ownerApproved && o.status !== 'cancelled'
                                ? 'border-[#fbbf24]/50 bg-[#2a210d]/50 text-[#fde68a] hover:bg-[#3a2e12]'
                                : 'border-[rgba(148,163,184,0.22)] text-[#d8def0] hover:border-[#7c3aed] hover:text-white'
                            }`}
                          >
                            {!o.ownerApproved && o.status !== 'cancelled' ? 'Approve' : 'Manage'}
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* CUSTOMERS / ACCOUNTS TAB */}
        {tab === 'customers' && (
          <div className="space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="relative w-full sm:w-80">
                <Search className="absolute left-3 top-2.5 w-4 h-4 text-[#7c87a0]" />
                <input
                  type="text"
                  value={customerSearch}
                  onChange={(e) => setCustomerSearch(e.target.value)}
                  placeholder="Search name, @username, email, phone…"
                  aria-label="Search customers"
                  className="w-full rounded-lg border border-[rgba(148,163,184,0.2)] bg-[#0e121c] pl-9 pr-3 py-2 text-sm text-[#f4f6fb] focus:border-[#7c3aed] focus:outline-none"
                />
              </div>
              <div className="flex items-center gap-4 text-xs text-[#98a2b8]">
                <span>
                  Registered:{' '}
                  <strong className="font-mono text-[#f4f6fb]">
                    {customers.filter((c) => c.hasAccount).length}
                  </strong>
                </span>
                <span>
                  Guest / Unclaimed:{' '}
                  <strong className="font-mono text-[#f4f6fb]">
                    {customers.filter((c) => !c.hasAccount).length}
                  </strong>
                </span>
                <span>
                  Reset Pending:{' '}
                  <strong className="font-mono text-[#fde68a]">
                    {customers.filter((c) => c.hasAccount && c.mustChangePassword).length}
                  </strong>
                </span>
              </div>
            </div>

            {customerActionNotice && (
              <div className="flex items-center justify-between gap-3 rounded-lg border border-[#34d399]/35 bg-[#0b201a]/60 px-4 py-2.5 text-xs text-[#a7f3d0]">
                <span>{customerActionNotice}</span>
                <button
                  type="button"
                  onClick={() => setCustomerActionNotice('')}
                  aria-label="Dismiss notice"
                  className="text-[#a7f3d0] hover:text-white cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
              <div
                className={`${
                  selectedCustomer ? 'xl:col-span-8' : 'xl:col-span-12'
                } rounded-xl border border-[rgba(148,163,184,0.14)] bg-[#0e121c] overflow-x-auto`}
              >
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-[rgba(148,163,184,0.14)] text-[#7c87a0]">
                    <tr>
                      <th className="px-4 py-3 font-medium">Customer</th>
                      <th className="px-4 py-3 font-medium">Username</th>
                      <th className="px-4 py-3 font-medium">Email</th>
                      <th className="px-4 py-3 font-medium">Account Status</th>
                      <th className="px-4 py-3 font-medium text-right">Orders</th>
                      <th className="px-4 py-3 font-medium text-right">Spend</th>
                      <th className="px-4 py-3 font-medium text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[rgba(148,163,184,0.08)]">
                    {filteredCustomers.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="py-10 text-center text-[#7c87a0]">
                          No customer accounts match your search.
                        </td>
                      </tr>
                    ) : (
                      filteredCustomers.map((c) => {
                        const accountStatusLabel = c.hasAccount
                          ? c.mustChangePassword
                            ? 'Reset Pending'
                            : 'Active Account'
                          : 'Guest / Unclaimed';
                        const accountStatusColor = c.hasAccount
                          ? c.mustChangePassword
                            ? 'text-[#fbbf24]'
                            : 'text-[#34d399]'
                          : 'text-[#98a2b8]';

                        return (
                          <tr key={c.id} className="hover:bg-[#141928]">
                            <td className="px-4 py-3">
                              <p className="font-medium text-[#f4f6fb] whitespace-nowrap">
                                {c.name}
                              </p>
                              <p className="text-[11px] text-[#7c87a0] whitespace-nowrap">
                                {c.company || c.phone}
                              </p>
                            </td>
                            <td className="px-4 py-3 font-mono whitespace-nowrap">
                              {c.username ? (
                                <span className="text-[#c4b5fd]">@{c.username}</span>
                              ) : (
                                <span className="text-[#64748b]">—</span>
                              )}
                            </td>
                            <td className="px-4 py-3 text-[#d8def0] whitespace-nowrap">
                              <p>{c.email}</p>
                              {c.hasAccount && (
                                <p className={`text-[10px] ${c.emailVerified ? 'text-[#34d399]' : 'text-[#98a2b8]'}`}>
                                  {c.emailVerified ? 'Email verified' : 'Email unverified'}
                                </p>
                              )}
                            </td>
                            <td className="px-4 py-3 whitespace-nowrap">
                              <span className={`font-medium ${accountStatusColor}`}>
                                {accountStatusLabel}
                              </span>
                            </td>
                            <td className="px-4 py-3 text-right font-mono tabular-nums text-[#f4f6fb]">
                              {c.totalOrders}
                            </td>
                            <td className="px-4 py-3 text-right font-mono tabular-nums text-[#c4b5fd] whitespace-nowrap">
                              {formatCurrency(c.totalSpent)}
                            </td>
                            <td className="px-4 py-3 text-right whitespace-nowrap">
                              <div className="inline-flex items-center justify-end gap-2">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSelectedCustomer(c);
                                    setCustomerNotesDraft(c.notes || '');
                                    setCustomerSaveNotice('');
                                  }}
                                  className="rounded-md border border-[rgba(148,163,184,0.2)] px-2.5 py-1 text-[11px] font-medium text-[#93c5fd] hover:border-[#7c3aed] hover:text-white cursor-pointer"
                                >
                                  Inspect
                                </button>
                                {c.hasAccount && (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() => openResetPasswordModal(c)}
                                      className="inline-flex items-center gap-1 rounded-md border border-[#7c3aed]/45 bg-[#1c1330]/70 px-2.5 py-1 text-[11px] font-medium text-[#c4b5fd] hover:bg-[#2a1c47] hover:text-white cursor-pointer"
                                      title="Generate a one-time temporary password"
                                    >
                                      <KeyRound className="w-3 h-3" />
                                      Reset Password
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => openDeleteLoginModal(c)}
                                      className="inline-flex items-center gap-1 rounded-md border border-[#ef4444]/40 bg-[#2a1114]/60 px-2.5 py-1 text-[11px] font-medium text-[#fca5a5] hover:bg-[#3f161b] hover:text-white cursor-pointer"
                                      title="Remove login credentials while keeping all CRM & order records"
                                    >
                                      <UserX className="w-3 h-3" />
                                      Delete Login
                                    </button>
                                  </>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>

              {selectedCustomer && (
                <div className="xl:col-span-4 rounded-xl border border-[rgba(148,163,184,0.14)] bg-[#0e121c] p-5">
                  <div className="space-y-4">
                    <div className="flex items-start justify-between">
                      <div>
                        <h3 className="text-base font-semibold text-[#f4f6fb]">
                          {selectedCustomer.name}
                        </h3>
                        <p className="text-xs text-[#98a2b8]">
                          {selectedCustomer.company || 'Independent Client'} ·{' '}
                          {selectedCustomer.country || 'India'}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setSelectedCustomer(null)}
                        aria-label="Close customer profile"
                        className="text-[#7c87a0] hover:text-white cursor-pointer"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                    <div className="space-y-1 text-xs border-y border-[rgba(148,163,184,0.12)] py-3">
                      {selectedCustomer.username && (
                        <p className="font-mono text-[#c4b5fd]">@{selectedCustomer.username}</p>
                      )}
                      <p className="text-[#d8def0]">{selectedCustomer.email}</p>
                      <p className="font-mono text-[#98a2b8]">{selectedCustomer.phone}</p>
                      <p className="text-[#7c87a0]">
                        Joined {formatDateShort(selectedCustomer.createdAt)} ·{' '}
                        {selectedCustomer.hasAccount
                          ? selectedCustomer.mustChangePassword
                            ? 'Password Reset Pending'
                            : 'Active Client Account'
                          : 'Guest / Unclaimed'}
                      </p>
                    </div>

                    <div className="space-y-2 rounded-lg border border-[rgba(148,163,184,0.14)] bg-[#090c14] p-3">
                      <p className="text-[11px] font-semibold text-[#d8def0]">Account Access</p>
                      {selectedCustomer.hasAccount ? (
                        <div className="flex flex-col gap-2">
                          <button
                            type="button"
                            onClick={() => openResetPasswordModal(selectedCustomer)}
                            className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-[#7c3aed]/50 bg-[#1c1330]/80 px-3 py-2 text-xs font-medium text-[#c4b5fd] hover:bg-[#2a1c47] hover:text-white cursor-pointer"
                          >
                            <KeyRound className="w-3.5 h-3.5" />
                            Reset Password
                          </button>
                          <button
                            type="button"
                            onClick={() => openDeleteLoginModal(selectedCustomer)}
                            className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-[#ef4444]/40 bg-[#2a1114]/70 px-3 py-2 text-xs font-medium text-[#fca5a5] hover:bg-[#3f161b] hover:text-white cursor-pointer"
                          >
                            <UserX className="w-3.5 h-3.5" />
                            Delete Login (Keep Orders)
                          </button>
                        </div>
                      ) : (
                        <p className="text-[11px] leading-relaxed text-[#98a2b8]">
                          This profile has no active login credentials. The customer can create an
                          account and reclaim their orders on{' '}
                          <span className="font-mono text-[#c4b5fd]">/portal</span> using their
                          order number and email.
                        </p>
                      )}
                    </div>

                    <div>
                      <label htmlFor="crm-notes" className="block text-xs font-medium text-[#98a2b8] mb-1.5">
                        CRM Notes
                      </label>
                      <textarea
                        id="crm-notes"
                        rows={4}
                        value={customerNotesDraft}
                        onChange={(e) => setCustomerNotesDraft(e.target.value)}
                        className="w-full rounded-lg border border-[rgba(148,163,184,0.2)] bg-[#070910] px-3 py-2 text-xs text-[#f4f6fb] focus:border-[#7c3aed] focus:outline-none"
                      />
                      {customerSaveNotice && (
                        <p className="mt-1.5 text-xs text-[#34d399]">{customerSaveNotice}</p>
                      )}
                      <button
                        type="button"
                        onClick={saveCustomerNotes}
                        className="brand-accent-gradient mt-2.5 w-full rounded-lg py-2 text-xs font-semibold text-white cursor-pointer"
                      >
                        Save Notes
                      </button>
                    </div>
                    <div>
                      <p className="text-xs font-semibold text-[#d8def0] mb-2">
                        Customer Orders ({orders.filter((o) => o.customerId === selectedCustomer.id).length})
                      </p>
                      <div className="space-y-2">
                        {orders
                          .filter((o) => o.customerId === selectedCustomer.id)
                          .map((o) => (
                            <button
                              key={o.id}
                              type="button"
                              onClick={() => setSelectedOrder(o)}
                              className="w-full rounded-lg border border-[rgba(148,163,184,0.12)] bg-[#090c14] p-2.5 text-left text-xs hover:border-[#7c3aed] cursor-pointer"
                            >
                              <div className="flex justify-between">
                                <span className="font-mono text-[#c4b5fd]">{o.orderNumber}</span>
                                <span className="font-mono tabular-nums text-[#f4f6fb]">
                                  {formatCurrency(o.totalAmount)}
                                </span>
                              </div>
                              <p className="mt-0.5 text-[#98a2b8] truncate">{o.projectTitle}</p>
                            </button>
                          ))}
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* PURCHASES TAB */}
        {tab === 'purchases' && (
          <div className="space-y-5">
            <div className="flex items-center gap-1 w-fit rounded-lg border border-[rgba(148,163,184,0.14)] bg-[#090c14] p-1">
              {(['all', 'succeeded', 'pending', 'refunded'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setPaymentFilter(st)}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium capitalize cursor-pointer ${
                    paymentFilter === st ? 'bg-[#2563eb] text-white' : 'text-[#98a2b8] hover:text-white'
                  }`}
                >
                  {st === 'succeeded' ? 'Paid' : st}
                </button>
              ))}
            </div>

            <div className="rounded-xl border border-[rgba(148,163,184,0.14)] bg-[#0e121c] overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[rgba(148,163,184,0.14)] text-[#7c87a0]">
                  <tr>
                    <th className="px-4 py-3 font-medium">Receipt</th>
                    <th className="px-4 py-3 font-medium">Order</th>
                    <th className="px-4 py-3 font-medium">Customer</th>
                    <th className="px-4 py-3 font-medium">Method</th>
                    <th className="px-4 py-3 font-medium">Reference</th>
                    <th className="px-4 py-3 font-medium">Status</th>
                    <th className="px-4 py-3 font-medium">Date</th>
                    <th className="px-4 py-3 font-medium text-right">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[rgba(148,163,184,0.08)]">
                  {filteredPayments.map((p) => (
                    <tr key={p.id} className="hover:bg-[#141928]">
                      <td className="px-4 py-3 font-mono text-[#93c5fd] whitespace-nowrap">
                        {p.receiptNumber}
                      </td>
                      <td className="px-4 py-3 font-mono text-[#c4b5fd] whitespace-nowrap">
                        {p.orderNumber}
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-medium text-[#f4f6fb]">{p.customerName}</p>
                        <p className="text-[#7c87a0]">{p.customerEmail}</p>
                      </td>
                      <td className="px-4 py-3 text-[#d8def0] capitalize whitespace-nowrap">
                        {p.method.replace('_', ' ')}
                      </td>
                      <td className="px-4 py-3 font-mono text-[#98a2b8] whitespace-nowrap">
                        {p.referenceCode}
                      </td>
                      <td className="px-4 py-3">
                        <PaymentStatusText status={p.status} />
                      </td>
                      <td className="px-4 py-3 font-mono text-[#7c87a0] whitespace-nowrap">
                        {formatDateShort(p.createdAt)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-[#f4f6fb] whitespace-nowrap">
                        {formatCurrency(p.amount)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* SERVICES TAB */}
        {tab === 'services' && (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
            {services.map((s) => (
              <div
                key={s.id}
                className="flex flex-col justify-between rounded-xl border border-[rgba(148,163,184,0.14)] bg-[#0e121c] p-5"
              >
                <div>
                  <div className="flex items-center justify-between text-xs text-[#98a2b8]">
                    <span>{s.category}</span>
                    <span className={s.active ? 'text-[#34d399]' : 'text-[#7c87a0]'}>
                      {s.active ? 'Live' : 'Hidden'}
                    </span>
                  </div>
                  <h3 className="mt-2 text-lg font-semibold text-[#f4f6fb]">{s.name}</h3>
                  <p className="mt-1 text-xs text-[#98a2b8] leading-relaxed">{s.description}</p>
                </div>
                <div className="mt-5 flex items-end justify-between border-t border-[rgba(148,163,184,0.12)] pt-4">
                  <div>
                    <p className="font-mono text-xl font-semibold tabular-nums text-[#f4f6fb]">
                      {formatPackagePrice(s.price)}
                    </p>
                    <p className="text-[11px] text-[#7c87a0]">
                      {s.deliveryDays} days · {s.revisions} revisions
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => openEditServiceModal(s)}
                      className="rounded-lg border border-[rgba(148,163,184,0.22)] px-3 py-1.5 text-xs font-medium text-[#d8def0] hover:border-[#7c3aed] cursor-pointer"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteService(s.id)}
                      aria-label={`Delete ${s.name}`}
                      className="rounded-lg border border-[rgba(248,113,113,0.25)] p-1.5 text-[#f87171] hover:bg-[#2a1216] cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* AUTOMATIONS TAB */}
        {tab === 'automations' && (
          <AdminAutomationsTab
            templates={templates}
            logs={automationLogs}
            config={automationConfig}
            onTemplateUpdated={(tpl) =>
              setTemplates((prev) => prev.map((t) => (t.id === tpl.id ? tpl : t)))
            }
            onEmailStatusRefreshed={(emailStatus) =>
              setAutomationConfig((prev) => ({
                ...prev,
                emailFrom: emailStatus.emailFrom,
                emailLive: emailStatus.configured || emailStatus.mockMode,
                emailStatus,
              }))
            }
          />
        )}

        {/* INQUIRIES TAB */}
        {tab === 'inquiries' && (
          <div className="rounded-xl border border-[rgba(148,163,184,0.14)] bg-[#0e121c] overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[rgba(148,163,184,0.14)] text-[#7c87a0]">
                <tr>
                  <th className="px-4 py-3 font-medium">Lead</th>
                  <th className="px-4 py-3 font-medium">Interest & Budget</th>
                  <th className="px-4 py-3 font-medium">Message</th>
                  <th className="px-4 py-3 font-medium">Date</th>
                  <th className="px-4 py-3 font-medium text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[rgba(148,163,184,0.08)]">
                {inquiries.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-10 text-center text-[#7c87a0]">
                      No project inquiries yet.
                    </td>
                  </tr>
                ) : (
                  inquiries.map((inq) => (
                    <tr key={inq.id} className="hover:bg-[#141928]">
                      <td className="px-4 py-3">
                        <p className="font-medium text-[#f4f6fb]">{inq.name}</p>
                        <p className="text-[#7c87a0]">{inq.email}</p>
                        <p className="font-mono text-[#98a2b8]">{inq.phone}</p>
                      </td>
                      <td className="px-4 py-3">
                        <p className="text-[#d8def0]">{inq.serviceInterest}</p>
                        <p className="font-mono text-[#9b6bff]">{inq.budgetRange}</p>
                      </td>
                      <td className="px-4 py-3 text-[#98a2b8] max-w-sm">{inq.message}</td>
                      <td className="px-4 py-3 font-mono text-[#7c87a0] whitespace-nowrap">
                        {formatDateShort(inq.createdAt)}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <select
                          aria-label={`Status for ${inq.name}`}
                          value={inq.status}
                          onChange={(e) =>
                            handleInquiryStatus(inq.id, e.target.value as InquiryRecord['status'])
                          }
                          className="rounded-md border border-[rgba(148,163,184,0.22)] bg-[#070910] px-2.5 py-1.5 text-xs text-[#f4f6fb]"
                        >
                          <option value="new">New</option>
                          <option value="contacted">Contacted</option>
                          <option value="converted">Converted</option>
                          <option value="archived">Archived</option>
                        </select>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}
      </main>

      {/* Order Drawer */}
      {selectedOrder && (
        <AdminOrderDrawer
          order={selectedOrder}
          onClose={() => setSelectedOrder(null)}
          onUpdated={(updatedOrder, newLogs) => {
            setOrders((prev) => prev.map((o) => (o.id === updatedOrder.id ? updatedOrder : o)));
            setSelectedOrder(updatedOrder);
            if (newLogs.length > 0) {
              setAutomationLogs((prev) => [...newLogs, ...prev]);
            }
            loadAdminDashboard();
          }}
        />
      )}

      {/* Service Package Modal */}
      {serviceModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label="Service package editor"
        >
          <form
            onSubmit={handleSaveService}
            className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-2xl border border-[rgba(148,163,184,0.22)] bg-[#0b0e17] p-6 space-y-4"
          >
            <div className="flex items-center justify-between border-b border-[rgba(148,163,184,0.14)] pb-3">
              <h2 className="text-lg font-semibold text-[#f4f6fb]">
                {editingService ? 'Edit Package' : 'New Service Package'}
              </h2>
              <button
                type="button"
                onClick={() => setServiceModalOpen(false)}
                className="text-[#98a2b8] hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="col-span-2">
                <label className="block text-xs text-[#98a2b8] mb-1">Package Name</label>
                <input
                  required
                  value={serviceDraft.name}
                  onChange={(e) => setServiceDraft({ ...serviceDraft, name: e.target.value })}
                  className="w-full rounded-lg border border-[rgba(148,163,184,0.2)] bg-[#070910] px-3 py-2 text-sm text-[#f4f6fb]"
                />
              </div>
              <div>
                <label className="block text-xs text-[#98a2b8] mb-1">Category</label>
                <input
                  required
                  value={serviceDraft.category}
                  onChange={(e) => setServiceDraft({ ...serviceDraft, category: e.target.value })}
                  className="w-full rounded-lg border border-[rgba(148,163,184,0.2)] bg-[#070910] px-3 py-2 text-sm text-[#f4f6fb]"
                />
              </div>
              <div>
                <label className="block text-xs text-[#98a2b8] mb-1">Price (₹ INR · 0 = Custom Price)</label>
                <input
                  type="number"
                  required
                  min={0}
                  value={serviceDraft.price}
                  onChange={(e) => setServiceDraft({ ...serviceDraft, price: Number(e.target.value) })}
                  className="w-full rounded-lg border border-[rgba(148,163,184,0.2)] bg-[#070910] px-3 py-2 text-sm font-mono text-[#f4f6fb]"
                />
              </div>
              <div>
                <label className="block text-xs text-[#98a2b8] mb-1">Delivery Days</label>
                <input
                  type="number"
                  required
                  min={1}
                  value={serviceDraft.deliveryDays}
                  onChange={(e) =>
                    setServiceDraft({ ...serviceDraft, deliveryDays: Number(e.target.value) })
                  }
                  className="w-full rounded-lg border border-[rgba(148,163,184,0.2)] bg-[#070910] px-3 py-2 text-sm font-mono text-[#f4f6fb]"
                />
              </div>
              <div>
                <label className="block text-xs text-[#98a2b8] mb-1">Revisions</label>
                <input
                  type="number"
                  required
                  min={0}
                  value={serviceDraft.revisions}
                  onChange={(e) =>
                    setServiceDraft({ ...serviceDraft, revisions: Number(e.target.value) })
                  }
                  className="w-full rounded-lg border border-[rgba(148,163,184,0.2)] bg-[#070910] px-3 py-2 text-sm font-mono text-[#f4f6fb]"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs text-[#98a2b8] mb-1">Short Tagline</label>
              <input
                required
                minLength={5}
                value={serviceDraft.tagline}
                onChange={(e) => setServiceDraft({ ...serviceDraft, tagline: e.target.value })}
                className="w-full rounded-lg border border-[rgba(148,163,184,0.2)] bg-[#070910] px-3 py-2 text-sm text-[#f4f6fb]"
              />
            </div>
            <div>
              <label className="block text-xs text-[#98a2b8] mb-1">Description</label>
              <textarea
                rows={3}
                required
                minLength={10}
                value={serviceDraft.description}
                onChange={(e) => setServiceDraft({ ...serviceDraft, description: e.target.value })}
                className="w-full rounded-lg border border-[rgba(148,163,184,0.2)] bg-[#070910] px-3 py-2 text-sm text-[#f4f6fb]"
              />
            </div>
            <div>
              <label className="block text-xs text-[#98a2b8] mb-1">
                Features (one per line)
              </label>
              <textarea
                rows={4}
                required
                value={serviceDraft.featuresText}
                onChange={(e) => setServiceDraft({ ...serviceDraft, featuresText: e.target.value })}
                className="w-full rounded-lg border border-[rgba(148,163,184,0.2)] bg-[#070910] px-3 py-2 text-sm text-[#f4f6fb]"
              />
            </div>
            <div className="flex gap-6 text-xs text-[#d8def0]">
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={serviceDraft.featured}
                  onChange={(e) => setServiceDraft({ ...serviceDraft, featured: e.target.checked })}
                  className="accent-[#7c3aed]"
                />
                Featured package
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={serviceDraft.active}
                  onChange={(e) => setServiceDraft({ ...serviceDraft, active: e.target.checked })}
                  className="accent-[#2563eb]"
                />
                Visible on storefront
              </label>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setServiceModalOpen(false)}
                className="rounded-lg border border-[rgba(148,163,184,0.22)] px-4 py-2 text-xs text-[#d8def0] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="brand-accent-gradient rounded-lg px-4 py-2 text-xs font-semibold text-white cursor-pointer"
              >
                Save Package
              </button>
            </div>
          </form>
        </div>
      )}

      {resetConfirmCustomer && (
        <ResetPasswordConfirmModal
          customer={resetConfirmCustomer}
          busy={accountActionBusy}
          error={accountActionError}
          onCancel={() => {
            setResetConfirmCustomer(null);
            setAccountActionError('');
          }}
          onConfirm={handleConfirmResetPassword}
        />
      )}

      {tempPasswordResult && (
        <TempPasswordResultModal
          customer={tempPasswordResult.customer}
          temporaryPassword={tempPasswordResult.temporaryPassword}
          onClose={() => setTempPasswordResult(null)}
        />
      )}

      {deleteLoginCustomer && (
        <DeleteLoginConfirmModal
          customer={deleteLoginCustomer}
          orderCount={orders.filter((o) => o.customerId === deleteLoginCustomer.id).length}
          busy={accountActionBusy}
          error={accountActionError}
          onCancel={() => {
            setDeleteLoginCustomer(null);
            setAccountActionError('');
          }}
          onConfirm={handleConfirmDeleteLogin}
        />
      )}
    </div>
  );
}

import { useState, type FormEvent } from 'react';
import {
  ArrowRight,
  ArrowUpRight,
  Check,
  Mail,
  MessageCircle,
  Send,
} from 'lucide-react';
import type { ServicePackage } from '../shared/types';
import { formatPackagePrice } from '../utils/agencyLogic';
import { apiFetch } from '../utils/api';
import { SafeImage } from './SafeImage';
import { BrandLogoMark, BrandLogoShowcase } from './BrandLogo';

interface AgencyShowcaseProps {
  services: ServicePackage[];
  loadingServices: boolean;
  onSelectService: (service: ServicePackage) => void;
  onOpenPortal: () => void;
  onOpenOwner: () => void;
}

const CASE_STUDIES = [
  {
    id: 'veltrax',
    client: 'Veltrax Labs',
    domain: 'B2B SaaS Platform · 2026',
    title: 'Client Operations Portal & Automated Billing',
    summary:
      'Replaced manual spreadsheet onboarding with a full-stack client dashboard, receipt invoicing, and instant WhatsApp sprint milestones.',
    metrics: '+162% Faster Client Onboarding · ₹2.5Cr Tracked Revenue',
    image: '/src/assets/images/case_fintech_platform_1797949688397.jpg',
  },
  {
    id: 'nordic-atelier',
    client: 'Nordic Atelier',
    domain: 'Headless Commerce · 2026',
    title: 'Flagship Storefront With Instant Order Dispatch',
    summary:
      'Custom obsidian commerce storefront wired to automated payment receipts and delivery-ready customer notifications across mobile and email.',
    metrics: '+44% Repeat Checkout Rate · 100% Automated Confirmations',
    image: '/src/assets/images/case_ecommerce_commerce_1797949689042.jpg',
  },
  {
    id: 'kestrel-pay',
    client: 'Kestrel Pay',
    domain: 'Operations Console · 2026',
    title: 'Unified Admin Analytics & Workflow Engine',
    summary:
      'High-density finance command center linking customer CRM records, purchase ledgers, CSV compliance exports, and live notification rules.',
    metrics: '18 Hours Saved Weekly · Zero Missed Delivery Alerts',
    image: '/src/assets/images/case_automation_workflow_1797949686723.jpg',
  },
];

const TESTIMONIALS = [
  {
    quote:
      'Before working with PRGZ SOLVEY our quotes lived across WhatsApp threads and loose PDFs. Now every customer gets an instant confirmation, receipt, and delivery alert while our team runs everything from one admin view.',
    name: 'Rohan Mehta',
    role: 'Co-Founder, Veltrax Labs',
    outcome: 'Cut client onboarding from 4 days to under 3 hours.',
  },
  {
    quote:
      'The storefront and backend felt built by an in-house staff engineering team. Our customers love seeing real progress in the portal, and we closed our first 40 orders without a single missed update.',
    name: 'Maya Krishnan',
    role: 'Managing Director, Nordic Atelier',
    outcome: '44% lift in repeat client orders in 90 days.',
  },
  {
    quote:
      'Clean code, clear weekly milestones, and an admin console our finance team actually enjoys opening every morning. The automated payment and handoff notifications paid for the build in month one.',
    name: 'Daniel Brooks',
    role: 'Head of Operations, Kestrel Pay',
    outcome: '18 hours of manual status reporting saved per week.',
  },
];

const AUTOMATION_FLOW = [
  {
    step: '01',
    title: 'Order Received',
    trigger: 'Immediately on booking submission',
    description:
      'Logs the order in real time and sends a branded WhatsApp and email confirmation to the customer while alerting the Owner Website for review.',
  },
  {
    step: '02',
    title: 'Owner Approves & Payment Unlocks',
    trigger: 'When the owner clicks Approve inside /owner',
    description:
      'Payment stays locked until owner approval. Once approved, the customer receives a live alert and can pay in Indian Rupees (₹) via UPI, Card, or Bank Transfer.',
  },
  {
    step: '03',
    title: 'Payment Verified & Order Ready',
    trigger: 'On payment settlement & final delivery',
    description:
      'Generates a numbered GST-ready receipt, updates live INR revenue charts, and fires automatic WhatsApp + Email alerts when the order is ready for handoff.',
  },
];

export function AgencyShowcase({
  services,
  loadingServices,
  onSelectService,
  onOpenPortal,
  onOpenOwner,
}: AgencyShowcaseProps) {
  const [selectedCategory, setSelectedCategory] = useState<string>('All');
  const [inquiryForm, setInquiryForm] = useState({
    name: '',
    email: '',
    phone: '',
    company: '',
    serviceInterest: 'Full-Stack Web Platform',
    budgetRange: '₹50,000 – ₹1,00,000',
    message: '',
  });
  const [submitting, setSubmitting] = useState(false);
  const [inquiryError, setInquiryError] = useState('');
  const [inquirySuccess, setInquirySuccess] = useState('');

  const categories = ['All', ...Array.from(new Set(services.map((s) => s.category)))];
  const visibleServices =
    selectedCategory === 'All'
      ? services
      : services.filter((s) => s.category === selectedCategory);

  async function handleInquirySubmit(e: FormEvent) {
    e.preventDefault();
    setInquiryError('');
    setInquirySuccess('');
    setSubmitting(true);
    try {
      await apiFetch('/api/public/inquiries', {
        method: 'POST',
        body: JSON.stringify(inquiryForm),
      });
      setInquirySuccess(
        'Project brief received. Our lead architect will respond via email and WhatsApp within one business day.'
      );
      setInquiryForm({
        name: '',
        email: '',
        phone: '',
        company: '',
        serviceInterest: 'Full-Stack Web Platform',
        budgetRange: '₹50,000 – ₹1,00,000',
        message: '',
      });
    } catch (err) {
      setInquiryError(
        err instanceof Error ? err.message : 'Unable to send inquiry right now.'
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="bg-[#06070b] text-[#f4f6fb]">
      {/* Hero Section */}
      <section className="hero-radial-wash relative border-b border-[rgba(148,163,184,0.12)]">
        <div className="mx-auto max-w-[1280px] px-5 sm:px-8 pt-12 pb-16 lg:pt-16 lg:pb-20">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
            <div className="lg:col-span-6 flex flex-col justify-center">
              <p className="text-sm font-medium text-[#c4b5fd] mb-4">
                Full-Stack Engineering Studio · Design to Deployment
              </p>
              <h1
                className="text-[clamp(2.35rem,4.4vw,3.75rem)] font-bold leading-[1.07] tracking-[-0.03em] text-[#f4f6fb]"
                style={{ textWrap: 'balance' }}
              >
                Digital products built for clients who expect{' '}
                <span className="brand-text-gradient">complete delivery.</span>
              </h1>
              <p className="mt-6 max-w-xl text-[16px] leading-[1.65] text-[#98a2b8]">
                PRGZ SOLVEY designs, engineers, and hands over complete web platforms—pairing
                custom frontends, secure backend APIs, client portals, admin dashboards, and
                automated WhatsApp and email order workflows in one unified system.
              </p>
              <div className="mt-8 flex flex-wrap items-center gap-4">
                <button
                  type="button"
                  onClick={() => {
                    if (services[1]) onSelectService(services[1]);
                    else if (services[0]) onSelectService(services[0]);
                  }}
                  className="brand-accent-gradient inline-flex items-center gap-2 rounded-lg px-6 py-3 text-sm font-semibold text-white transition-all cursor-pointer whitespace-nowrap shrink-0"
                >
                  Book a Project
                  <ArrowRight className="w-4 h-4" />
                </button>
                <a
                  href="#services"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[rgba(148,163,184,0.22)] px-5 py-3 text-sm font-medium text-[#d8def0] hover:bg-[#101420] hover:border-[rgba(148,163,184,0.38)] transition-colors whitespace-nowrap shrink-0"
                >
                  View Packages
                </a>
              </div>
              <p className="mt-7 text-xs text-[#7c87a0]">
                All pricing in INR (₹) · Real-time order tracking · Payment unlocks after owner approval
              </p>
            </div>

            <div className="lg:col-span-6 relative">
              <BrandLogoShowcase />
            </div>
          </div>

          {/* 4-column KPI strip directly below hero split */}
          <div className="mt-12 grid grid-cols-2 lg:grid-cols-4 gap-6 border-t border-[rgba(148,163,184,0.12)] pt-8">
            <div>
              <p className="font-mono text-2xl sm:text-3xl font-semibold tabular-nums text-[#f4f6fb]">
                60+
              </p>
              <p className="mt-1 text-sm text-[#98a2b8]">Client platforms shipped</p>
            </div>
            <div>
              <p className="font-mono text-2xl sm:text-3xl font-semibold tabular-nums text-[#f4f6fb]">
                98%
              </p>
              <p className="mt-1 text-sm text-[#98a2b8]">On-schedule milestone handoff</p>
            </div>
            <div>
              <p className="font-mono text-2xl sm:text-3xl font-semibold tabular-nums text-[#f4f6fb]">
                14 Days
              </p>
              <p className="mt-1 text-sm text-[#98a2b8]">Median launch turnaround</p>
            </div>
            <div>
              <p className="font-mono text-2xl sm:text-3xl font-semibold tabular-nums text-[#f4f6fb]">
                3 Alerts
              </p>
              <p className="mt-1 text-sm text-[#98a2b8]">Automated WhatsApp & email triggers</p>
            </div>
          </div>
        </div>
      </section>

      {/* Services & Pricing Packages */}
      <section id="services" className="mx-auto max-w-[1280px] px-5 sm:px-8 py-20 lg:py-24">
        <div className="mb-10 space-y-6">
          <div className="max-w-2xl">
            <h2 className="text-3xl sm:text-4xl font-bold text-[#f4f6fb]">
              Agency packages built for handoff
            </h2>
            <p className="mt-3 text-[15px] leading-relaxed text-[#98a2b8]">
              Select a fixed-scope build below to launch your project immediately. Every package
              includes database setup, responsive engineering, and automated client status alerts.
            </p>
          </div>
          <div
            role="tablist"
            aria-label="Filter service packages"
            className="flex flex-nowrap overflow-x-auto items-center gap-1 rounded-lg border border-[rgba(148,163,184,0.14)] bg-[#0c0f17] p-1 w-fit max-w-full"
          >
            {categories.map((cat) => (
              <button
                key={cat}
                role="tab"
                type="button"
                aria-selected={selectedCategory === cat}
                onClick={() => setSelectedCategory(cat)}
                className={`rounded-md px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  selectedCategory === cat
                    ? 'bg-[#7c3aed] text-white'
                    : 'text-[#98a2b8] hover:text-[#f4f6fb]'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>

        {loadingServices ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {[1, 2, 3].map((n) => (
              <div
                key={n}
                className="h-80 rounded-xl border border-[rgba(148,163,184,0.12)] bg-[#0e121c] animate-pulse"
              />
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {visibleServices.map((service, idx) => (
              <article
                key={service.id}
                className={`flex flex-col justify-between rounded-xl border p-6 transition-colors ${
                  service.featured
                    ? 'border-[#7c3aed]/45 bg-gradient-to-b from-[#131126] to-[#0d101b]'
                    : 'border-[rgba(148,163,184,0.14)] bg-[#0e121c] hover:border-[rgba(148,163,184,0.28)]'
                }`}
              >
                <div>
                  <p className="text-xs text-[#98a2b8]">
                    <span>0{idx + 1}. {service.category}</span>
                    <span className="mx-1.5" aria-hidden="true">·</span>
                    <span>{service.deliveryDays} Days</span>
                    <span className="mx-1.5" aria-hidden="true">·</span>
                    <span>{service.revisions} Revisions</span>
                  </p>
                  <h3 className="mt-3 text-xl font-semibold text-[#f4f6fb]">
                    {service.name}
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-[#98a2b8]">
                    {service.description}
                  </p>

                  <div className="mt-6 border-t border-[rgba(148,163,184,0.12)] pt-5">
                    <ul className="space-y-2.5 text-sm text-[#d8def0]">
                      {service.features.map((feat) => (
                        <li key={feat} className="flex items-start gap-2.5">
                          <Check className="mt-0.5 h-4 w-4 shrink-0 text-[#9b6bff]" aria-hidden="true" />
                          <span>{feat}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>

                <div className="mt-8 flex items-end justify-between gap-4 border-t border-[rgba(148,163,184,0.12)] pt-5">
                  <div>
                    <p className="text-xs text-[#7c87a0]">
                      {service.price > 0 ? 'Starting price' : 'Flexible quote'}
                    </p>
                    <p className="font-mono text-2xl font-semibold tabular-nums text-[#f4f6fb]">
                      {formatPackagePrice(service.price)}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onSelectService(service)}
                    className={`rounded-lg px-4 py-2.5 text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      service.featured
                        ? 'brand-accent-gradient text-white'
                        : 'border border-[rgba(148,163,184,0.24)] bg-[#141928] text-[#f4f6fb] hover:border-[#7c3aed]/70 hover:bg-[#1a1f33]'
                    }`}
                  >
                    Order Package
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      {/* Case Studies / Selected Work */}
      <section
        id="work"
        className="border-y border-[rgba(148,163,184,0.12)] bg-[#090c14] py-20 lg:py-24"
      >
        <div className="mx-auto max-w-[1280px] px-5 sm:px-8">
          <div className="max-w-2xl mb-12">
            <h2 className="text-3xl sm:text-4xl font-bold text-[#f4f6fb]">
              Selected client deliveries
            </h2>
            <p className="mt-3 text-[15px] leading-relaxed text-[#98a2b8]">
              Real commercial builds delivered with client dashboards, admin analytics, and
              automated customer messaging.
            </p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-7">
            {CASE_STUDIES.map((study) => (
              <article key={study.id} className="group flex flex-col">
                <div className="aspect-[4/3] overflow-hidden rounded-xl border border-[rgba(148,163,184,0.14)] bg-[#0f1320]">
                  <SafeImage
                    src={study.image}
                    alt={`${study.client} — ${study.title}`}
                    className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                    fallbackTitle={study.client}
                  />
                </div>
                <p className="mt-5 text-xs text-[#98a2b8]">
                  <span>{study.client}</span>
                  <span className="mx-1.5" aria-hidden="true">·</span>
                  <span>{study.domain}</span>
                </p>
                <h3 className="mt-2 text-lg font-semibold text-[#f4f6fb]">
                  {study.title}
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-[#98a2b8]">
                  {study.summary}
                </p>
                <p className="mt-4 font-mono text-xs tabular-nums text-[#93c5fd]">
                  {study.metrics}
                </p>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* Automated Workflow & Delivery Process */}
      <section id="process" className="mx-auto max-w-[1280px] px-5 sm:px-8 py-20 lg:py-24">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-14 items-stretch">
          <div className="lg:col-span-6 flex flex-col justify-between">
            <div>
              <h2 className="text-3xl sm:text-4xl font-bold text-[#f4f6fb]">
                Automated WhatsApp and email updates at every milestone
              </h2>
              <p className="mt-4 text-[15px] leading-relaxed text-[#98a2b8]">
                Every order submitted through PRGZ SOLVEY runs through our backend automation
                dispatcher—keeping buyers informed the second they book, pay, or receive a
                completed build.
              </p>

              <div className="mt-8 divide-y divide-[rgba(148,163,184,0.12)] border-y border-[rgba(148,163,184,0.12)]">
                {AUTOMATION_FLOW.map((item) => (
                  <div key={item.step} className="py-5">
                    <div className="flex items-baseline justify-between gap-4">
                      <h3 className="text-base font-semibold text-[#f4f6fb]">
                        {item.step}. {item.title}
                      </h3>
                      <span className="text-xs text-[#9b6bff] whitespace-nowrap shrink-0">
                        WhatsApp · Email
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-[#7c87a0]">{item.trigger}</p>
                    <p className="mt-2 text-sm leading-relaxed text-[#98a2b8]">
                      {item.description}
                    </p>
                  </div>
                ))}
              </div>
            </div>

            <div className="mt-8 flex flex-wrap gap-6 text-sm font-medium">
              <button
                type="button"
                onClick={onOpenPortal}
                className="inline-flex items-center gap-1.5 text-[#c4b5fd] hover:text-white transition-colors cursor-pointer"
              >
                Open Client Portal
                <ArrowUpRight className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={onOpenOwner}
                className="inline-flex items-center gap-1.5 text-[#93c5fd] hover:text-white transition-colors cursor-pointer"
              >
                Open Owner Website (/owner)
                <ArrowUpRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="lg:col-span-6 flex flex-col gap-5">
            <div className="min-h-[280px] flex-1 overflow-hidden rounded-xl border border-[rgba(148,163,184,0.14)] bg-[#0c0f17]">
              <SafeImage
                src="/src/assets/images/studio_team_workspace_1797949688789.jpg"
                alt="PRGZ SOLVEY executive boardroom with dark timber walls and blue evening skyline"
                className="h-full w-full object-cover"
                fallbackTitle="PRGZ SOLVEY Studio Operations"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="rounded-xl border border-[rgba(148,163,184,0.14)] bg-[#0e121c] p-5">
                <MessageCircle className="w-5 h-5 text-[#9b6bff] mb-2.5" aria-hidden="true" />
                <h4 className="text-sm font-semibold text-[#f4f6fb]">WhatsApp Dispatch</h4>
                <p className="mt-1.5 text-xs leading-relaxed text-[#98a2b8]">
                  Supports live WhatsApp Cloud API credentials plus instant one-click prefilled
                  launch links inside the admin log.
                </p>
              </div>
              <div className="rounded-xl border border-[rgba(148,163,184,0.14)] bg-[#0e121c] p-5">
                <Mail className="w-5 h-5 text-[#5b93ff] mb-2.5" aria-hidden="true" />
                <h4 className="text-sm font-semibold text-[#f4f6fb]">Transactional Email</h4>
                <p className="mt-1.5 text-xs leading-relaxed text-[#98a2b8]">
                  Customizable subject lines and templates for order receipts, payment alerts, and
                  final deliverable handoff.
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Client Testimonials */}
      <section className="border-t border-[rgba(148,163,184,0.12)] bg-[#090c14] py-20 lg:py-24">
        <div className="mx-auto max-w-[1280px] px-5 sm:px-8">
          <div className="max-w-2xl mb-12">
            <h2 className="text-3xl sm:text-4xl font-bold text-[#f4f6fb]">
              Client outcomes
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
            {TESTIMONIALS.map((item) => (
              <blockquote
                key={item.name}
                className="flex flex-col justify-between border-t border-[rgba(148,163,184,0.2)] pt-6"
              >
                <p className="text-[15px] leading-relaxed text-[#d8def0]">
                  “{item.quote}”
                </p>
                <footer className="mt-6">
                  <p className="text-sm font-semibold text-[#f4f6fb]">{item.name}</p>
                  <p className="text-xs text-[#98a2b8]">{item.role}</p>
                  <p className="mt-2 font-mono text-xs text-[#9b6bff]">{item.outcome}</p>
                </footer>
              </blockquote>
            ))}
          </div>
        </div>
      </section>

      {/* Project Inquiry Form */}
      <section
        id="contact"
        className="border-t border-[rgba(148,163,184,0.12)] bg-[#06070b] py-20 lg:py-24"
      >
        <div className="mx-auto max-w-[1280px] px-5 sm:px-8 grid grid-cols-1 lg:grid-cols-12 gap-12">
          <div className="lg:col-span-5">
            <h2 className="text-3xl sm:text-4xl font-bold text-[#f4f6fb]">
              Request a custom build
            </h2>
            <p className="mt-4 text-[15px] leading-relaxed text-[#98a2b8]">
              Need something tailored beyond our fixed packages? Share your timeline and goals.
              Every inquiry enters our admin CRM pipeline immediately for fast turnaround.
            </p>
            <div className="mt-8 space-y-3 text-sm text-[#98a2b8]">
              <p>
                Direct Desk: <span className="text-[#f4f6fb]">hello@prgzsolvey.agency</span>
              </p>
              <p>
                Response Time: <span className="text-[#f4f6fb]">Under 24 hours</span>
              </p>
              <p>
                Delivery Model: <span className="text-[#f4f6fb]">Frontend · Backend · Database · Automations</span>
              </p>
            </div>
          </div>

          <form
            onSubmit={handleInquirySubmit}
            className="lg:col-span-7 rounded-xl border border-[rgba(148,163,184,0.14)] bg-[#0e121c] p-6 sm:p-8"
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="inq-name" className="block text-xs font-medium text-[#98a2b8] mb-1.5">
                  Full Name
                </label>
                <input
                  id="inq-name"
                  type="text"
                  required
                  value={inquiryForm.name}
                  onChange={(e) => setInquiryForm({ ...inquiryForm, name: e.target.value })}
                  placeholder="Priya Sharma"
                  className="w-full rounded-lg border border-[rgba(148,163,184,0.2)] bg-[#070910] px-3.5 py-2.5 text-sm text-[#f4f6fb] placeholder:text-[#5c657c] focus:border-[#7c3aed] focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="inq-email" className="block text-xs font-medium text-[#98a2b8] mb-1.5">
                  Work Email
                </label>
                <input
                  id="inq-email"
                  type="email"
                  required
                  value={inquiryForm.email}
                  onChange={(e) => setInquiryForm({ ...inquiryForm, email: e.target.value })}
                  placeholder="priya@company.com"
                  className="w-full rounded-lg border border-[rgba(148,163,184,0.2)] bg-[#070910] px-3.5 py-2.5 text-sm text-[#f4f6fb] placeholder:text-[#5c657c] focus:border-[#7c3aed] focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="inq-phone" className="block text-xs font-medium text-[#98a2b8] mb-1.5">
                  WhatsApp Number
                </label>
                <input
                  id="inq-phone"
                  type="tel"
                  required
                  value={inquiryForm.phone}
                  onChange={(e) => setInquiryForm({ ...inquiryForm, phone: e.target.value })}
                  placeholder="+91 98765 43210"
                  className="w-full rounded-lg border border-[rgba(148,163,184,0.2)] bg-[#070910] px-3.5 py-2.5 text-sm text-[#f4f6fb] placeholder:text-[#5c657c] focus:border-[#7c3aed] focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="inq-company" className="block text-xs font-medium text-[#98a2b8] mb-1.5">
                  Company (optional)
                </label>
                <input
                  id="inq-company"
                  type="text"
                  value={inquiryForm.company}
                  onChange={(e) => setInquiryForm({ ...inquiryForm, company: e.target.value })}
                  placeholder="Northstar Ventures"
                  className="w-full rounded-lg border border-[rgba(148,163,184,0.2)] bg-[#070910] px-3.5 py-2.5 text-sm text-[#f4f6fb] placeholder:text-[#5c657c] focus:border-[#7c3aed] focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="inq-service" className="block text-xs font-medium text-[#98a2b8] mb-1.5">
                  Service Interest
                </label>
                <select
                  id="inq-service"
                  value={inquiryForm.serviceInterest}
                  onChange={(e) =>
                    setInquiryForm({ ...inquiryForm, serviceInterest: e.target.value })
                  }
                  className="w-full rounded-lg border border-[rgba(148,163,184,0.2)] bg-[#070910] px-3.5 py-2.5 text-sm text-[#f4f6fb] focus:border-[#7c3aed] focus:outline-none"
                >
                  {services.map((s) => (
                    <option key={s.id} value={s.name}>
                      {s.name}
                    </option>
                  ))}
                  <option value="Custom Enterprise Architecture">Custom Enterprise Architecture</option>
                </select>
              </div>
              <div>
                <label htmlFor="inq-budget" className="block text-xs font-medium text-[#98a2b8] mb-1.5">
                  Estimated Budget
                </label>
                <select
                  id="inq-budget"
                  value={inquiryForm.budgetRange}
                  onChange={(e) =>
                    setInquiryForm({ ...inquiryForm, budgetRange: e.target.value })
                  }
                  className="w-full rounded-lg border border-[rgba(148,163,184,0.2)] bg-[#070910] px-3.5 py-2.5 text-sm text-[#f4f6fb] focus:border-[#7c3aed] focus:outline-none"
                >
                  <option value="₹25,000 – ₹50,000">₹25,000 – ₹50,000</option>
                  <option value="₹50,000 – ₹1,00,000">₹50,000 – ₹1,00,000</option>
                  <option value="₹1,00,000 – ₹2,50,000">₹1,00,000 – ₹2,50,000</option>
                  <option value="₹2,50,000+">₹2,50,000+</option>
                </select>
              </div>
            </div>

            <div className="mt-4">
              <label htmlFor="inq-msg" className="block text-xs font-medium text-[#98a2b8] mb-1.5">
                Project Summary
              </label>
              <textarea
                id="inq-msg"
                rows={4}
                required
                minLength={10}
                value={inquiryForm.message}
                onChange={(e) => setInquiryForm({ ...inquiryForm, message: e.target.value })}
                placeholder="Tell us what you are building, desired features, and target launch window."
                className="w-full rounded-lg border border-[rgba(148,163,184,0.2)] bg-[#070910] px-3.5 py-2.5 text-sm text-[#f4f6fb] placeholder:text-[#5c657c] focus:border-[#7c3aed] focus:outline-none"
              />
            </div>

            {inquiryError && (
              <p className="mt-3 text-sm text-[#f87171]" role="alert">
                {inquiryError}
              </p>
            )}
            {inquirySuccess && (
              <p className="mt-3 text-sm text-[#34d399]" role="status">
                {inquirySuccess}
              </p>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="brand-accent-gradient mt-6 inline-flex items-center gap-2 rounded-lg px-5 py-2.5 text-sm font-semibold text-white transition-all cursor-pointer disabled:opacity-60"
            >
              <Send className="w-4 h-4" />
              {submitting ? 'Sending Brief…' : 'Send Project Brief'}
            </button>
          </form>
        </div>
      </section>

      {/* Quiet Footer */}
      <footer className="border-t border-[rgba(148,163,184,0.12)] bg-[#06070b] py-10">
        <div className="mx-auto max-w-[1280px] px-5 sm:px-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-sm text-[#7c87a0]">
          <p className="inline-flex items-center gap-2 font-semibold tracking-[0.06em] text-[#d8def0]">
            <BrandLogoMark size={22} />
            PRGZ SOLVEY
          </p>
          <div className="flex flex-wrap items-center gap-6">
            <a href="#services" className="hover:text-[#f4f6fb] transition-colors">Services</a>
            <a href="#work" className="hover:text-[#f4f6fb] transition-colors">Work</a>
            <button type="button" onClick={onOpenPortal} className="hover:text-[#f4f6fb] transition-colors cursor-pointer">
              Client Portal
            </button>
            <button type="button" onClick={onOpenOwner} className="hover:text-[#f4f6fb] transition-colors cursor-pointer">
              Owner Website (/owner)
            </button>
          </div>
          <p>© {new Date().getFullYear()} PRGZ SOLVEY</p>
        </div>
      </footer>
    </main>
  );
}

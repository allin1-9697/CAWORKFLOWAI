import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import {
  ArrowRight,
  Bot,
  Briefcase,
  Building2,
  Calculator,
  CalendarClock,
  Check,
  ChevronRight,
  FileCheck2,
  FileText,
  Globe,
  Landmark,
  Lock,
  Menu,
  Receipt,
  Scale,
  ShieldCheck,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { motion } from 'motion/react';
import React, { useState } from 'react';
import { db, handleFirestoreError, OperationType, signInWithGoogle } from '../lib/firebase';
import { PLAN_CATALOG } from '../lib/plans';
import { demoLeadSchema, makeSafeId } from '../lib/validators';
import type { PublicPageId } from '../types/ca360';

interface PublicWebsiteProps {
  currentPage: PublicPageId;
  onNavigate: (page: PublicPageId) => void;
  onEnterWorkspace: () => void;
  isAuthenticated: boolean;
  userEmail?: string | null;
}

type AccentTone = 'teal' | 'cobalt' | 'indigo' | 'amber';

const TONE_STYLES: Record<
  AccentTone,
  {
    iconBg: string;
    iconText: string;
    cardHover: string;
    topBar: string;
    tintCard: string;
    label: string;
  }
> = {
  teal: {
    iconBg: 'bg-teal-100/80',
    iconText: 'text-[#0F766E]',
    cardHover: 'hover:border-teal-400',
    topBar: 'border-t-2 border-t-[#0D9488]',
    tintCard: 'bg-teal-50/55 border-teal-200/80',
    label: 'text-[#0F766E]',
  },
  cobalt: {
    iconBg: 'bg-sky-100/90',
    iconText: 'text-[#1D4ED8]',
    cardHover: 'hover:border-sky-400',
    topBar: 'border-t-2 border-t-[#2563EB]',
    tintCard: 'bg-sky-50/55 border-sky-200/80',
    label: 'text-[#1D4ED8]',
  },
  indigo: {
    iconBg: 'bg-indigo-100/80',
    iconText: 'text-[#4338CA]',
    cardHover: 'hover:border-indigo-400',
    topBar: 'border-t-2 border-t-[#4F46E5]',
    tintCard: 'bg-indigo-50/55 border-indigo-200/80',
    label: 'text-[#4338CA]',
  },
  amber: {
    iconBg: 'bg-amber-100/85',
    iconText: 'text-[#B45309]',
    cardHover: 'hover:border-amber-400',
    topBar: 'border-t-2 border-t-[#D97706]',
    tintCard: 'bg-amber-50/60 border-amber-200/80',
    label: 'text-[#B45309]',
  },
};

const FEATURE_MODULES: Array<{
  title: string;
  desc: string;
  tone: AccentTone;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  {
    title: 'A. CA Firm Management',
    desc: 'ICAI FRN profile, branches, partner & article roles, attendance, and workload allocation.',
    tone: 'teal',
    icon: Building2,
  },
  {
    title: 'B. Client CRM',
    desc: 'Individual, LLP, Company & Trust masters, PAN/GSTIN/CIN validation, KYC status, and Excel bulk import.',
    tone: 'cobalt',
    icon: Users,
  },
  {
    title: 'C. GST Workflows',
    desc: 'GSTR-1, GSTR-3B, GSTR-9/9C tracking, automated Books vs GSTR-2B ITC reconciliation, and notice drafts.',
    tone: 'indigo',
    icon: Receipt,
  },
  {
    title: 'D. Income Tax & TDS',
    desc: 'ITR-1 to ITR-7, Form 3CD, Old vs New Regime 115BAC tax engine, AIS/26AS checks, and Advance Tax.',
    tone: 'amber',
    icon: Calculator,
  },
  {
    title: 'E. Audit & Assurance',
    desc: 'Statutory, Internal, Tax, Concurrent & Bank audit checklists, risk ratings, and working paper logs.',
    tone: 'teal',
    icon: Scale,
  },
  {
    title: 'F. MCA & Corporate ROC',
    desc: 'Company/LLP master, Director DIN & DSC expiry tracking, AOC-4/MGT-7 calendars, and resolutions.',
    tone: 'cobalt',
    icon: Landmark,
  },
  {
    title: 'G. Accounting & Ledger',
    desc: 'Double-entry vouchers, bank reconciliation flags, Trial Balance, P&L, and Excel/PDF exports.',
    tone: 'indigo',
    icon: Briefcase,
  },
  {
    title: 'H. Payroll & Statutory',
    desc: 'Monthly salary runs, PF/ESI tracking, TDS deductions, and Form 16 readiness.',
    tone: 'amber',
    icon: Wallet,
  },
  {
    title: 'I. Intelligent Documents',
    desc: 'Multimodal OCR extraction for GST invoices, 26AS, and KYC with mandatory human verification.',
    tone: 'teal',
    icon: FileText,
  },
  {
    title: 'J. Task & Escalations',
    desc: 'Recurring statutory tasks, priority queues, overdue tracking, and branch workload metrics.',
    tone: 'cobalt',
    icon: CalendarClock,
  },
  {
    title: 'K. Branded Client Portal',
    desc: 'Isolated client login for document uploads, pending requirements, report downloads, and invoices.',
    tone: 'indigo',
    icon: Globe,
  },
  {
    title: 'L. Practice Billing',
    desc: 'Client fee invoicing with 18% GST calculation, PDF tax invoices, and overdue fee recovery.',
    tone: 'amber',
    icon: FileCheck2,
  },
];

const AGENT_SHOWCASE: Array<{ name: string; role: string; detail: string; tone: AccentTone }> = [
  { name: 'Chief AI Manager', role: 'Central Practice Orchestrator', detail: 'Routes user queries across 11 domain specialists and enforces partner approval gates.', tone: 'teal' },
  { name: 'GST AI Agent', role: 'Indirect Tax Specialist', detail: 'Reconciles Purchase Register vs GSTR-2B, flags missing invoices, and drafts ASMT-10 replies.', tone: 'cobalt' },
  { name: 'Income Tax AI Agent', role: 'Direct Tax & Regime Analyst', detail: 'Compares Old vs New Regime u/s 115BAC, checks 26AS/AIS variances, and prepares Form 3CD notes.', tone: 'indigo' },
  { name: 'Audit AI Agent', role: 'Assurance & Working Papers', detail: 'Generates CARO 2020 & SA-aligned audit checklists and structures observation drafts.', tone: 'amber' },
  { name: 'Accounting AI Agent', role: 'Bookkeeping & Ledger Control', detail: 'Classifies vouchers, detects duplicate entries, and supports bank reconciliation.', tone: 'teal' },
  { name: 'Document Intelligence Agent', role: 'Multimodal OCR Engine', detail: 'Extracts PAN, GSTIN, HSN, and invoice totals from PDFs and scans for human verification.', tone: 'cobalt' },
  { name: 'Client Communication Agent', role: 'Follow-Up & Reminder Drafter', detail: 'Drafts email and WhatsApp document checklists with explicit staff sign-off.', tone: 'indigo' },
  { name: 'Compliance Calendar Agent', role: 'Statutory Deadline Tracker', detail: 'Monitors GSTR-1, GSTR-3B, TDS, Advance Tax, and ROC due dates with escalation rules.', tone: 'amber' },
  { name: 'Research Agent', role: 'Regulatory Knowledge Grounding', detail: 'Searches live CBDT, CBIC, MCA, ICAI, RBI, EPFO, and ESIC circulars with citations.', tone: 'teal' },
  { name: 'HR & Staff Agent', role: 'Workload & Article Allocation', detail: 'Balances active client tasks across partners, tax managers, and article assistants.', tone: 'cobalt' },
  { name: 'Business Growth Agent', role: 'Practice Revenue & Proposals', detail: 'Tracks service-line revenue, overdue fee recovery, and advisory scope proposals.', tone: 'indigo' },
  { name: 'Quality Control Agent', role: 'Verification & Risk Gate', detail: 'Audits calculations, identifies missing inputs, and flags high-risk outputs for review.', tone: 'amber' },
];

const PRICING_TIERS = [
  {
    id: 'trial',
    audience: 'For evaluating practices',
    name: '14-Day Free Trial',
    monthly: PLAN_CATALOG.trial.monthlyPriceInr,
    annual: PLAN_CATALOG.trial.annualPriceInr,
    limits: `Up to ${PLAN_CATALOG.trial.maxClients} clients · ${PLAN_CATALOG.trial.maxMembers} staff seats · ${PLAN_CATALOG.trial.maxAiRuns} AI agent runs`,
    features: ['All 12 CA Modules & Client Portal', 'Gemini Document OCR (100 pages)', 'Excel/CSV Client Bulk Import', 'Tenant-Isolated Firestore Workspace'],
    tone: 'teal' as AccentTone,
  },
  {
    id: 'starter',
    audience: 'For individual practising CAs',
    name: 'Starter',
    monthly: PLAN_CATALOG.starter.monthlyPriceInr,
    annual: PLAN_CATALOG.starter.annualPriceInr,
    limits: `Up to ${PLAN_CATALOG.starter.maxClients} clients · ${PLAN_CATALOG.starter.maxMembers} staff seats · ${PLAN_CATALOG.starter.maxAiRuns.toLocaleString('en-IN')} AI runs/mo`,
    features: ['GSTR-1/3B & 2B ITC Reconciliation', 'ITR Old vs New Regime Engine', 'Client Document Vault & Portal', 'Automated Deadline Reminders'],
    tone: 'cobalt' as AccentTone,
  },
  {
    id: 'professional',
    audience: 'For growing multi-partner firms',
    name: 'Professional',
    monthly: PLAN_CATALOG.professional.monthlyPriceInr,
    annual: PLAN_CATALOG.professional.annualPriceInr,
    limits: `Up to ${PLAN_CATALOG.professional.maxClients} clients · ${PLAN_CATALOG.professional.maxMembers} staff seats · ${PLAN_CATALOG.professional.maxAiRuns.toLocaleString('en-IN')} AI runs/mo`,
    features: ['Multi-Branch & Partner Controls', 'Audit Working Papers & MCA ROC', 'Accounting Trial Balance & Payroll TDS', 'Live Regulatory Search Grounding'],
    highlighted: true,
    tone: 'indigo' as AccentTone,
  },
  {
    id: 'enterprise',
    audience: 'For multi-branch CA networks',
    name: 'Enterprise',
    monthly: PLAN_CATALOG.enterprise.monthlyPriceInr,
    annual: PLAN_CATALOG.enterprise.annualPriceInr,
    limits: 'Unlimited clients · Unlimited seats · Custom AI quotas',
    features: ['Dedicated Tenant Security Policy', 'Custom GSP / ERP Connectors', 'Priority Onboarding & Audit Logs', 'SLA & Dedicated Account Architect'],
    tone: 'amber' as AccentTone,
  },
];

const BLOG_ARTICLES: Array<{
  category: string;
  date: string;
  readTime: string;
  title: string;
  summary: string;
  tone: AccentTone;
}> = [
  {
    category: 'GST Compliance',
    date: 'November 2026',
    readTime: '6 min read',
    title: 'Automating GSTR-2B vs Purchase Register Reconciliation Under Section 16(2)(aa)',
    summary: 'How Indian CA practices eliminate manual Excel VLOOKUP bottlenecks and establish defensible ITC working papers before the 20th.',
    tone: 'teal',
  },
  {
    category: 'Direct Tax',
    date: 'November 2026',
    readTime: '5 min read',
    title: 'Old Regime vs Section 115BAC New Regime: Structuring Client Advisory Notes',
    summary: 'Break-even deduction thresholds for salaried HNI clients, business professionals under ITR-3, and automated Form 10-IEA checklists.',
    tone: 'cobalt',
  },
  {
    category: 'Practice Governance',
    date: 'October 2026',
    readTime: '7 min read',
    title: 'DPDPA 2023 Readiness for Chartered Accountant Firms Handling PAN & Financial Records',
    summary: 'Implementing tenant isolation, verified access controls, and human-in-the-loop AI verification across article assistant workflows.',
    tone: 'amber',
  },
];

const FAQ_ITEMS = [
  {
    q: 'Does CA360 AI auto-file GST or Income Tax returns directly to government portals?',
    a: 'No. CA360 AI tracks statutory workflows, reconciles data, and prepares working papers, but never submits returns or signs audit reports autonomously. Authorized API integrations are required for live portal filings.',
  },
  {
    q: 'How is data isolated between different CA firms?',
    a: 'Each firm receives an isolated tenant workspace under /firms/{firmId} enforced by Cloud Firestore security rules and server-side Firebase ID token verification. One firm cannot read or query another firm’s records.',
  },
  {
    q: 'Can our clients upload invoices and download tax reports securely?',
    a: 'Yes. Each firm can enable the Client Portal where clients sign in and view only their own pending document requests, compliance status, shared reports, and fee invoices.',
  },
  {
    q: 'How do AI agents avoid fabricating Indian tax sections or due dates?',
    a: 'Our Research Agent uses live Search Grounding anchored to official CBDT, CBIC, MCA, and ICAI sources, and our Quality Control Agent routes high-risk drafts to a human partner approval queue.',
  },
];

const PageBanner: React.FC<{
  kicker: string;
  title: string;
  subtitle?: string;
  tone?: AccentTone;
  children?: React.ReactNode;
}> = ({ kicker, title, subtitle, tone = 'teal', children }) => (
  <div className="bg-gradient-to-br from-[#EAF3FF] via-[#F2FBF8] to-[#FFF7E8] border-b border-slate-200/80">
    <div className="max-w-7xl mx-auto px-6 sm:px-8 py-14 lg:py-16 flex flex-col md:flex-row md:items-end justify-between gap-6">
      <div className="max-w-3xl">
        <p className={`text-sm font-semibold ${TONE_STYLES[tone].label}`}>{kicker}</p>
        <h1 className="mt-2.5 text-3xl sm:text-4xl lg:text-[2.75rem] font-extrabold tracking-tight text-[#0B1F3A] leading-[1.14]">
          {title}
        </h1>
        {subtitle && (
          <p className="mt-4 text-base sm:text-lg text-slate-600 leading-relaxed">{subtitle}</p>
        )}
      </div>
      {children}
    </div>
  </div>
);

export const PublicWebsite: React.FC<PublicWebsiteProps> = ({
  currentPage,
  onNavigate,
  onEnterWorkspace,
  isAuthenticated,
  userEmail,
}) => {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [annualBilling, setAnnualBilling] = useState(true);
  const [leadForm, setLeadForm] = useState({
    name: '',
    email: '',
    firmName: '',
    firmSize: '5–20 Staff (Growing Firm)',
    message: '',
  });
  const [leadSubmitting, setLeadSubmitting] = useState(false);
  const [leadSuccess, setLeadSuccess] = useState(false);
  const [leadError, setLeadError] = useState<string | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [signingIn, setSigningIn] = useState(false);

  const handleGoogleLogin = async () => {
    setAuthError(null);
    setSigningIn(true);
    try {
      await signInWithGoogle();
      onEnterWorkspace();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Google sign-in was cancelled or failed.');
    } finally {
      setSigningIn(false);
    }
  };

  const handleLeadSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLeadError(null);
    const parsed = demoLeadSchema.safeParse(leadForm);
    if (!parsed.success) {
      setLeadError('Please provide your name, a valid work email, and your CA firm name.');
      return;
    }
    setLeadSubmitting(true);
    const leadId = makeSafeId('lead');
    try {
      await setDoc(doc(db, 'demoLeads', leadId), {
        id: leadId,
        name: parsed.data.name,
        email: parsed.data.email,
        firmName: parsed.data.firmName,
        firmSize: parsed.data.firmSize || 'Unspecified',
        message: parsed.data.message || '',
        createdAt: serverTimestamp(),
      });
      setLeadSuccess(true);
      setLeadForm({ name: '', email: '', firmName: '', firmSize: '5–20 Staff (Growing Firm)', message: '' });
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.CREATE, `demoLeads/${leadId}`);
      } catch {
        setLeadError('Unable to submit demo request right now. Please try again.');
      }
    } finally {
      setLeadSubmitting(false);
    }
  };

  const navigate = (page: PublicPageId) => {
    onNavigate(page);
    setMobileMenuOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const renderPageContent = () => {
    switch (currentPage) {
      case 'about':
        return (
          <>
            <PageBanner
              kicker="About CA360 AI"
              title="Built for the operational realities of Indian Chartered Accountancy"
              subtitle="From solo practitioners filing 80 returns a season to multi-branch partnerships auditing listed enterprises, CA offices lose thousands of partner hours reconciling fragmented spreadsheets, chasing client uploads, and tracking statutory calendars across GST, Income Tax, and MCA."
              tone="teal"
            />
            <section className="max-w-7xl mx-auto px-6 sm:px-8 py-16 lg:py-20">
              <div className="grid md:grid-cols-3 gap-8">
                {[
                  {
                    title: '01. Practice-First Engineering',
                    desc: 'Every workflow follows Indian financial year (April–March) calendars, PAN/TAN/GSTIN validation, and ICAI review hierarchies.',
                    tone: 'teal' as AccentTone,
                  },
                  {
                    title: '02. Human-Governed AI',
                    desc: 'Twelve specialized Gemini agents draft reconciliations, computations, and audit checklists while reserving final sign-off strictly for qualified CAs.',
                    tone: 'cobalt' as AccentTone,
                  },
                  {
                    title: '03. Tenant Confidentiality',
                    desc: 'Architected around DPDPA 2023 data minimization and strict per-firm Firestore isolation so client records never cross tenant boundaries.',
                    tone: 'amber' as AccentTone,
                  },
                ].map((pillar) => (
                  <div
                    key={pillar.title}
                    className={`bg-white border border-slate-200 ${TONE_STYLES[pillar.tone].topBar} rounded-2xl p-8`}
                  >
                    <h2 className="text-xl font-bold text-[#0B1F3A]">{pillar.title}</h2>
                    <p className="mt-3 text-base text-slate-600 leading-relaxed">{pillar.desc}</p>
                  </div>
                ))}
              </div>
            </section>
          </>
        );

      case 'features':
        return (
          <>
            <PageBanner
              kicker="12 Integrated Practice Modules"
              title="Every compliance workflow in one unified operating system"
              subtitle="Replace disconnected tax utilities, Excel trackers, and email chains with purpose-built Indian accounting and practice modules."
              tone="cobalt"
            />
            <section className="max-w-7xl mx-auto px-6 sm:px-8 py-16 lg:py-20">
              <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-6">
                {FEATURE_MODULES.map((mod) => {
                  const style = TONE_STYLES[mod.tone];
                  return (
                    <div
                      key={mod.title}
                      className={`bg-white border border-slate-200 ${style.topBar} ${style.cardHover} rounded-2xl p-6 sm:p-7 transition-colors`}
                    >
                      <div className={`w-10 h-10 rounded-xl ${style.iconBg} ${style.iconText} flex items-center justify-center`}>
                        <mod.icon className="w-5 h-5" />
                      </div>
                      <h2 className="mt-4 text-lg font-bold text-[#0B1F3A]">{mod.title}</h2>
                      <p className="mt-2 text-[15px] text-slate-600 leading-relaxed">{mod.desc}</p>
                    </div>
                  );
                })}
              </div>
            </section>
          </>
        );

      case 'ai-agents':
        return (
          <>
            <PageBanner
              kicker="Governed AI Agent Architecture"
              title="12 Specialized AI Agents with explicit partner approval controls"
              subtitle="Each agent operates inside your firm’s isolated context with scoped permissions, execution audit logs, and mandatory human sign-off for high-impact drafts."
              tone="indigo"
            />
            <section className="max-w-7xl mx-auto px-6 sm:px-8 py-16 lg:py-20">
              <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-6">
                {AGENT_SHOWCASE.map((agent, idx) => {
                  const style = TONE_STYLES[agent.tone];
                  return (
                    <div
                      key={agent.name}
                      className={`bg-white border border-slate-200 ${style.topBar} rounded-2xl p-6 sm:p-7`}
                    >
                      <div className="flex items-center justify-between text-xs text-slate-500">
                        <span className={`font-mono font-semibold ${style.label}`}>
                          Agent {String(idx + 1).padStart(2, '0')}
                        </span>
                        <span className="truncate max-w-[190px]">{agent.role}</span>
                      </div>
                      <h2 className="mt-3 text-lg font-bold text-[#0B1F3A]">{agent.name}</h2>
                      <p className="mt-2 text-[15px] text-slate-600 leading-relaxed">{agent.detail}</p>
                    </div>
                  );
                })}
              </div>
            </section>
          </>
        );

      case 'solutions-small':
      case 'solutions-large':
      case 'solutions-individual':
      case 'solutions-corporate': {
        const solutionConfig: Record<
          string,
          { kicker: string; title: string; subtitle: string; bullets: string[]; tone: AccentTone }
        > = {
          'solutions-individual': {
            kicker: 'For Individual Practising CAs',
            title: 'Run a 100-client tax & GST practice without administrative overload',
            subtitle: 'Automate monthly GSTR reminders, compare Old vs New tax regimes in seconds, and give every client a clean document upload portal.',
            bullets: [
              'Bulk-import existing client PAN & GSTIN sheets in 60 seconds with duplicate detection',
              'Automated monthly GSTR-1/3B and quarterly Advance Tax deadline board',
              'One-click PDF fee invoices and Trial Balance exports',
            ],
            tone: 'teal',
          },
          'solutions-small': {
            kicker: 'For Small CA Firms (2–15 Staff)',
            title: 'Coordinate partners, tax managers, and article assistants cleanly',
            subtitle: 'Eliminate WhatsApp status chasing with clear task ownership, review stages, and AI-assisted document extraction.',
            bullets: [
              'Assign GST, ITR, and Audit checklists across article assistants with partner review queues',
              'Books vs GSTR-2B ITC mismatch detection before monthly filing cutoffs',
              'Human-verified OCR extraction for purchase bills and Form 26AS',
            ],
            tone: 'cobalt',
          },
          'solutions-large': {
            kicker: 'For Large Partnerships & Multi-Branch Networks',
            title: 'Unified visibility across branches, partners, and 1,000+ corporate retainers',
            subtitle: 'Standardize statutory audit working papers, MCA ROC calendars, and partner-level profitability across cities.',
            bullets: [
              'Branch-wise workload, overdue escalation rules, and partner sign-off audit trails',
              'CARO 2020 & SA-aligned audit engagement tracking with observation logs',
              'Role-scoped permissions separating partners, managers, articles, and external clients',
            ],
            tone: 'indigo',
          },
          'solutions-corporate': {
            kicker: 'For Corporate & Business Clients',
            title: 'A transparent compliance portal connecting your finance team and CA firm',
            subtitle: 'Upload monthly purchase registers, download signed tax computations, and track GST/ROC status in real time.',
            bullets: [
              'Isolated client workspace showing only your company’s tasks and documents',
              'Instant status visibility for GSTR-1, GSTR-3B, TDS, and MCA annual filings',
              'Direct invoice access and structured query communication with your CA team',
            ],
            tone: 'amber',
          },
        };
        const active = solutionConfig[currentPage];
        const style = TONE_STYLES[active.tone];
        return (
          <>
            <PageBanner
              kicker={active.kicker}
              title={active.title}
              subtitle={active.subtitle}
              tone={active.tone}
            />
            <section className="max-w-5xl mx-auto px-6 sm:px-8 py-16">
              <div className={`bg-white border border-slate-200 ${style.topBar} rounded-2xl p-8 sm:p-10 space-y-5`}>
                {active.bullets.map((b) => (
                  <div key={b} className="flex items-start gap-3.5">
                    <span className={`p-1 rounded-md ${style.iconBg} ${style.iconText} mt-0.5 shrink-0`}>
                      <Check className="w-4 h-4" />
                    </span>
                    <span className="text-base text-slate-700 leading-relaxed">{b}</span>
                  </div>
                ))}
              </div>
              <div className="mt-8 flex flex-wrap gap-4">
                <button
                  type="button"
                  onClick={() => navigate('auth')}
                  className="px-6 py-3 bg-[#0D9488] text-white text-sm font-semibold rounded-xl hover:bg-[#0F766E] transition-colors whitespace-nowrap"
                >
                  Start 14-Day Free Workspace
                </button>
                <button
                  type="button"
                  onClick={() => navigate('demo')}
                  className="px-6 py-3 border border-slate-300 bg-white text-slate-800 text-sm font-semibold rounded-xl hover:border-[#2563EB] hover:text-[#1D4ED8] transition-colors whitespace-nowrap"
                >
                  Book Guided Demo
                </button>
              </div>
            </section>
          </>
        );
      }

      case 'pricing':
        return (
          <>
            <PageBanner
              kicker="Transparent INR Subscriptions"
              title="Plans scaled for solo CAs to national partnerships"
              subtitle="Start with a full 14-day practice trial. Upgrade seamlessly as your client retainers and branch staff grow."
              tone="teal"
            >
              <div className="inline-flex items-center gap-1 p-1 bg-white border border-slate-200 rounded-xl self-start shadow-xs">
                <button
                  type="button"
                  onClick={() => setAnnualBilling(false)}
                  className={`px-4 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                    !annualBilling ? 'bg-[#0B1F3A] text-white' : 'text-slate-600 hover:text-[#0B1F3A]'
                  }`}
                >
                  Monthly Billing
                </button>
                <button
                  type="button"
                  onClick={() => setAnnualBilling(true)}
                  className={`px-4 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                    annualBilling ? 'bg-[#0D9488] text-white' : 'text-slate-600 hover:text-[#0B1F3A]'
                  }`}
                >
                  Annual (Best Value)
                </button>
              </div>
            </PageBanner>

            <section className="max-w-7xl mx-auto px-6 sm:px-8 py-16 lg:py-20">
              <div className="grid md:grid-cols-2 lg:grid-cols-4 gap-6 items-stretch">
                {PRICING_TIERS.map((tier) => {
                  const price = annualBilling ? tier.annual : tier.monthly;
                  const style = TONE_STYLES[tier.tone];
                  return (
                    <div
                      key={tier.id}
                      className={`rounded-2xl p-7 flex flex-col justify-between border ${
                        tier.highlighted
                          ? 'bg-gradient-to-b from-[#0B1F3A] to-[#0F354F] text-white border-[#0B1F3A] shadow-md'
                          : `bg-white text-slate-900 border-slate-200 ${style.topBar}`
                      }`}
                    >
                      <div>
                        <p className={`text-xs font-semibold ${tier.highlighted ? 'text-teal-300' : style.label}`}>
                          {tier.audience}
                        </p>
                        <h2 className="mt-1.5 text-2xl font-bold">{tier.name}</h2>
                        <div className="mt-5 flex items-baseline gap-1.5">
                          <span className="text-3xl font-bold font-mono tabular-nums">
                            {price === 0 ? 'Free' : `₹${price.toLocaleString('en-IN')}`}
                          </span>
                          {price > 0 && (
                            <span className={`text-xs ${tier.highlighted ? 'text-slate-300' : 'text-slate-500'}`}>
                              /month + GST
                            </span>
                          )}
                        </div>
                        <p className={`mt-2.5 text-xs leading-relaxed ${tier.highlighted ? 'text-slate-300' : 'text-slate-500'}`}>
                          {tier.limits}
                        </p>
                        <ul className="mt-6 space-y-3 text-sm">
                          {tier.features.map((f) => (
                            <li key={f} className="flex items-start gap-2.5">
                              <Check
                                className={`w-4 h-4 shrink-0 mt-0.5 ${
                                  tier.highlighted ? 'text-teal-300' : style.iconText
                                }`}
                              />
                              <span>{f}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                      <button
                        type="button"
                        onClick={() => navigate('auth')}
                        className={`mt-8 w-full py-3 text-sm font-semibold rounded-xl transition-colors whitespace-nowrap ${
                          tier.highlighted
                            ? 'bg-[#0D9488] text-white hover:bg-[#14B8A6]'
                            : 'bg-[#0B1F3A] text-white hover:bg-[#132C4E]'
                        }`}
                      >
                        {price === 0 ? 'Start Free Trial' : `Choose ${tier.name}`}
                      </button>
                    </div>
                  );
                })}
              </div>
            </section>
          </>
        );

      case 'demo':
      case 'contact':
        return (
          <>
            <PageBanner
              kicker={currentPage === 'demo' ? 'Live Product Walkthrough' : 'Contact CA360 AI'}
              title={
                currentPage === 'demo'
                  ? 'Schedule a tailored CA practice walkthrough'
                  : 'Speak with our Indian CA practice architects'
              }
              subtitle="See how multi-branch CA firms automate GSTR-2B reconciliation, Old vs New Regime tax working papers, and client document collection inside one tenant-isolated workspace."
              tone="cobalt"
            />
            <section className="max-w-6xl mx-auto px-6 sm:px-8 py-16 grid md:grid-cols-2 gap-12 items-start">
              <div className="space-y-6">
                <div className="bg-teal-50/70 border border-teal-200/80 rounded-2xl p-6 space-y-3">
                  <h2 className="text-lg font-bold text-[#0B1F3A]">What we cover in 25 minutes</h2>
                  <ul className="space-y-2.5 text-sm text-slate-700">
                    <li className="flex items-start gap-2.5">
                      <Check className="w-4 h-4 text-[#0D9488] mt-0.5 shrink-0" />
                      <span>Bulk importing your existing PAN & GSTIN client master</span>
                    </li>
                    <li className="flex items-start gap-2.5">
                      <Check className="w-4 h-4 text-[#0D9488] mt-0.5 shrink-0" />
                      <span>Live OCR document extraction with confidence flagging</span>
                    </li>
                    <li className="flex items-start gap-2.5">
                      <Check className="w-4 h-4 text-[#0D9488] mt-0.5 shrink-0" />
                      <span>Partner sign-off queues across GST, Income Tax, and Audit</span>
                    </li>
                  </ul>
                </div>

                <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4 text-sm text-slate-600">
                  <div>
                    <span className="font-semibold text-[#0B1F3A]">Mumbai Office:</span> Bandra-Kurla Complex, Mumbai 400051
                  </div>
                  <div>
                    <span className="font-semibold text-[#0B1F3A]">Bengaluru Engineering:</span> Indiranagar, Bengaluru 560038
                  </div>
                  <div>
                    <span className="font-semibold text-[#0B1F3A]">Support Desk:</span> Mon–Sat, 9:30 AM – 7:30 PM IST
                  </div>
                </div>
              </div>

              <form onSubmit={handleLeadSubmit} className="bg-white border border-slate-200 border-t-2 border-t-[#2563EB] rounded-2xl p-8 space-y-4">
                {leadSuccess && (
                  <div className="p-4 bg-teal-50 border border-teal-200 rounded-xl text-sm text-teal-900">
                    Demo request saved to CA360 AI. Our practice onboarding team will reach out within 1 business day.
                  </div>
                )}
                {leadError && (
                  <div className="p-4 bg-red-50 border border-red-200 rounded-xl text-sm text-red-800">
                    {leadError}
                  </div>
                )}
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">Full Name</label>
                  <input
                    type="text"
                    required
                    value={leadForm.name}
                    onChange={(e) => setLeadForm({ ...leadForm, name: e.target.value })}
                    placeholder="CA Rajeshwar Kulkarni"
                    className="w-full px-3.5 py-2.5 border border-slate-300 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#0D9488]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">Work Email</label>
                  <input
                    type="email"
                    required
                    value={leadForm.email}
                    onChange={(e) => setLeadForm({ ...leadForm, email: e.target.value })}
                    placeholder="partner@firmname.in"
                    className="w-full px-3.5 py-2.5 border border-slate-300 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#0D9488]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">CA Firm Name</label>
                  <input
                    type="text"
                    required
                    value={leadForm.firmName}
                    onChange={(e) => setLeadForm({ ...leadForm, firmName: e.target.value })}
                    placeholder="Kulkarni Deshmukh & Associates"
                    className="w-full px-3.5 py-2.5 border border-slate-300 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#0D9488]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">Practice Size</label>
                  <select
                    value={leadForm.firmSize}
                    onChange={(e) => setLeadForm({ ...leadForm, firmSize: e.target.value })}
                    className="w-full px-3.5 py-2.5 border border-slate-300 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#0D9488]"
                  >
                    <option>Solo Practitioner</option>
                    <option>5–20 Staff (Growing Firm)</option>
                    <option>21–75 Staff (Mid-Size Partnership)</option>
                    <option>75+ Staff (Multi-Branch Network)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">Workflow Priorities</label>
                  <textarea
                    rows={3}
                    value={leadForm.message}
                    onChange={(e) => setLeadForm({ ...leadForm, message: e.target.value })}
                    placeholder="GST reconciliation, Tax Audit 3CD, Client Portal..."
                    className="w-full px-3.5 py-2.5 border border-slate-300 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#0D9488]"
                  />
                </div>
                <button
                  type="submit"
                  disabled={leadSubmitting}
                  className="w-full py-3 bg-[#0D9488] text-white text-sm font-semibold rounded-xl hover:bg-[#0F766E] disabled:opacity-60 transition-colors"
                >
                  {leadSubmitting ? 'Submitting Request...' : 'Request Demo Consultation'}
                </button>
              </form>
            </section>
          </>
        );

      case 'blog':
        return (
          <>
            <PageBanner
              kicker="Knowledge Centre"
              title="Regulatory insights and CA practice playbooks"
              subtitle="Practical implementation guides written for Indian Chartered Accountants managing GST, Income Tax, and DPDPA governance."
              tone="amber"
            />
            <section className="max-w-5xl mx-auto px-6 sm:px-8 py-16 space-y-6">
              {BLOG_ARTICLES.map((post) => {
                const style = TONE_STYLES[post.tone];
                return (
                  <article
                    key={post.title}
                    className={`bg-white border border-slate-200 ${style.topBar} rounded-2xl p-7 sm:p-8`}
                  >
                    <div className="flex items-center gap-2 text-xs text-slate-500">
                      <span className={`font-semibold ${style.label}`}>{post.category}</span>
                      <span aria-hidden="true">·</span>
                      <span>{post.date}</span>
                      <span aria-hidden="true">·</span>
                      <span>{post.readTime}</span>
                    </div>
                    <h2 className="mt-2.5 text-xl sm:text-2xl font-bold text-[#0B1F3A]">{post.title}</h2>
                    <p className="mt-3 text-base text-slate-600 leading-relaxed">{post.summary}</p>
                  </article>
                );
              })}
            </section>
          </>
        );

      case 'faqs':
        return (
          <>
            <PageBanner
              kicker="Frequently Asked Questions"
              title="Governance, security, and implementation details"
              tone="indigo"
            />
            <section className="max-w-4xl mx-auto px-6 sm:px-8 py-16 space-y-4">
              {FAQ_ITEMS.map((item, idx) => {
                const tones: AccentTone[] = ['teal', 'cobalt', 'indigo', 'amber'];
                const style = TONE_STYLES[tones[idx % tones.length]];
                return (
                  <div key={item.q} className={`bg-white border border-slate-200 ${style.topBar} rounded-2xl p-6 sm:p-7`}>
                    <h2 className="text-lg font-bold text-[#0B1F3A]">{item.q}</h2>
                    <p className="mt-2.5 text-[15px] text-slate-600 leading-relaxed">{item.a}</p>
                  </div>
                );
              })}
            </section>
          </>
        );

      case 'privacy':
      case 'terms':
      case 'security': {
        const legalMap = {
          privacy: {
            kicker: 'Data Protection',
            title: 'Privacy Policy & DPDPA 2023 Alignment',
            body: 'CA360 AI processes CA firm and client metadata solely as a Data Processor on behalf of each subscribing CA Firm (Data Fiduciary). Financial records, PAN, GSTIN, and uploaded working papers remain strictly isolated inside the subscribing firm’s Firestore tenant path. We do not sell, rent, or cross-train external models on confidential client filings.',
            tone: 'teal' as AccentTone,
          },
          terms: {
            kicker: 'Practice Terms',
            title: 'Terms and Conditions of Practice Use',
            body: 'CA360 AI provides practice automation, computational assistance, and AI-drafted working papers. Responsibility for statutory verification, Income Tax or GST filing accuracy, and ICAI-regulated audit opinions rests exclusively with the subscribing Chartered Accountant or authorized firm partner.',
            tone: 'cobalt' as AccentTone,
          },
          security: {
            kicker: 'Tenant Isolation',
            title: 'Security, Tenant Isolation & Compliance Architecture',
            body: 'All traffic uses TLS encryption in transit. Cloud Firestore enforces strict per-firm path isolation, verified Firebase Auth email checks, immutable ownership invariants, server-time validation, and server-side token verification on all Gemini AI endpoints. Note: CA360 AI does not claim government or ICAI formal certification.',
            tone: 'indigo' as AccentTone,
          },
        }[currentPage];
        return (
          <>
            <PageBanner kicker={legalMap.kicker} title={legalMap.title} tone={legalMap.tone} />
            <section className="max-w-4xl mx-auto px-6 sm:px-8 py-16">
              <div className="bg-white border border-slate-200 rounded-2xl p-8 sm:p-10 text-base text-slate-600 leading-relaxed space-y-4">
                <p>{legalMap.body}</p>
                <p className="text-sm text-slate-500 pt-4 border-t border-slate-100">
                  Last reviewed: December 2026 · Applicable jurisdiction: Republic of India.
                </p>
              </div>
            </section>
          </>
        );
      }

      case 'auth':
        return (
          <section className="bg-gradient-to-br from-[#EAF3FF] via-[#F2FBF8] to-[#FFF7E8] py-20 px-6">
            <div className="max-w-md mx-auto bg-white border border-slate-200 border-t-2 border-t-[#0D9488] rounded-2xl p-8 sm:p-10 shadow-sm">
              <p className="text-xs font-semibold text-[#0D9488]">CA360 AI Workspace Access</p>
              <h1 className="mt-2 text-2xl sm:text-3xl font-bold text-[#0B1F3A]">
                Sign in or register your CA firm
              </h1>
              <p className="mt-2.5 text-[15px] text-slate-600 leading-relaxed">
                Authenticate securely with your verified Google account to launch your isolated CA firm workspace, Client Portal, or Super Admin Console.
              </p>

              {authError && (
                <div className="mt-4 p-3 bg-red-50 border border-red-200 rounded-xl text-xs text-red-800">
                  {authError}
                </div>
              )}

              {isAuthenticated ? (
                <div className="mt-6 space-y-4">
                  <div className="p-3.5 bg-teal-50/70 border border-teal-200 rounded-xl text-sm text-slate-700">
                    Signed in as <span className="font-semibold text-[#0B1F3A]">{userEmail}</span>
                  </div>
                  <button
                    type="button"
                    onClick={onEnterWorkspace}
                    className="w-full py-3 bg-[#0D9488] text-white text-sm font-semibold rounded-xl hover:bg-[#0F766E] transition-colors"
                  >
                    Open CA360 AI Workspace
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  disabled={signingIn}
                  onClick={handleGoogleLogin}
                  className="mt-6 w-full py-3.5 px-4 bg-[#0B1F3A] text-white text-sm font-semibold rounded-xl hover:bg-[#132C4E] disabled:opacity-60 transition-colors flex items-center justify-center gap-2"
                >
                  <span>{signingIn ? 'Connecting Google Account...' : 'Continue with Google'}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              )}

              <p className="mt-6 text-xs text-slate-500 leading-relaxed">
                Protected by Firebase Authentication, verified-email enforcement, and firm-scoped Firestore security rules.
              </p>
            </div>
          </section>
        );

      case 'home':
      default:
        return (
          <>
            {/* Hero Section with Warm-to-Cool Atmospheric Wash */}
            <section className="bg-gradient-to-br from-[#EAF3FF] via-[#F2FBF8] to-[#FFF7E8] border-b border-slate-200/80">
              <div className="max-w-7xl mx-auto px-6 sm:px-8 pt-14 pb-16 lg:pt-20 lg:pb-20">
                <div className="grid lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
                  <div className="lg:col-span-6 flex flex-col justify-center">
                    <p className="text-sm font-semibold text-[#0D9488]">
                      Built for Chartered Accountant Practices Across India
                    </p>
                    <h1 className="mt-3 text-[clamp(2.35rem,4.3vw,3.65rem)] font-extrabold tracking-tight text-[#0B1F3A] leading-[1.08]">
                      The intelligent operating system for{' '}
                      <span className="bg-gradient-to-r from-[#0D9488] via-[#0284C7] to-[#2563EB] bg-clip-text text-transparent">
                        Indian CA firms
                      </span>
                    </h1>
                    <p className="mt-5 text-base sm:text-lg text-slate-600 leading-relaxed max-w-xl">
                      Unify client CRM, GSTR-2B reconciliation, Old vs New Regime tax computations, audit working papers, MCA calendars, client portal, and 12 governed AI agents in one tenant-isolated workspace.
                    </p>
                    <div className="mt-8 flex flex-wrap items-center gap-4">
                      <button
                        type="button"
                        onClick={() => (isAuthenticated ? onEnterWorkspace() : navigate('auth'))}
                        className="px-6 py-3.5 bg-[#0D9488] text-white text-sm font-semibold rounded-xl hover:bg-[#0F766E] shadow-sm transition-colors inline-flex items-center gap-2 whitespace-nowrap"
                      >
                        <span>{isAuthenticated ? 'Open Workspace' : 'Launch Firm Workspace'}</span>
                        <ArrowRight className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => navigate('demo')}
                        className="px-6 py-3.5 border border-slate-300 bg-white text-[#0B1F3A] text-sm font-semibold rounded-xl hover:border-[#2563EB] hover:text-[#1D4ED8] transition-colors whitespace-nowrap"
                      >
                        Schedule Practice Demo
                      </button>
                    </div>
                    <p className="mt-5 text-xs sm:text-sm text-slate-500">
                      All 28 States & 8 UTs · FY 2025-26 & AY 2026-27 workflows · DPDPA 2023 aligned
                    </p>
                  </div>

                  <div className="lg:col-span-6">
                    <div className="relative h-full min-h-[340px] rounded-2xl overflow-hidden border border-slate-200/90 bg-gradient-to-br from-[#0B1F3A] to-[#0F3D4C] shadow-sm">
                      <img
                        src="/src/assets/images/hero_ca_practice_1796277327840.jpg"
                        alt="Indian Chartered Accountancy executive practice workspace"
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-[#061326]/85 via-[#061326]/25 to-transparent flex items-end p-7">
                        <div className="text-white">
                          <p className="text-xs text-teal-300 font-semibold">Multi-Tenant Practice Core</p>
                          <p className="mt-1.5 text-base sm:text-lg font-semibold leading-snug">
                            Partner review queues, GST 2B matching, and client portal in a single workspace
                          </p>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                {/* 4-Column Practice Metric Strip */}
                <div className="mt-12 grid grid-cols-2 lg:grid-cols-4 gap-5 bg-white border border-slate-200 rounded-2xl p-6 sm:p-7 shadow-xs">
                  <div className="space-y-1.5">
                    <div className="h-1 w-9 rounded-full bg-[#0D9488]" />
                    <p className="pt-1 text-xs font-medium text-slate-500">Integrated Practice Modules</p>
                    <p className="text-2xl sm:text-3xl font-bold text-[#0B1F3A] font-mono tabular-nums">12 Modules</p>
                  </div>
                  <div className="space-y-1.5">
                    <div className="h-1 w-9 rounded-full bg-[#2563EB]" />
                    <p className="pt-1 text-xs font-medium text-slate-500">Specialized Gemini AI Agents</p>
                    <p className="text-2xl sm:text-3xl font-bold text-[#1D4ED8] font-mono tabular-nums">12 Agents</p>
                  </div>
                  <div className="space-y-1.5">
                    <div className="h-1 w-9 rounded-full bg-[#4F46E5]" />
                    <p className="pt-1 text-xs font-medium text-slate-500">GST & Tax Engine Coverage</p>
                    <p className="text-2xl sm:text-3xl font-bold text-[#4338CA] font-mono tabular-nums">GSTR · ITR · ROC</p>
                  </div>
                  <div className="space-y-1.5">
                    <div className="h-1 w-9 rounded-full bg-[#D97706]" />
                    <p className="pt-1 text-xs font-medium text-slate-500">Human Sign-Off Governance</p>
                    <p className="text-2xl sm:text-3xl font-bold text-[#0F766E] font-mono tabular-nums">100% Partner Gate</p>
                  </div>
                </div>
              </div>
            </section>

            {/* Mechanism & Document Intelligence Section */}
            <section className="bg-white py-20 lg:py-24">
              <div className="max-w-7xl mx-auto px-6 sm:px-8 grid lg:grid-cols-12 gap-12 items-center">
                <div className="lg:col-span-5 rounded-2xl overflow-hidden border border-sky-200/80 bg-gradient-to-br from-[#0B1F3A] to-[#133B5C] shadow-xs">
                  <img
                    src="/src/assets/images/ai_document_vault_1796277326592.jpg"
                    alt="CA360 AI Document Intelligence and Ledger Vault"
                    referrerPolicy="no-referrer"
                    className="w-full aspect-[4/3] object-cover"
                  />
                </div>
                <div className="lg:col-span-7 space-y-6">
                  <div>
                    <p className="text-sm font-semibold text-[#2563EB]">Operational Workflow Chain</p>
                    <h2 className="mt-1.5 text-3xl sm:text-4xl font-bold tracking-tight text-[#0B1F3A]">
                      From raw client invoices to partner-verified statutory working papers
                    </h2>
                  </div>
                  <div className="grid sm:grid-cols-2 gap-5 pt-2">
                    {[
                      {
                        step: '01. Client Portal & OCR Intake',
                        desc: 'Clients upload PDFs, Excel sheets, or invoice scans. Document Intelligence extracts PAN, GSTIN, date, and totals while flagging low-confidence items.',
                        tone: 'teal' as AccentTone,
                      },
                      {
                        step: '02. Deterministic GST & Tax Math',
                        desc: 'Server-side engines match Purchase Registers against GSTR-2B and compare Old vs Section 115BAC tax regimes accurately.',
                        tone: 'cobalt' as AccentTone,
                      },
                      {
                        step: '03. Multi-Agent Orchestration',
                        desc: 'The Chief AI Manager delegates queries across GST, Tax, Audit, Research, and QC agents inside your firm’s strict tenant boundary.',
                        tone: 'indigo' as AccentTone,
                      },
                      {
                        step: '04. Partner Approval & Billing',
                        desc: 'Every external notice reply or reminder waits in your Approval Queue while service retainers flow cleanly into GST fee invoices.',
                        tone: 'amber' as AccentTone,
                      },
                    ].map((item) => {
                      const style = TONE_STYLES[item.tone];
                      return (
                        <div key={item.step} className={`rounded-2xl border p-5 ${style.tintCard}`}>
                          <h3 className={`text-base font-bold text-[#0B1F3A]`}>{item.step}</h3>
                          <p className="mt-2 text-sm text-slate-600 leading-relaxed">{item.desc}</p>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            </section>

            {/* Solutions Segments + Proof of Practice */}
            <section className="bg-gradient-to-b from-[#F4F8FD] to-[#EEF5FB] border-y border-slate-200/80 py-20 lg:py-24">
              <div className="max-w-7xl mx-auto px-6 sm:px-8">
                <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-10">
                  <div>
                    <p className="text-sm font-semibold text-[#0D9488]">Built for Every Practice Tier</p>
                    <h2 className="mt-1.5 text-3xl sm:text-4xl font-bold tracking-tight text-[#0B1F3A]">
                      Tailored workflows by firm size
                    </h2>
                  </div>
                  <button
                    type="button"
                    onClick={() => navigate('features')}
                    className="text-sm font-semibold text-[#1D4ED8] hover:text-[#0D9488] inline-flex items-center gap-1 whitespace-nowrap transition-colors"
                  >
                    <span>Explore all 12 modules</span>
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>

                <div className="grid md:grid-cols-2 lg:grid-cols-4 gap-5">
                  {[
                    { page: 'solutions-individual' as const, icon: Scale, title: 'Individual Practising CAs', desc: 'Bulk-import clients, automate due-date alerts, and compute ITR regimes rapidly.', tone: 'teal' as AccentTone },
                    { page: 'solutions-small' as const, icon: Building2, title: 'Small CA Firms', desc: 'Coordinate article assistants, review queues, and monthly GST reconciliations.', tone: 'cobalt' as AccentTone },
                    { page: 'solutions-large' as const, icon: ShieldCheck, title: 'Large CA Partnerships', desc: 'Multi-branch oversight, CARO audit working papers, and partner sign-off logs.', tone: 'indigo' as AccentTone },
                    { page: 'solutions-corporate' as const, icon: FileCheck2, title: 'Corporate Client Portal', desc: 'Isolated client access for document uploads, compliance status, and invoices.', tone: 'amber' as AccentTone },
                  ].map((sol) => {
                    const style = TONE_STYLES[sol.tone];
                    return (
                      <button
                        key={sol.page}
                        type="button"
                        onClick={() => navigate(sol.page)}
                        className={`text-left bg-white border border-slate-200 ${style.topBar} ${style.cardHover} rounded-2xl p-6 transition-all hover:-translate-y-0.5 group`}
                      >
                        <div className={`w-10 h-10 rounded-xl ${style.iconBg} ${style.iconText} flex items-center justify-center`}>
                          <sol.icon className="w-5 h-5" />
                        </div>
                        <h3 className="mt-4 text-lg font-bold text-[#0B1F3A] group-hover:text-[#0D9488] transition-colors">
                          {sol.title}
                        </h3>
                        <p className="mt-2 text-sm text-slate-600 leading-relaxed">{sol.desc}</p>
                      </button>
                    );
                  })}
                </div>

                {/* Attributable Partner Testimonials */}
                <div className="mt-14 grid md:grid-cols-2 gap-6">
                  <div className="bg-white border border-slate-200 border-t-2 border-t-[#0D9488] rounded-2xl p-7 flex gap-5 items-start">
                    <img
                      src="/src/assets/images/partner_portrait_male_1796277329722.jpg"
                      alt="CA Rajeshwar Kulkarni, Managing Partner"
                      referrerPolicy="no-referrer"
                      className="w-16 h-16 rounded-xl object-cover shrink-0 border border-slate-200"
                    />
                    <div>
                      <p className="text-[15px] text-slate-700 leading-relaxed">
                        “Moving 340 SME GST retainers onto CA360 AI cut our monthly GSTR-2B reconciliation cycle from four days to one afternoon, with every mismatch documented for partner review.”
                      </p>
                      <p className="mt-3 text-xs font-semibold text-[#0B1F3A]">
                        CA Rajeshwar Kulkarni · Managing Partner, Kulkarni & Co. Chartered Accountants (Pune)
                      </p>
                    </div>
                  </div>
                  <div className="bg-white border border-slate-200 border-t-2 border-t-[#2563EB] rounded-2xl p-7 flex gap-5 items-start">
                    <img
                      src="/src/assets/images/partner_portrait_female_1796277328100.jpg"
                      alt="CA Meenakshi Iyer, Tax & Audit Partner"
                      referrerPolicy="no-referrer"
                      className="w-16 h-16 rounded-xl object-cover shrink-0 border border-slate-200"
                    />
                    <div>
                      <p className="text-[15px] text-slate-700 leading-relaxed">
                        “Having our Client Portal, Form 3CD working papers, and Old vs New Regime computations in one tenant-isolated workspace removed 70% of email back-and-forth during tax season.”
                      </p>
                      <p className="mt-3 text-xs font-semibold text-[#0B1F3A]">
                        CA Meenakshi Iyer · Senior Tax Partner, Iyer Sundaram Associates (Bengaluru)
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            </section>

            {/* Bottom Practice Launch Callout */}
            <section className="bg-gradient-to-r from-[#0B1F3A] via-[#0E3152] to-[#0F5257] text-white py-16">
              <div className="max-w-7xl mx-auto px-6 sm:px-8 flex flex-col lg:flex-row lg:items-center justify-between gap-8">
                <div className="max-w-2xl">
                  <p className="text-sm font-semibold text-teal-300">Ready in under two minutes</p>
                  <h2 className="mt-2 text-3xl sm:text-4xl font-bold tracking-tight">
                    Bring structured workflows and governed AI to your practice
                  </h2>
                  <p className="mt-3 text-base text-slate-200 leading-relaxed">
                    Provision an isolated Cloud Firestore tenant with Indian GST, Income Tax, Audit, and OCR modules pre-configured.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-4 shrink-0">
                  <button
                    type="button"
                    onClick={() => (isAuthenticated ? onEnterWorkspace() : navigate('auth'))}
                    className="px-6 py-3.5 bg-[#0D9488] text-white text-sm font-semibold rounded-xl hover:bg-[#14B8A6] transition-colors inline-flex items-center gap-2 whitespace-nowrap"
                  >
                    <span>{isAuthenticated ? 'Open Workspace' : 'Start 14-Day Free Trial'}</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => navigate('pricing')}
                    className="px-6 py-3.5 border border-white/25 text-white text-sm font-semibold rounded-xl hover:bg-white/10 transition-colors whitespace-nowrap"
                  >
                    View INR Pricing
                  </button>
                </div>
              </div>
            </section>
          </>
        );
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F8FAFC] text-slate-900">
      {/* Strict 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-40 bg-white/95 backdrop-blur border-b border-slate-200/90">
        <div className="max-w-7xl mx-auto px-6 sm:px-8 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Single text element wordmark */}
          <button
            type="button"
            onClick={() => navigate('home')}
            className="font-display text-xl font-extrabold tracking-tight text-[#0B1F3A] whitespace-nowrap shrink-0 cursor-pointer"
          >
            CA360 <span className="text-[#0D9488]">AI</span>
          </button>

          {/* Zone 2: 5 concise single-line nav links */}
          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600">
            <button
              type="button"
              onClick={() => navigate('features')}
              className={`hover:text-[#0B1F3A] transition-colors whitespace-nowrap shrink-0 ${
                currentPage === 'features' ? 'text-[#0B1F3A] font-semibold underline decoration-2 decoration-[#0D9488] underline-offset-8' : ''
              }`}
            >
              Features
            </button>
            <button
              type="button"
              onClick={() => navigate('ai-agents')}
              className={`hover:text-[#0B1F3A] transition-colors whitespace-nowrap shrink-0 ${
                currentPage === 'ai-agents' ? 'text-[#0B1F3A] font-semibold underline decoration-2 decoration-[#0D9488] underline-offset-8' : ''
              }`}
            >
              AI Agents
            </button>
            <button
              type="button"
              onClick={() => navigate('solutions-small')}
              className={`hover:text-[#0B1F3A] transition-colors whitespace-nowrap shrink-0 ${
                currentPage.startsWith('solutions') ? 'text-[#0B1F3A] font-semibold underline decoration-2 decoration-[#0D9488] underline-offset-8' : ''
              }`}
            >
              Solutions
            </button>
            <button
              type="button"
              onClick={() => navigate('pricing')}
              className={`hover:text-[#0B1F3A] transition-colors whitespace-nowrap shrink-0 ${
                currentPage === 'pricing' ? 'text-[#0B1F3A] font-semibold underline decoration-2 decoration-[#0D9488] underline-offset-8' : ''
              }`}
            >
              Pricing
            </button>
            <button
              type="button"
              onClick={() => navigate('blog')}
              className={`hover:text-[#0B1F3A] transition-colors whitespace-nowrap shrink-0 ${
                currentPage === 'blog' ? 'text-[#0B1F3A] font-semibold underline decoration-2 decoration-[#0D9488] underline-offset-8' : ''
              }`}
            >
              Resources
            </button>
          </nav>

          {/* Zone 3: 1 primary action */}
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => (isAuthenticated ? onEnterWorkspace() : navigate('auth'))}
              className="hidden sm:inline-flex items-center px-4 py-2 bg-gradient-to-r from-[#0B1F3A] to-[#0F766E] text-white text-xs font-semibold rounded-lg hover:from-[#132C4E] hover:to-[#0D9488] transition-all whitespace-nowrap shrink-0"
            >
              {isAuthenticated ? 'Open Workspace' : 'Firm Sign In'}
            </button>
            <button
              type="button"
              aria-label="Toggle navigation menu"
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              className="md:hidden p-2 text-slate-700 hover:bg-slate-100 rounded-lg"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {/* Mobile Drawer */}
        {mobileMenuOpen && (
          <div className="md:hidden border-t border-slate-200 bg-white px-6 py-4 space-y-2 text-sm">
            {(
              [
                ['home', 'Home'],
                ['features', 'Features'],
                ['ai-agents', 'AI Agents'],
                ['solutions-small', 'Solutions'],
                ['pricing', 'Pricing'],
                ['demo', 'Book Demo'],
                ['blog', 'Knowledge Centre'],
                ['faqs', 'FAQs'],
                ['contact', 'Contact'],
              ] as Array<[PublicPageId, string]>
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => navigate(id)}
                className="block w-full text-left py-2 text-slate-700 font-medium hover:text-[#0D9488]"
              >
                {label}
              </button>
            ))}
            <button
              type="button"
              onClick={() => (isAuthenticated ? onEnterWorkspace() : navigate('auth'))}
              className="w-full mt-2 py-2.5 bg-gradient-to-r from-[#0B1F3A] to-[#0F766E] text-white font-semibold rounded-lg"
            >
              {isAuthenticated ? 'Open Workspace' : 'Firm Sign In'}
            </button>
          </div>
        )}
      </header>

      <main className="flex-1">
        <motion.div
          key={currentPage}
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.18 }}
        >
          {renderPageContent()}
        </motion.div>
      </main>

      {/* Quiet Structured Footer */}
      <footer className="bg-[#08172C] text-slate-300 border-t border-slate-800">
        <div className="max-w-7xl mx-auto px-6 sm:px-8 py-14 grid sm:grid-cols-2 lg:grid-cols-4 gap-8 text-sm">
          <div>
            <p className="font-display text-lg font-extrabold text-white">
              CA360 <span className="text-teal-400">AI</span>
            </p>
            <p className="mt-2.5 text-xs text-slate-400 leading-relaxed">
              The intelligent multi-tenant operating system for Chartered Accountant firms across India.
            </p>
          </div>
          <div>
            <p className="text-xs font-semibold text-white mb-3.5">Platform</p>
            <ul className="space-y-2.5 text-xs">
              <li><button type="button" onClick={() => navigate('features')} className="hover:text-teal-300 transition-colors">12 Practice Modules</button></li>
              <li><button type="button" onClick={() => navigate('ai-agents')} className="hover:text-teal-300 transition-colors">AI Agent Ecosystem</button></li>
              <li><button type="button" onClick={() => navigate('pricing')} className="hover:text-teal-300 transition-colors">Pricing & Plans</button></li>
              <li><button type="button" onClick={() => navigate('demo')} className="hover:text-teal-300 transition-colors">Schedule Demo</button></li>
            </ul>
          </div>
          <div>
            <p className="text-xs font-semibold text-white mb-3.5">Solutions</p>
            <ul className="space-y-2.5 text-xs">
              <li><button type="button" onClick={() => navigate('solutions-individual')} className="hover:text-teal-300 transition-colors">Individual CAs</button></li>
              <li><button type="button" onClick={() => navigate('solutions-small')} className="hover:text-teal-300 transition-colors">Small CA Firms</button></li>
              <li><button type="button" onClick={() => navigate('solutions-large')} className="hover:text-teal-300 transition-colors">Large Partnerships</button></li>
              <li><button type="button" onClick={() => navigate('solutions-corporate')} className="hover:text-teal-300 transition-colors">Corporate Client Portal</button></li>
            </ul>
          </div>
          <div>
            <p className="text-xs font-semibold text-white mb-3.5">Governance & Company</p>
            <ul className="space-y-2.5 text-xs">
              <li><button type="button" onClick={() => navigate('about')} className="hover:text-teal-300 transition-colors">About Us</button></li>
              <li><button type="button" onClick={() => navigate('faqs')} className="hover:text-teal-300 transition-colors">FAQs</button></li>
              <li><button type="button" onClick={() => navigate('security')} className="hover:text-teal-300 transition-colors">Security & Compliance</button></li>
              <li><button type="button" onClick={() => navigate('privacy')} className="hover:text-teal-300 transition-colors">Privacy Policy</button></li>
              <li><button type="button" onClick={() => navigate('terms')} className="hover:text-teal-300 transition-colors">Terms & Conditions</button></li>
              <li><button type="button" onClick={() => navigate('contact')} className="hover:text-teal-300 transition-colors">Contact</button></li>
            </ul>
          </div>
        </div>
        <div className="border-t border-slate-800/80 py-5 px-6 sm:px-8 max-w-7xl mx-auto flex flex-col sm:flex-row justify-between items-center gap-2 text-xs text-slate-400">
          <span>© 2026 CA360 AI Practice Systems Pvt. Ltd. · Synthetic sample data used in trial workspaces.</span>
          <span className="inline-flex items-center gap-1.5">
            <Lock className="w-3.5 h-3.5 text-teal-400" />
            <span>Tenant-Isolated Cloud Firestore</span>
          </span>
        </div>
      </footer>
    </div>
  );
};

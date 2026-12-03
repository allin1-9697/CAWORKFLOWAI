import type { User } from 'firebase/auth';
import { doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import {
  Bot,
  Briefcase,
  Building2,
  Calculator,
  CalendarClock,
  FileCheck2,
  FileText,
  Globe,
  Landmark,
  LayoutDashboard,
  Lock,
  LogOut,
  Menu,
  Receipt,
  Scale,
  Shield,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import React, { useEffect, useState } from 'react';
import type { WorkspaceDataState } from '../../hooks/useFirmWorkspace';
import { db } from '../../lib/firebase';
import { getFirmTrialStatus, getPlanLimits, PLAN_CATALOG } from '../../lib/plans';
import { makeSafeId } from '../../lib/validators';
import type { Firm, WorkspaceModuleId } from '../../types/ca360';
import { AiAgentsPanel } from './AiAgentsPanel';
import { AuditMcaAccountingPayrollView } from './AuditMcaAccountingPayrollView';
import { DashboardOverview } from './DashboardOverview';
import { DocsTasksBillingView } from './DocsTasksBillingView';
import { FirmAndCrmView } from './FirmAndCrmView';
import { GstAndTaxView } from './GstAndTaxView';
import { SuperAdminView } from './SuperAdminView';

interface WorkspaceShellProps {
  user: User;
  isSuperAdmin: boolean;
  data: WorkspaceDataState;
  onSignOut: () => void;
  onViewPublicSite: () => void;
}

const ALL_NAV_ITEMS: Array<{ id: WorkspaceModuleId; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'overview', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'firm', label: 'A. Firm & Staff', icon: Building2 },
  { id: 'crm', label: 'B. Clients CRM', icon: Users },
  { id: 'gst', label: 'C. GST Workflows', icon: Receipt },
  { id: 'income-tax', label: 'D. Income Tax & TDS', icon: Calculator },
  { id: 'audit', label: 'E. Audit & Assurance', icon: Scale },
  { id: 'mca', label: 'F. MCA & ROC', icon: Landmark },
  { id: 'accounting', label: 'G. Accounting', icon: Briefcase },
  { id: 'payroll', label: 'H. Payroll & PF', icon: Wallet },
  { id: 'documents', label: 'I. Documents OCR', icon: FileText },
  { id: 'tasks', label: 'J. Tasks & Calendar', icon: CalendarClock },
  { id: 'client-portal', label: 'K. Client Portal', icon: Globe },
  { id: 'billing', label: 'L. Billing & Plans', icon: FileCheck2 },
  { id: 'ai-agents', label: 'AI Agents (12)', icon: Bot },
  { id: 'automation', label: 'Automation Rules', icon: CalendarClock },
];

export const WorkspaceShell: React.FC<WorkspaceShellProps> = ({
  user,
  isSuperAdmin,
  data,
  onSignOut,
  onViewPublicSite,
}) => {
  const [activeModule, setActiveModule] = useState<WorkspaceModuleId>(
    data.isClientUser ? 'client-portal' : 'overview'
  );
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [assistantDrawerOpen, setAssistantDrawerOpen] = useState(false);

  // Upgrade request state when trial/plan is locked
  const [upgradePlan, setUpgradePlan] = useState<'starter' | 'professional' | 'enterprise'>('starter');
  const [paymentRef, setPaymentRef] = useState('');
  const [upgradeSubmitted, setUpgradeSubmitted] = useState(false);
  const [upgradeBusy, setUpgradeBusy] = useState(false);

  useEffect(() => {
    if (data.isClientUser && activeModule !== 'client-portal' && activeModule !== 'documents') {
      setActiveModule('client-portal');
    }
  }, [data.isClientUser, activeModule]);

  const baseNav = data.isClientUser
    ? ALL_NAV_ITEMS.filter((item) => item.id === 'client-portal' || item.id === 'documents')
    : data.isStaffMember
    ? ALL_NAV_ITEMS.filter((item) =>
        ['overview', 'firm', 'crm', 'documents', 'tasks', 'ai-agents'].includes(item.id)
      )
    : ALL_NAV_ITEMS;

  const visibleNav = isSuperAdmin
    ? [...baseNav, { id: 'super-admin' as const, label: 'Super Admin', icon: Shield }]
    : baseNav;

  const activeLabel = visibleNav.find((n) => n.id === activeModule)?.label || 'Dashboard';

  const trialStatus = getFirmTrialStatus(data.firm);
  const planLimits = getPlanLimits(data.firm?.plan);
  const isWorkspaceLocked = trialStatus.isLocked && !isSuperAdmin;

  const handleSubmitUpgradeRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!data.firm) return;
    setUpgradeBusy(true);
    try {
      const leadId = makeSafeId('upg');
      await setDoc(doc(db, 'demoLeads', leadId), {
        id: leadId,
        name: user.displayName || 'Managing Partner',
        email: user.email || '',
        firmName: data.firm.name,
        firmSize: `Upgrade to ${upgradePlan.toUpperCase()}`,
        message: `Firm ID: ${data.firm.id} | Plan: ${upgradePlan.toUpperCase()} | Ref/Contact: ${paymentRef.trim() || 'Requested activation'}`,
        createdAt: serverTimestamp(),
      });
      if (data.isFirmOwner) {
        await updateDoc(doc(db, 'firms', data.firm.id), {
          requestedPlan: upgradePlan as Firm['requestedPlan'],
          updatedAt: serverTimestamp(),
        });
      }
      setUpgradeSubmitted(true);
    } finally {
      setUpgradeBusy(false);
    }
  };

  const renderModule = () => {
    if (data.loading) {
      return (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-500">
          Loading isolated CA firm workspace from Cloud Firestore...
        </div>
      );
    }

    if (isWorkspaceLocked && activeModule !== 'billing') {
      return (
        <div className="max-w-xl mx-auto bg-white border border-red-200 rounded-2xl p-8 space-y-5 shadow-sm mt-6">
          <div className="inline-flex items-center gap-2 text-xs font-semibold text-red-700">
            <Lock className="w-4 h-4" />
            <span>Workspace Subscription Required</span>
          </div>
          <div>
            <h2 className="text-2xl font-bold text-[#0B1F3A]">
              {trialStatus.isTrialExpired ? '14-Day Free Trial Ended' : 'Subscription Paused'}
            </h2>
            <p className="mt-2 text-sm text-slate-600 leading-relaxed">
              {trialStatus.lockReason} All your firm clients, GST records, documents, and audit logs remain safely preserved in Cloud Firestore.
            </p>
          </div>

          {upgradeSubmitted ? (
            <div className="p-4 bg-teal-50 border border-teal-200 rounded-xl text-xs text-teal-900 space-y-1">
              <p className="font-semibold">Activation request sent to CA360 AI Billing</p>
              <p>
                Your request for <strong>{upgradePlan.toUpperCase()}</strong> has been logged for immediate verification by our onboarding team.
              </p>
            </div>
          ) : (
            <form onSubmit={handleSubmitUpgradeRequest} className="space-y-3.5 pt-2 border-t border-slate-200">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Select Plan Tier</label>
                <select
                  value={upgradePlan}
                  onChange={(e) => setUpgradePlan(e.target.value as typeof upgradePlan)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white"
                >
                  <option value="starter">
                    Starter — ₹{PLAN_CATALOG.starter.annualPriceInr.toLocaleString('en-IN')}/mo annual (₹{PLAN_CATALOG.starter.monthlyPriceInr.toLocaleString('en-IN')}/mo monthly · 100 clients · 5 seats)
                  </option>
                  <option value="professional">
                    Professional — ₹{PLAN_CATALOG.professional.annualPriceInr.toLocaleString('en-IN')}/mo annual (₹{PLAN_CATALOG.professional.monthlyPriceInr.toLocaleString('en-IN')}/mo monthly · 750 clients · 25 seats)
                  </option>
                  <option value="enterprise">
                    Enterprise — ₹{PLAN_CATALOG.enterprise.annualPriceInr.toLocaleString('en-IN')}/mo annual (₹{PLAN_CATALOG.enterprise.monthlyPriceInr.toLocaleString('en-IN')}/mo monthly · Unlimited)
                  </option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Phone / UPI / NEFT Reference or Billing Note
                </label>
                <input
                  type="text"
                  value={paymentRef}
                  onChange={(e) => setPaymentRef(e.target.value)}
                  placeholder="e.g. +91 98xxx xxxxx or UTR / invoice request"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                />
              </div>
              <button
                type="submit"
                disabled={upgradeBusy}
                className="w-full py-2.5 bg-[#0D9488] text-white text-xs font-semibold rounded-lg hover:bg-[#0F766E] disabled:opacity-60"
              >
                {upgradeBusy ? 'Submitting Request...' : 'Request Plan Activation'}
              </button>
            </form>
          )}
        </div>
      );
    }

    switch (activeModule) {
      case 'overview':
        return <DashboardOverview data={data} onNavigateModule={setActiveModule} />;
      case 'firm':
      case 'crm':
        return <FirmAndCrmView mode={activeModule} data={data} />;
      case 'gst':
      case 'income-tax':
        return <GstAndTaxView mode={activeModule} data={data} />;
      case 'audit':
      case 'mca':
      case 'accounting':
      case 'payroll':
        return <AuditMcaAccountingPayrollView mode={activeModule} data={data} />;
      case 'documents':
      case 'tasks':
      case 'billing':
      case 'client-portal':
      case 'automation':
        return <DocsTasksBillingView mode={activeModule} data={data} />;
      case 'ai-agents':
        return <AiAgentsPanel data={data} />;
      case 'super-admin':
        return isSuperAdmin ? <SuperAdminView data={data} /> : <DashboardOverview data={data} onNavigateModule={setActiveModule} />;
      default:
        return <DashboardOverview data={data} onNavigateModule={setActiveModule} />;
    }
  };

  return (
    <div className="min-h-screen flex bg-slate-50 text-slate-900">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col bg-[#0B1F3A] text-slate-200 shrink-0">
        <div className="h-16 px-5 flex items-center justify-between border-b border-slate-800">
          <span className="text-base font-extrabold tracking-tight text-white">CA360 AI</span>
          <button
            type="button"
            onClick={onViewPublicSite}
            className="text-xs text-teal-300 hover:underline"
          >
            Public Site
          </button>
        </div>
        <div className="px-4 py-3 border-b border-slate-800/80">
          <p className="text-xs text-slate-400 truncate">
            {data.isClientUser ? 'Client Portal Access' : data.isStaffMember ? `Staff (${data.userRole})` : 'Active Firm Tenant'}
          </p>
          <p className="text-xs font-semibold text-white truncate">{data.firm?.name || 'Firm Workspace'}</p>
        </div>
        <nav className="flex-1 overflow-y-auto px-3 py-3 space-y-0.5">
          {visibleNav.map((item) => {
            const active = activeModule === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveModule(item.id)}
                className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium transition-colors ${
                  active
                    ? 'bg-[#0D9488] text-white'
                    : 'text-slate-300 hover:bg-[#132C4E] hover:text-white'
                }`}
              >
                <item.icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>
        <div className="p-4 border-t border-slate-800 flex items-center justify-between gap-2 text-xs">
          <span className="truncate text-slate-400">{user.email}</span>
          <button
            type="button"
            onClick={onSignOut}
            title="Sign Out"
            className="p-1.5 text-slate-300 hover:text-white hover:bg-[#132C4E] rounded"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </aside>

      {/* Mobile Sidebar Drawer */}
      {sidebarOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="w-64 bg-[#0B1F3A] text-slate-200 flex flex-col h-full">
            <div className="h-14 px-4 flex items-center justify-between border-b border-slate-800">
              <span className="font-bold text-white">CA360 AI</span>
              <button type="button" onClick={() => setSidebarOpen(false)} className="text-slate-300">
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 overflow-y-auto p-3 space-y-1">
              {visibleNav.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setActiveModule(item.id);
                    setSidebarOpen(false);
                  }}
                  className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium ${
                    activeModule === item.id ? 'bg-[#0D9488] text-white' : 'text-slate-300'
                  }`}
                >
                  <item.icon className="w-4 h-4" />
                  <span>{item.label}</span>
                </button>
              ))}
            </nav>
          </div>
          <div className="flex-1 bg-slate-900/40" onClick={() => setSidebarOpen(false)} />
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="h-16 bg-white border-b border-slate-200 px-6 flex items-center justify-between gap-4 sticky top-0 z-30">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden p-2 text-slate-700 hover:bg-slate-100 rounded-lg"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="text-xs sm:text-sm truncate">
              <span className="text-slate-400">CA360 AI</span>
              <span className="mx-2 text-slate-300">/</span>
              <span className="font-semibold text-[#0B1F3A]">{activeLabel}</span>
            </div>
          </div>

          <div className="flex items-center gap-4 shrink-0">
            {data.firm && !data.isClientUser && (
              <div className="hidden md:flex items-center gap-3 text-xs font-mono tabular-nums text-slate-600">
                <span>
                  {planLimits.label}
                  {data.firm.plan === 'trial' && trialStatus.daysRemaining !== null
                    ? ` · ${trialStatus.daysRemaining}d left`
                    : ''}
                </span>
                {Number.isFinite(planLimits.maxClients) && (
                  <span className="text-slate-400">
                    {data.clients.length}/{planLimits.maxClients} clients
                  </span>
                )}
                {data.isFirmOwner && (
                  <button
                    type="button"
                    onClick={() => setActiveModule('billing')}
                    className="font-sans font-medium text-[#0D9488] hover:underline"
                  >
                    Manage Plan
                  </button>
                )}
              </div>
            )}

            {!data.isClientUser && !isWorkspaceLocked && (
              <button
                type="button"
                onClick={() => setAssistantDrawerOpen(!assistantDrawerOpen)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#0D9488] text-white text-xs font-medium rounded-lg hover:bg-[#0F766E] transition-colors whitespace-nowrap"
              >
                <Bot className="w-4 h-4" />
                <span>AI Assistant</span>
              </button>
            )}
          </div>
        </header>

        <main className="flex-1 p-6 max-w-7xl w-full mx-auto">{renderModule()}</main>
      </div>

      {/* Persistent Slide-Over AI Assistant Drawer */}
      {assistantDrawerOpen && !data.isClientUser && !isWorkspaceLocked && (
        <div className="fixed inset-y-0 right-0 z-50 w-full max-w-md bg-slate-50 border-l border-slate-200 shadow-xl flex flex-col">
          <div className="h-16 px-4 bg-white border-b border-slate-200 flex items-center justify-between">
            <span className="text-sm font-bold text-[#0B1F3A]">CA360 AI Assistant</span>
            <button
              type="button"
              onClick={() => setAssistantDrawerOpen(false)}
              className="p-1.5 text-slate-600 hover:bg-slate-100 rounded-lg"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="flex-1 p-4 overflow-hidden">
            <AiAgentsPanel data={data} compactDrawer />
          </div>
        </div>
      )}
    </div>
  );
};

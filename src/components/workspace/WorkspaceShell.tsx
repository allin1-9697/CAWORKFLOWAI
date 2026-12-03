import type { User } from 'firebase/auth';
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
  LogOut,
  Menu,
  Receipt,
  Scale,
  Shield,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import React, { useState } from 'react';
import type { WorkspaceDataState } from '../../hooks/useFirmWorkspace';
import type { WorkspaceModuleId } from '../../types/ca360';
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

const NAV_ITEMS: Array<{ id: WorkspaceModuleId; label: string; icon: React.ComponentType<{ className?: string }> }> = [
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
  const [activeModule, setActiveModule] = useState<WorkspaceModuleId>('overview');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [assistantDrawerOpen, setAssistantDrawerOpen] = useState(false);

  const visibleNav = isSuperAdmin
    ? [...NAV_ITEMS, { id: 'super-admin' as const, label: 'Super Admin', icon: Shield }]
    : NAV_ITEMS;

  const activeLabel = visibleNav.find((n) => n.id === activeModule)?.label || 'Dashboard';

  const renderModule = () => {
    if (data.loading) {
      return (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-500">
          Loading isolated CA firm workspace from Cloud Firestore...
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
          <p className="text-xs text-slate-400 truncate">Active Firm Tenant</p>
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

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => setAssistantDrawerOpen(!assistantDrawerOpen)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#0D9488] text-white text-xs font-medium rounded-lg hover:bg-[#0F766E] transition-colors whitespace-nowrap"
            >
              <Bot className="w-4 h-4" />
              <span>AI Assistant</span>
            </button>
          </div>
        </header>

        <main className="flex-1 p-6 max-w-7xl w-full mx-auto">{renderModule()}</main>
      </div>

      {/* Persistent Slide-Over AI Assistant Drawer */}
      {assistantDrawerOpen && (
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

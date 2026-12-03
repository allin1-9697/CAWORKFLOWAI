import { Download, FileSpreadsheet } from 'lucide-react';
import React, { useMemo, useState } from 'react';
import { exportRowsToExcel, formatInr } from '../../lib/exports';
import type { WorkspaceDataState } from '../../hooks/useFirmWorkspace';
import type { WorkspaceModuleId } from '../../types/ca360';

interface DashboardOverviewProps {
  data: WorkspaceDataState;
  onNavigateModule: (mod: WorkspaceModuleId) => void;
}

export const DashboardOverview: React.FC<DashboardOverviewProps> = ({ data, onNavigateModule }) => {
  const [fyFilter, setFyFilter] = useState<'ALL' | 'FY 2026-27' | 'FY 2025-26'>('ALL');
  const [moduleFilter, setModuleFilter] = useState<string>('ALL');

  const filteredTasks = useMemo(() => {
    return data.tasks.filter((t) => {
      if (fyFilter !== 'ALL' && t.financialYear && t.financialYear !== fyFilter) return false;
      if (moduleFilter !== 'ALL' && t.module !== moduleFilter) return false;
      return true;
    });
  }, [data.tasks, fyFilter, moduleFilter]);

  const activeClients = data.clients.filter((c) => c.status === 'Active').length;
  const pendingTasks = filteredTasks.filter((t) => t.status !== 'Completed').length;
  const overdueTasks = filteredTasks.filter((t) => t.status === 'Overdue').length;
  const totalBilled = data.invoices.reduce((s, inv) => s + (inv.totalAmount || 0), 0);
  const outstandingAmount = data.invoices
    .filter((i) => i.status === 'Sent' || i.status === 'Overdue')
    .reduce((s, i) => s + (i.totalAmount || 0), 0);
  const pendingApprovals = data.aiLogs.filter((l) => l.approvalStatus === 'Pending Approval').length;

  const gstFiledOrApproved = data.gstRecords.filter(
    (g) => g.status === 'Approved' || g.status === 'Filed'
  ).length;
  const itrFiledOrApproved = data.taxReturns.filter(
    (r) => r.status === 'Approved' || r.status === 'Filed' || r.status === 'Partner Review'
  ).length;

  const moduleDistribution = useMemo(() => {
    const counts: Record<string, number> = {
      GST: 0,
      'Income Tax': 0,
      Audit: 0,
      MCA: 0,
      Accounting: 0,
      Payroll: 0,
    };
    data.tasks.forEach((t) => {
      if (counts[t.module] !== undefined) counts[t.module] += 1;
    });
    const max = Math.max(1, ...Object.values(counts));
    return Object.entries(counts).map(([name, count]) => ({
      name,
      count,
      pct: Math.round((count / max) * 100),
    }));
  }, [data.tasks]);

  const handleExportSummary = () => {
    const rows = data.clients.map((c) => ({
      Client: c.name,
      EntityType: c.entityType,
      PAN: c.pan,
      GSTIN: c.gstin || '-',
      Risk: c.riskLevel,
      KYC: c.kycStatus,
      Status: c.status,
    }));
    exportRowsToExcel(rows, 'CA360_Practice_Summary', `${data.firm?.name || 'CA360'}_Summary.xlsx`);
  };

  return (
    <div className="space-y-6">
      {/* Filter Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-4 bg-white border border-slate-200 rounded-xl p-4">
        <div>
          <h2 className="text-lg font-bold text-[#0B1F3A]">Practice Command Overview</h2>
          <p className="text-xs text-slate-500">
            Live Firestore workspace metrics · {data.firm?.city || 'India'} · ICAI FRN {data.firm?.icaiFrn || 'Pending'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <select
            value={fyFilter}
            onChange={(e) => setFyFilter(e.target.value as typeof fyFilter)}
            className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white text-slate-700"
          >
            <option value="ALL">All Financial Years</option>
            <option value="FY 2026-27">FY 2026-27 (AY 2027-28)</option>
            <option value="FY 2025-26">FY 2025-26 (AY 2026-27)</option>
          </select>

          <select
            value={moduleFilter}
            onChange={(e) => setModuleFilter(e.target.value)}
            className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white text-slate-700"
          >
            <option value="ALL">All Practice Lines</option>
            <option value="GST">GST</option>
            <option value="Income Tax">Income Tax</option>
            <option value="Audit">Audit</option>
            <option value="MCA">MCA / ROC</option>
          </select>

          <button
            type="button"
            onClick={handleExportSummary}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-[#0B1F3A] text-white text-xs font-medium rounded-lg hover:bg-[#132C4E] transition-colors whitespace-nowrap"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            <span>Export Client Register</span>
          </button>
        </div>
      </div>

      {/* Primary KPI Grid */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <button
          type="button"
          onClick={() => onNavigateModule('crm')}
          className="text-left bg-white border border-slate-200 rounded-xl p-5 hover:border-[#0D9488] transition-colors"
        >
          <p className="text-xs text-slate-500">Total / Active Clients</p>
          <p className="mt-2 text-2xl font-bold text-[#0B1F3A] font-mono tabular-nums">
            {data.clients.length} / {activeClients}
          </p>
          <p className="mt-1 text-xs text-[#0D9488]">Team members: {data.members.length}</p>
        </button>

        <button
          type="button"
          onClick={() => onNavigateModule('tasks')}
          className="text-left bg-white border border-slate-200 rounded-xl p-5 hover:border-[#0D9488] transition-colors"
        >
          <p className="text-xs text-slate-500">Pending / Overdue Tasks</p>
          <p className="mt-2 text-2xl font-bold text-[#0B1F3A] font-mono tabular-nums">
            {pendingTasks} / <span className={overdueTasks > 0 ? 'text-red-600' : ''}>{overdueTasks}</span>
          </p>
          <p className="mt-1 text-xs text-slate-500">Across {data.firm?.branches?.length || 1} branches</p>
        </button>

        <button
          type="button"
          onClick={() => onNavigateModule('billing')}
          className="text-left bg-white border border-slate-200 rounded-xl p-5 hover:border-[#0D9488] transition-colors"
        >
          <p className="text-xs text-slate-500">Billed / Outstanding Fees</p>
          <p className="mt-2 text-2xl font-bold text-[#0B1F3A] font-mono tabular-nums">
            {formatInr(totalBilled)}
          </p>
          <p className="mt-1 text-xs text-amber-700 font-mono tabular-nums">
            Receivable: {formatInr(outstandingAmount)}
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigateModule('ai-agents')}
          className="text-left bg-white border border-slate-200 rounded-xl p-5 hover:border-[#0D9488] transition-colors"
        >
          <p className="text-xs text-slate-500">AI Runs / Pending Sign-Off</p>
          <p className="mt-2 text-2xl font-bold text-[#0B1F3A] font-mono tabular-nums">
            {data.aiLogs.length} / {pendingApprovals}
          </p>
          <p className="mt-1 text-xs text-[#0D9488]">Human approval queue active</p>
        </button>
      </div>

      {/* Statutory Progress & Workload Split */}
      <div className="grid lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-semibold text-[#0B1F3A]">Upcoming Compliance Deadlines</h3>
            <button
              type="button"
              onClick={() => onNavigateModule('tasks')}
              className="text-xs font-medium text-[#0D9488] hover:underline"
            >
              Manage all tasks
            </button>
          </div>
          {filteredTasks.length === 0 ? (
            <div className="py-10 text-center text-sm text-slate-500">
              No compliance tasks match the selected filters.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-xs text-slate-500">
                    <th className="pb-2.5 font-medium">Task & Client</th>
                    <th className="pb-2.5 font-medium">Module</th>
                    <th className="pb-2.5 font-medium">Due Date</th>
                    <th className="pb-2.5 font-medium text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredTasks.slice(0, 6).map((t) => (
                    <tr key={t.id} className="hover:bg-slate-50">
                      <td className="py-3 pr-3">
                        <p className="font-medium text-slate-900">{t.title}</p>
                        <p className="text-xs text-slate-500">{t.clientName || 'Firm Internal'}</p>
                      </td>
                      <td className="py-3 pr-3 text-xs text-slate-600">{t.module}</td>
                      <td className="py-3 pr-3 text-xs font-mono tabular-nums text-slate-600">{t.dueDate}</td>
                      <td className="py-3 text-right text-xs font-medium">
                        <span
                          className={
                            t.status === 'Overdue'
                              ? 'text-red-700'
                              : t.status === 'Completed'
                              ? 'text-emerald-700'
                              : 'text-amber-700'
                          }
                        >
                          {t.status}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-6">
          <div>
            <h3 className="text-sm font-semibold text-[#0B1F3A]">Statutory Progress</h3>
            <div className="mt-4 space-y-4">
              <div>
                <div className="flex justify-between text-xs mb-1">
                  <span className="text-slate-600">GST Filings Approved / Filed</span>
                  <span className="font-mono tabular-nums font-medium text-[#0B1F3A]">
                    {gstFiledOrApproved} / {data.gstRecords.length}
                  </span>
                </div>
                <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-[#0D9488]"
                    style={{
                      width: `${data.gstRecords.length ? Math.round((gstFiledOrApproved / data.gstRecords.length) * 100) : 0}%`,
                    }}
                  />
                </div>
              </div>
              <div>
                <div className="flex justify-between text-xs mb-1">
                  <span className="text-slate-600">Income Tax Review / Filed</span>
                  <span className="font-mono tabular-nums font-medium text-[#0B1F3A]">
                    {itrFiledOrApproved} / {data.taxReturns.length}
                  </span>
                </div>
                <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-[#0B1F3A]"
                    style={{
                      width: `${data.taxReturns.length ? Math.round((itrFiledOrApproved / data.taxReturns.length) * 100) : 0}%`,
                    }}
                  />
                </div>
              </div>
            </div>
          </div>

          <div className="pt-4 border-t border-slate-200">
            <h3 className="text-sm font-semibold text-[#0B1F3A] mb-3">Task Load by Practice Line</h3>
            <div className="space-y-2.5">
              {moduleDistribution.map((row) => (
                <div key={row.name} className="flex items-center gap-3 text-xs">
                  <span className="w-24 text-slate-600 shrink-0">{row.name}</span>
                  <div className="flex-1 h-2 bg-slate-100 rounded-full overflow-hidden">
                    <div className="h-full bg-[#0B1F3A]" style={{ width: `${row.pct}%` }} />
                  </div>
                  <span className="w-6 text-right font-mono tabular-nums text-slate-700">{row.count}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="pt-3 border-t border-slate-200 flex items-center justify-between text-xs">
            <span className="text-slate-500">Audit Engagements Active: {data.audits.length}</span>
            <button
              type="button"
              onClick={() => onNavigateModule('documents')}
              className="text-[#0D9488] font-medium inline-flex items-center gap-1 hover:underline"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{data.documents.length} Vault Docs</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

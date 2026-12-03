import { doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { CheckCircle2, CreditCard, Download, Plus, ShieldCheck } from 'lucide-react';
import React, { useMemo, useState } from 'react';
import type { WorkspaceDataState } from '../../hooks/useFirmWorkspace';
import { downloadInvoicePdf, formatInr } from '../../lib/exports';
import { auth, db, handleFirestoreError, OperationType } from '../../lib/firebase';
import { getFirmTrialStatus, getPlanLimits, PLAN_CATALOG, type PlanId } from '../../lib/plans';
import { clampStr, makeSafeId } from '../../lib/validators';
import type { Invoice, Task } from '../../types/ca360';
import { DocumentProcessingView } from './DocumentProcessingView';

interface DocsTasksBillingProps {
  mode: 'documents' | 'tasks' | 'billing' | 'client-portal' | 'automation';
  data: WorkspaceDataState;
}

export const DocsTasksBillingView: React.FC<DocsTasksBillingProps> = ({ mode, data }) => {
  const firm = data.firm;
  const defaultClient = data.clients[0]?.name || 'General Client';

  const [showAddTask, setShowAddTask] = useState(false);
  const [taskForm, setTaskForm] = useState({
    clientName: defaultClient,
    title: '',
    module: 'GST' as Task['module'],
    dueDate: '2026-12-20',
    priority: 'High' as Task['priority'],
    assigneeName: data.members[0]?.name || 'Partner',
    recurrence: 'Monthly' as NonNullable<Task['recurrence']>,
  });

  const [showAddInvoice, setShowAddInvoice] = useState(false);
  const [invoiceForm, setInvoiceForm] = useState({
    clientName: defaultClient,
    service: 'Monthly GST Retainer & Advisory',
    baseAmount: 25000,
    dueDate: '2026-12-25',
  });

  const [upgradePlan, setUpgradePlan] = useState<PlanId>('starter');
  const [upgradeNote, setUpgradeNote] = useState('');
  const [upgradeSubmitting, setUpgradeSubmitting] = useState(false);
  const [upgradeSent, setUpgradeSent] = useState(false);

  const [portalClientName, setPortalClientName] = useState(defaultClient);
  const [portalQuery, setPortalQuery] = useState('');
  const [portalSubmitted, setPortalSubmitted] = useState(false);
  const [portalError, setPortalError] = useState<string | null>(null);

  const effectivePortalClientName = useMemo(() => {
    if (data.clients.some((c) => c.name === portalClientName)) return portalClientName;
    return data.clients[0]?.name || 'General Client';
  }, [data.clients, portalClientName]);

  if (!firm) return null;

  if (mode === 'documents') {
    return <DocumentProcessingView data={data} />;
  }

  if (mode === 'tasks') {
    const selectedTaskClientName = data.clients.some((c) => c.name === taskForm.clientName)
      ? taskForm.clientName
      : defaultClient;

    const createTask = async (e: React.FormEvent) => {
      e.preventDefault();
      const id = makeSafeId('tsk');
      const matchedClient = data.clients.find((c) => c.name === selectedTaskClientName);
      const matchedMember = data.members.find((m) => m.name === taskForm.assigneeName);
      try {
        await setDoc(doc(db, 'firms', firm.id, 'tasks', id), {
          id,
          firmId: firm.id,
          firmOwnerId: firm.ownerId,
          assignedToUid: matchedMember?.id || firm.ownerId,
          ...(matchedClient?.id ? { clientId: matchedClient.id } : {}),
          ...(matchedClient?.clientUid ? { clientUid: matchedClient.clientUid } : {}),
          clientName: clampStr(selectedTaskClientName, 160),
          title: clampStr(taskForm.title, 200),
          module: taskForm.module,
          dueDate: taskForm.dueDate,
          priority: taskForm.priority,
          assigneeName: clampStr(taskForm.assigneeName || data.members[0]?.name || 'Partner', 120),
          recurrence: taskForm.recurrence,
          status: 'Pending',
          financialYear: 'FY 2026-27',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        setShowAddTask(false);
        setTaskForm({ ...taskForm, title: '' });
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `firms/${firm.id}/tasks/${id}`);
      }
    };

    const cycleTaskStatus = async (t: Task) => {
      const order: Task['status'][] = ['Pending', 'In Progress', 'Under Review', 'Completed'];
      const idx = order.indexOf(t.status);
      const next = idx === -1 ? 'In Progress' : order[(idx + 1) % order.length];
      try {
        await updateDoc(doc(db, 'firms', firm.id, 'tasks', t.id), {
          status: next,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `firms/${firm.id}/tasks/${t.id}`);
      }
    };

    return (
      <div className="space-y-6">
        <div className="bg-white border border-slate-200 rounded-xl p-5 flex items-center justify-between gap-4">
          <div>
            <p className="text-xs font-medium text-[#0D9488]">Module J · Task & Compliance Workflow</p>
            <h2 className="text-lg font-bold text-[#0B1F3A]">Recurring Statutory Deadlines & Escalations</h2>
          </div>
          {!data.isClientUser && (
            <button
              type="button"
              onClick={() => setShowAddTask(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#0B1F3A] text-white text-xs font-medium rounded-lg whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span>Create Task</span>
            </button>
          )}
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-xs text-slate-500">
                <th className="pb-2.5 font-medium">Task & Client</th>
                <th className="pb-2.5 font-medium">Module & Recurrence</th>
                <th className="pb-2.5 font-medium">Assignee</th>
                <th className="pb-2.5 font-medium">Due Date</th>
                <th className="pb-2.5 font-medium">Priority</th>
                <th className="pb-2.5 font-medium text-right">Status (Click to advance)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.tasks.map((t) => (
                <tr key={t.id} className="hover:bg-slate-50">
                  <td className="py-3 pr-4">
                    <p className="font-medium text-slate-900">{t.title}</p>
                    <p className="text-xs text-slate-500">{t.clientName}</p>
                  </td>
                  <td className="py-3 pr-4 text-xs text-slate-700">{t.module} · {t.recurrence || 'None'}</td>
                  <td className="py-3 pr-4 text-xs text-slate-600">{t.assigneeName}</td>
                  <td className="py-3 pr-4 text-xs font-mono text-slate-600">{t.dueDate}</td>
                  <td className={`py-3 pr-4 text-xs font-medium ${t.priority === 'Critical' ? 'text-red-700' : 'text-slate-700'}`}>
                    {t.priority}
                  </td>
                  <td className="py-3 text-right">
                    <button
                      type="button"
                      disabled={data.isClientUser}
                      onClick={() => cycleTaskStatus(t)}
                      className="text-xs font-medium text-[#0D9488] hover:underline disabled:no-underline disabled:text-slate-500"
                    >
                      {t.status}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {showAddTask && (
          <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
            <form onSubmit={createTask} className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6 space-y-3.5">
              <h3 className="text-lg font-bold text-[#0B1F3A]">Assign Compliance Task</h3>
              <select
                value={selectedTaskClientName}
                onChange={(e) => setTaskForm({ ...taskForm, clientName: e.target.value })}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white"
              >
                {data.clients.length === 0 ? (
                  <option value="General Client">General Client</option>
                ) : (
                  data.clients.map((c) => (
                    <option key={c.id} value={c.name}>{c.name}</option>
                  ))
                )}
              </select>
              <input
                type="text"
                required
                placeholder="Task Title (e.g. GSTR-1 December Filing)"
                value={taskForm.title}
                onChange={(e) => setTaskForm({ ...taskForm, title: e.target.value })}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
              />
              <div className="grid grid-cols-2 gap-3">
                <select
                  value={taskForm.module}
                  onChange={(e) => setTaskForm({ ...taskForm, module: e.target.value as Task['module'] })}
                  className="px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white"
                >
                  <option value="GST">GST</option>
                  <option value="Income Tax">Income Tax</option>
                  <option value="Audit">Audit</option>
                  <option value="MCA">MCA</option>
                  <option value="Accounting">Accounting</option>
                  <option value="Payroll">Payroll</option>
                </select>
                <input
                  type="date"
                  value={taskForm.dueDate}
                  onChange={(e) => setTaskForm({ ...taskForm, dueDate: e.target.value })}
                  className="px-3 py-2 border border-slate-300 rounded-lg text-sm"
                />
              </div>
              {data.members.length > 0 && (
                <select
                  value={taskForm.assigneeName}
                  onChange={(e) => setTaskForm({ ...taskForm, assigneeName: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white"
                >
                  {data.members.map((m) => (
                    <option key={m.id} value={m.name}>{m.name} ({m.role})</option>
                  ))}
                </select>
              )}
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setShowAddTask(false)} className="px-4 py-2 text-xs text-slate-600">Cancel</button>
                <button type="submit" className="px-4 py-2 bg-[#0B1F3A] text-white text-xs font-medium rounded-lg">Create Task</button>
              </div>
            </form>
          </div>
        )}
      </div>
    );
  }

  if (mode === 'billing') {
    const limits = getPlanLimits(firm.plan);
    const trialStatus = getFirmTrialStatus(firm);
    const aiRunsCount = Math.max(
      firm.aiRunsUsed || 0,
      data.aiLogs.length + data.documents.filter((d) => d.confidenceScore !== undefined).length
    );

    const selectedInvoiceClientName = data.clients.some((c) => c.name === invoiceForm.clientName)
      ? invoiceForm.clientName
      : defaultClient;

    const createInvoice = async (e: React.FormEvent) => {
      e.preventDefault();
      const id = makeSafeId('inv');
      const base = Number(invoiceForm.baseAmount) || 0;
      const gst = Math.round(base * 0.18);
      const matchedClient = data.clients.find((c) => c.name === selectedInvoiceClientName);
      try {
        await setDoc(doc(db, 'firms', firm.id, 'invoices', id), {
          id,
          firmId: firm.id,
          firmOwnerId: firm.ownerId,
          ...(matchedClient?.clientUid ? { clientUid: matchedClient.clientUid } : {}),
          invoiceNumber: `CA360/26-27/${Math.floor(1000 + Math.random() * 9000)}`,
          clientName: clampStr(selectedInvoiceClientName, 160),
          service: clampStr(invoiceForm.service, 160),
          baseAmount: base,
          gstAmount: gst,
          totalAmount: base + gst,
          dueDate: invoiceForm.dueDate,
          status: 'Sent',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        setShowAddInvoice(false);
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `firms/${firm.id}/invoices/${id}`);
      }
    };

    const markPaid = async (inv: Invoice) => {
      try {
        await updateDoc(doc(db, 'firms', firm.id, 'invoices', inv.id), {
          status: 'Paid',
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `firms/${firm.id}/invoices/${inv.id}`);
      }
    };

    const submitPlanRequest = async (e: React.FormEvent) => {
      e.preventDefault();
      if (!data.isFirmOwner && data.userRole !== 'super_admin') return;
      setUpgradeSubmitting(true);
      try {
        await updateDoc(doc(db, 'firms', firm.id), {
          requestedPlan: upgradePlan,
          updatedAt: serverTimestamp(),
        });
        const leadId = makeSafeId('planreq');
        await setDoc(doc(db, 'demoLeads', leadId), {
          id: leadId,
          name: data.userProfile?.displayName || firm.name,
          email: data.userProfile?.email || 'partner@ca360ai.in',
          firmName: firm.name,
          firmSize: `Plan Upgrade Request: ${upgradePlan.toUpperCase()}`,
          message: clampStr(
            upgradeNote || `Firm ${firm.name} (${firm.id}) requested activation of ${upgradePlan} plan.`,
            900
          ),
          createdAt: serverTimestamp(),
        });
        setUpgradeSent(true);
        setUpgradeNote('');
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `firms/${firm.id}`);
      } finally {
        setUpgradeSubmitting(false);
      }
    };

    return (
      <div className="space-y-6">
        <div className="bg-white border border-slate-200 rounded-xl p-5 flex items-center justify-between gap-4">
          <div>
            <p className="text-xs font-medium text-[#0D9488]">Module L · Firm Client Billing & Subscriptions</p>
            <h2 className="text-lg font-bold text-[#0B1F3A]">Fee Invoices (18% GST) & CA360 AI Subscription</h2>
            <p className="text-xs text-slate-500">
              Active SaaS Plan: <strong>{limits.label}</strong> ({firm.subscriptionStatus})
              {trialStatus.daysRemaining !== null && firm.plan === 'trial'
                ? ` · ${trialStatus.daysRemaining} day${trialStatus.daysRemaining === 1 ? '' : 's'} remaining`
                : ''}
            </p>
          </div>
          {!data.isClientUser && (
            <button
              type="button"
              onClick={() => setShowAddInvoice(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#0B1F3A] text-white text-xs font-medium rounded-lg whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span>Create Fee Invoice</span>
            </button>
          )}
        </div>

        {/* Subscription Usage & Plan Upgrade Request Card */}
        {(data.isFirmOwner || data.userRole === 'super_admin') && (
          <div className="bg-white border border-slate-200 rounded-xl p-5 grid lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-6 space-y-3">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#0B1F3A]">
                <CreditCard className="w-4 h-4 text-[#0D9488]" />
                <span>CA360 AI Workspace Quotas ({limits.label})</span>
              </div>
              <div className="grid grid-cols-3 gap-3 text-xs">
                <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                  <p className="text-slate-500">Clients</p>
                  <p className="font-mono font-bold text-[#0B1F3A] mt-0.5">
                    {data.clients.length} / {Number.isFinite(limits.maxClients) ? limits.maxClients : '∞'}
                  </p>
                </div>
                <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                  <p className="text-slate-500">Team Seats</p>
                  <p className="font-mono font-bold text-[#0B1F3A] mt-0.5">
                    {data.members.length} / {Number.isFinite(limits.maxMembers) ? limits.maxMembers : '∞'}
                  </p>
                </div>
                <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                  <p className="text-slate-500">AI & OCR Runs</p>
                  <p className="font-mono font-bold text-[#0B1F3A] mt-0.5">
                    {aiRunsCount} / {Number.isFinite(limits.maxAiRuns) ? limits.maxAiRuns : '∞'}
                  </p>
                </div>
              </div>
              {firm.requestedPlan && (
                <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                  Pending activation request logged for <strong>{firm.requestedPlan.toUpperCase()}</strong> plan.
                </p>
              )}
            </div>

            <form onSubmit={submitPlanRequest} className="lg:col-span-6 space-y-3 bg-slate-50 border border-slate-200 rounded-xl p-4">
              <p className="text-xs font-semibold text-[#0B1F3A]">Request Plan Upgrade / Commercial Activation</p>
              <div className="grid sm:grid-cols-2 gap-2.5">
                <select
                  value={upgradePlan}
                  onChange={(e) => setUpgradePlan(e.target.value as PlanId)}
                  className="px-3 py-2 border border-slate-300 rounded-lg text-xs bg-white"
                >
                  <option value="starter">
                    Starter — ₹{PLAN_CATALOG.starter.annualPriceInr.toLocaleString('en-IN')}/mo annual (₹{PLAN_CATALOG.starter.monthlyPriceInr.toLocaleString('en-IN')} mo)
                  </option>
                  <option value="professional">
                    Professional — ₹{PLAN_CATALOG.professional.annualPriceInr.toLocaleString('en-IN')}/mo annual (₹{PLAN_CATALOG.professional.monthlyPriceInr.toLocaleString('en-IN')} mo)
                  </option>
                  <option value="enterprise">
                    Enterprise — ₹{PLAN_CATALOG.enterprise.annualPriceInr.toLocaleString('en-IN')}/mo annual (₹{PLAN_CATALOG.enterprise.monthlyPriceInr.toLocaleString('en-IN')} mo)
                  </option>
                </select>
                <input
                  type="text"
                  value={upgradeNote}
                  onChange={(e) => setUpgradeNote(e.target.value)}
                  placeholder="Billing GSTIN / phone note (optional)"
                  className="px-3 py-2 border border-slate-300 rounded-lg text-xs bg-white"
                />
              </div>
              <div className="flex items-center justify-between gap-3">
                <span className="text-[11px] text-slate-500">
                  Super Admin verifies payment / invoice & activates immediately.
                </span>
                <button
                  type="submit"
                  disabled={upgradeSubmitting}
                  className="px-4 py-2 bg-[#0D9488] text-white text-xs font-medium rounded-lg hover:bg-[#0F766E] disabled:opacity-60 whitespace-nowrap"
                >
                  {upgradeSubmitting ? 'Sending...' : 'Request Upgrade'}
                </button>
              </div>
              {upgradeSent && (
                <p className="text-xs text-emerald-700 inline-flex items-center gap-1">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Upgrade request submitted to CA360 AI platform billing desk.</span>
                </p>
              )}
            </form>
          </div>
        )}

        <div className="bg-white border border-slate-200 rounded-xl p-5 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-xs text-slate-500">
                <th className="pb-2.5 font-medium">Invoice #</th>
                <th className="pb-2.5 font-medium">Client & Service</th>
                <th className="pb-2.5 font-medium text-right">Total (incl. GST)</th>
                <th className="pb-2.5 font-medium">Due Date</th>
                <th className="pb-2.5 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.invoices.map((inv) => (
                <tr key={inv.id} className="hover:bg-slate-50">
                  <td className="py-3 pr-4 font-mono text-xs text-[#0B1F3A]">{inv.invoiceNumber}</td>
                  <td className="py-3 pr-4">
                    <p className="font-medium text-slate-900">{inv.clientName}</p>
                    <p className="text-xs text-slate-500">{inv.service}</p>
                  </td>
                  <td className="py-3 pr-4 text-right font-mono tabular-nums font-medium">{formatInr(inv.totalAmount)}</td>
                  <td className="py-3 pr-4 text-xs font-mono text-slate-600">{inv.dueDate}</td>
                  <td className="py-3 text-right space-x-3 whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => downloadInvoicePdf(firm.name, inv)}
                      className="inline-flex items-center gap-1 text-xs font-medium text-[#0B1F3A] hover:underline"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>PDF</span>
                    </button>
                    {inv.status !== 'Paid' && !data.isClientUser ? (
                      <button
                        type="button"
                        onClick={() => markPaid(inv)}
                        className="text-xs font-medium text-[#0D9488] hover:underline"
                      >
                        Mark Paid
                      </button>
                    ) : (
                      <span className="text-xs font-medium text-emerald-700">{inv.status}</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {showAddInvoice && (
          <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
            <form onSubmit={createInvoice} className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6 space-y-3.5">
              <h3 className="text-lg font-bold text-[#0B1F3A]">Issue Client Fee Invoice</h3>
              <select
                value={selectedInvoiceClientName}
                onChange={(e) => setInvoiceForm({ ...invoiceForm, clientName: e.target.value })}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white"
              >
                {data.clients.map((c) => (
                  <option key={c.id} value={c.name}>{c.name}</option>
                ))}
              </select>
              <input
                type="text"
                required
                placeholder="Service Description"
                value={invoiceForm.service}
                onChange={(e) => setInvoiceForm({ ...invoiceForm, service: e.target.value })}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
              />
              <input
                type="number"
                required
                placeholder="Professional Fee (INR before 18% GST)"
                value={invoiceForm.baseAmount}
                onChange={(e) => setInvoiceForm({ ...invoiceForm, baseAmount: Number(e.target.value) })}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm font-mono"
              />
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setShowAddInvoice(false)} className="px-4 py-2 text-xs text-slate-600">Cancel</button>
                <button type="submit" className="px-4 py-2 bg-[#0B1F3A] text-white text-xs font-medium rounded-lg">Generate Invoice</button>
              </div>
            </form>
          </div>
        )}
      </div>
    );
  }

  if (mode === 'automation') {
    const toggleRule = async (id: string, current: boolean) => {
      try {
        await updateDoc(doc(db, 'firms', firm.id, 'automationRules', id), {
          enabled: !current,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `firms/${firm.id}/automationRules/${id}`);
      }
    };

    return (
      <div className="space-y-6">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-[#0D9488]">Automation Engine</p>
          <h2 className="text-lg font-bold text-[#0B1F3A]">Scheduled Deadlines, Escalations & Provider Rules</h2>
          <p className="text-xs text-slate-500 mt-1">
            Email and WhatsApp dispatches activate only when authorized provider API credentials are connected for your firm.
          </p>
        </div>

        <div className="space-y-3">
          {data.automationRules.map((rule) => (
            <div key={rule.id} className="bg-white border border-slate-200 rounded-xl p-5 flex items-center justify-between gap-4">
              <div>
                <h3 className="text-sm font-semibold text-[#0B1F3A]">{rule.name}</h3>
                <p className="text-xs text-slate-500 mt-1">
                  Trigger: {rule.trigger} · Channel: {rule.channel} · Cadence: {rule.cadence || 'Daily'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => toggleRule(rule.id, rule.enabled)}
                className={`px-4 py-1.5 text-xs font-medium rounded-lg transition-colors ${
                  rule.enabled ? 'bg-[#0D9488] text-white' : 'bg-slate-200 text-slate-700'
                }`}
              >
                {rule.enabled ? 'Enabled' : 'Paused'}
              </button>
            </div>
          ))}
        </div>
      </div>
    );
  }

  // Module K: Client Portal View (Scoped strictly to selected client or logged-in client)
  const scopedDocs = data.documents.filter((d) => data.isClientUser || d.clientName === effectivePortalClientName);
  const scopedTasks = data.tasks.filter((t) => data.isClientUser || t.clientName === effectivePortalClientName);
  const scopedInvoices = data.invoices.filter((i) => data.isClientUser || i.clientName === effectivePortalClientName);
  const selectedPortalClient = data.clients.find((c) => c.name === effectivePortalClientName);

  return (
    <div className="space-y-6">
      <div className="bg-[#0B1F3A] text-white rounded-xl p-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-xs text-teal-300 font-medium inline-flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4" />
            <span>Module K · Branded Client Portal ({firm.name})</span>
          </p>
          <h2 className="mt-1 text-xl font-bold">Client Compliance & Document Exchange</h2>
        </div>
        {data.clients.length > 0 && (
          <select
            value={effectivePortalClientName}
            onChange={(e) => setPortalClientName(e.target.value)}
            className="px-3 py-2 rounded-lg bg-[#132C4E] border border-slate-700 text-xs text-white"
          >
            {data.clients.map((c) => (
              <option key={c.id} value={c.name}>{c.name}</option>
            ))}
          </select>
        )}
      </div>

      <div className="grid lg:grid-cols-3 gap-6">
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
          <h3 className="text-sm font-bold text-[#0B1F3A]">Compliance Task Status ({scopedTasks.length})</h3>
          {scopedTasks.length === 0 ? (
            <p className="text-xs text-slate-500">No pending requirements for this client.</p>
          ) : (
            scopedTasks.map((t) => (
              <div key={t.id} className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-xs">
                <p className="font-medium text-slate-900">{t.title}</p>
                <p className="text-slate-500 mt-1">Due {t.dueDate} · Status: <strong>{t.status}</strong></p>
              </div>
            ))
          )}
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
          <h3 className="text-sm font-bold text-[#0B1F3A]">Shared Documents ({scopedDocs.length})</h3>
          {scopedDocs.length === 0 ? (
            <p className="text-xs text-slate-500">No documents shared yet.</p>
          ) : (
            scopedDocs.map((d) => (
              <div key={d.id} className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-xs">
                <p className="font-medium text-slate-900">{d.fileName}</p>
                <p className="text-slate-500 mt-1">{d.category} · {d.verificationStatus}</p>
              </div>
            ))
          )}
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <h3 className="text-sm font-bold text-[#0B1F3A]">Invoices & CA Staff Query</h3>
          {scopedInvoices.map((inv) => (
            <div key={inv.id} className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-xs flex justify-between items-center">
              <div>
                <p className="font-mono font-medium">{inv.invoiceNumber}</p>
                <p className="text-slate-500">{formatInr(inv.totalAmount)} · {inv.status}</p>
              </div>
              <button
                type="button"
                onClick={() => downloadInvoicePdf(firm.name, inv)}
                className="text-[#0D9488] font-medium hover:underline"
              >
                PDF
              </button>
            </div>
          ))}

          <div className="pt-2 border-t border-slate-200 space-y-2">
            <textarea
              rows={2}
              value={portalQuery}
              onChange={(e) => setPortalQuery(e.target.value)}
              placeholder="Submit query to your assigned CA team..."
              className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs"
            />
            {portalError && <p className="text-xs text-red-700">{portalError}</p>}
            <button
              type="button"
              onClick={async () => {
                if (!portalQuery.trim()) return;
                setPortalError(null);
                const id = makeSafeId('tsk');
                const resolvedClientUid = data.isClientUser
                  ? auth.currentUser?.uid
                  : selectedPortalClient?.clientUid;
                const resolvedClientId = selectedPortalClient?.id || data.userProfile?.clientId;
                try {
                  await setDoc(doc(db, 'firms', firm.id, 'tasks', id), {
                    id,
                    firmId: firm.id,
                    firmOwnerId: firm.ownerId,
                    assignedToUid: firm.ownerId,
                    ...(resolvedClientId ? { clientId: resolvedClientId } : {}),
                    ...(resolvedClientUid ? { clientUid: resolvedClientUid } : {}),
                    clientName: clampStr(effectivePortalClientName, 160),
                    title: clampStr(`Client Portal Query: ${portalQuery.trim()}`, 180),
                    module: 'General',
                    dueDate: '2026-12-15',
                    priority: 'Medium',
                    status: 'Pending',
                    assigneeName: data.members[0]?.name || 'Partner',
                    financialYear: 'FY 2026-27',
                    recurrence: 'None',
                    createdAt: serverTimestamp(),
                    updatedAt: serverTimestamp(),
                  });
                  setPortalQuery('');
                  setPortalSubmitted(true);
                } catch (err) {
                  setPortalError(err instanceof Error ? err.message : 'Could not send query.');
                }
              }}
              className="w-full py-2 bg-[#0B1F3A] text-white text-xs font-medium rounded-lg"
            >
              Send Query to CA Office
            </button>
            {portalSubmitted && (
              <p className="text-xs text-emerald-700 inline-flex items-center gap-1">
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>Query logged to CA office task queue.</span>
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};


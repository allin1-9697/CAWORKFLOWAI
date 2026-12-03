import { doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { CheckCircle2, Download, Plus, ShieldCheck } from 'lucide-react';
import React, { useState } from 'react';
import type { WorkspaceDataState } from '../../hooks/useFirmWorkspace';
import { downloadInvoicePdf, formatInr } from '../../lib/exports';
import { db, handleFirestoreError, OperationType } from '../../lib/firebase';
import { makeSafeId } from '../../lib/validators';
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

  const [portalClientName, setPortalClientName] = useState(defaultClient);
  const [portalQuery, setPortalQuery] = useState('');
  const [portalSubmitted, setPortalSubmitted] = useState(false);

  if (!firm) return null;

  if (mode === 'documents') {
    return <DocumentProcessingView data={data} />;
  }

  if (mode === 'tasks') {
    const createTask = async (e: React.FormEvent) => {
      e.preventDefault();
      const id = makeSafeId('tsk');
      try {
        await setDoc(doc(db, 'firms', firm.id, 'tasks', id), {
          id,
          firmId: firm.id,
          firmOwnerId: firm.ownerId,
          assignedToUid: firm.ownerId,
          ...taskForm,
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
          <button
            type="button"
            onClick={() => setShowAddTask(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#0B1F3A] text-white text-xs font-medium rounded-lg whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>Create Task</span>
          </button>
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
                      onClick={() => cycleTaskStatus(t)}
                      className="text-xs font-medium text-[#0D9488] hover:underline"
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
                  className="px-3 py-2 border border-slate-300 rounded-lg text-sm"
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
    const createInvoice = async (e: React.FormEvent) => {
      e.preventDefault();
      const id = makeSafeId('inv');
      const base = Number(invoiceForm.baseAmount) || 0;
      const gst = Math.round(base * 0.18);
      try {
        await setDoc(doc(db, 'firms', firm.id, 'invoices', id), {
          id,
          firmId: firm.id,
          firmOwnerId: firm.ownerId,
          invoiceNumber: `CA360/26-27/${Math.floor(1000 + Math.random() * 9000)}`,
          clientName: invoiceForm.clientName,
          service: invoiceForm.service,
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

    return (
      <div className="space-y-6">
        <div className="bg-white border border-slate-200 rounded-xl p-5 flex items-center justify-between gap-4">
          <div>
            <p className="text-xs font-medium text-[#0D9488]">Module L · Firm Client Billing & Subscriptions</p>
            <h2 className="text-lg font-bold text-[#0B1F3A]">Fee Invoices (18% GST) & Subscription Ledger</h2>
            <p className="text-xs text-slate-500">
              Active SaaS Plan: <strong>{firm.plan.toUpperCase()}</strong> ({firm.subscriptionStatus}) · Kept separate from client fee billing.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowAddInvoice(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#0B1F3A] text-white text-xs font-medium rounded-lg whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>Create Fee Invoice</span>
          </button>
        </div>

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
                    {inv.status !== 'Paid' ? (
                      <button
                        type="button"
                        onClick={() => markPaid(inv)}
                        className="text-xs font-medium text-[#0D9488] hover:underline"
                      >
                        Mark Paid
                      </button>
                    ) : (
                      <span className="text-xs font-medium text-emerald-700">Paid</span>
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
                value={invoiceForm.clientName}
                onChange={(e) => setInvoiceForm({ ...invoiceForm, clientName: e.target.value })}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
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

  // Module K: Client Portal View (Scoped strictly to selected client)
  const scopedDocs = data.documents.filter((d) => d.clientName === portalClientName);
  const scopedTasks = data.tasks.filter((t) => t.clientName === portalClientName);
  const scopedInvoices = data.invoices.filter((i) => i.clientName === portalClientName);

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
        <select
          value={portalClientName}
          onChange={(e) => setPortalClientName(e.target.value)}
          className="px-3 py-2 rounded-lg bg-[#132C4E] border border-slate-700 text-xs text-white"
        >
          {data.clients.map((c) => (
            <option key={c.id} value={c.name}>{c.name}</option>
          ))}
        </select>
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
          {scopedDocs.map((d) => (
            <div key={d.id} className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-xs">
              <p className="font-medium text-slate-900">{d.fileName}</p>
              <p className="text-slate-500 mt-1">{d.category} · {d.verificationStatus}</p>
            </div>
          ))}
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
            <button
              type="button"
              onClick={async () => {
                if (!portalQuery.trim()) return;
                const id = makeSafeId('tsk');
                await setDoc(doc(db, 'firms', firm.id, 'tasks', id), {
                  id,
                  firmId: firm.id,
                  firmOwnerId: firm.ownerId,
                  clientName: portalClientName,
                  title: `Client Portal Query: ${portalQuery.trim().slice(0, 140)}`,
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

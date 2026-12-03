import { doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { Download, FileSpreadsheet, Plus } from 'lucide-react';
import React, { useMemo, useState } from 'react';
import type { WorkspaceDataState } from '../../hooks/useFirmWorkspace';
import { downloadTrialBalancePdf, exportRowsToExcel, formatInr } from '../../lib/exports';
import { db, handleFirestoreError, OperationType } from '../../lib/firebase';
import { makeSafeId } from '../../lib/validators';
import type { AuditEngagement, LedgerVoucher, McaFiling, PayrollRun } from '../../types/ca360';

interface AuditMcaAccountingPayrollProps {
  mode: 'audit' | 'mca' | 'accounting' | 'payroll';
  data: WorkspaceDataState;
}

export const AuditMcaAccountingPayrollView: React.FC<AuditMcaAccountingPayrollProps> = ({ mode, data }) => {
  const firm = data.firm;

  const [showAddAudit, setShowAddAudit] = useState(false);
  const [auditForm, setAuditForm] = useState({
    clientName: data.clients[0]?.name || '',
    auditType: 'Statutory Audit' as AuditEngagement['auditType'],
    financialYear: 'FY 2025-26',
    leadPartner: data.members[0]?.name || 'Managing Partner',
    riskRating: 'Moderate' as NonNullable<AuditEngagement['riskRating']>,
    checklistTotal: 30,
  });

  const [showAddMca, setShowAddMca] = useState(false);
  const [mcaForm, setMcaForm] = useState({
    companyName: data.clients[0]?.name || '',
    cinOrLlpin: data.clients[0]?.cin || 'U29100MH2018PTC312490',
    formCode: 'AOC-4',
    directorName: 'Rajeshwar Kulkarni',
    din: '07812345',
    dscExpiry: '2027-06-30',
    dueDate: '2026-12-30',
  });

  const [showAddVoucher, setShowAddVoucher] = useState(false);
  const [voucherForm, setVoucherForm] = useState({
    clientName: data.clients[0]?.name || '',
    voucherType: 'Journal' as LedgerVoucher['voucherType'],
    date: '2026-12-02',
    debitLedger: 'Audit & Legal Fees',
    creditLedger: 'HDFC Current A/c',
    amount: 45000,
    narration: 'Professional retainer voucher',
  });

  const [showAddPayroll, setShowAddPayroll] = useState(false);
  const [payrollForm, setPayrollForm] = useState({
    clientName: data.clients[0]?.name || '',
    employeeName: '',
    month: 'Dec 2026',
    grossSalary: 85000,
    pfContribution: 1800,
    esiContribution: 0,
    tdsDeducted: 4200,
  });

  const accountingRollup = useMemo(() => {
    const sales = data.vouchers.filter((v) => v.voucherType === 'Sales').reduce((s, v) => s + v.amount, 0);
    const expenses = data.vouchers
      .filter((v) => v.voucherType === 'Purchase' || v.voucherType === 'Payment')
      .reduce((s, v) => s + v.amount, 0);
    const unreconciled = data.vouchers.filter((v) => !v.reconciled).length;
    return { sales, expenses, netSurplus: sales - expenses, unreconciled };
  }, [data.vouchers]);

  if (!firm) return null;

  if (mode === 'audit') {
    const createAudit = async (e: React.FormEvent) => {
      e.preventDefault();
      const id = makeSafeId('aud');
      try {
        await setDoc(doc(db, 'firms', firm.id, 'audits', id), {
          id,
          firmId: firm.id,
          firmOwnerId: firm.ownerId,
          ...auditForm,
          checklistDone: 0,
          observationsCount: 0,
          status: 'Planning',
          summary: 'Audit engagement initialized with ICAI SA working paper structure.',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        setShowAddAudit(false);
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `firms/${firm.id}/audits/${id}`);
      }
    };

    const advanceAudit = async (aud: AuditEngagement) => {
      const order: AuditEngagement['status'][] = ['Planning', 'Fieldwork', 'Evidence Review', 'Draft Report', 'Signed'];
      const idx = order.indexOf(aud.status);
      if (idx === -1 || idx === order.length - 1) return;
      try {
        await updateDoc(doc(db, 'firms', firm.id, 'audits', aud.id), {
          status: order[idx + 1],
          checklistDone: Math.min(aud.checklistTotal || 30, (aud.checklistDone || 0) + 8),
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `firms/${firm.id}/audits/${aud.id}`);
      }
    };

    return (
      <div className="space-y-6">
        <div className="bg-white border border-slate-200 rounded-xl p-5 flex items-center justify-between gap-4">
          <div>
            <p className="text-xs font-medium text-[#0D9488]">Module E · Audit & Assurance</p>
            <h2 className="text-lg font-bold text-[#0B1F3A]">Statutory, Internal, Tax & Bank Audit Engagements</h2>
          </div>
          <button
            type="button"
            onClick={() => setShowAddAudit(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#0B1F3A] text-white text-xs font-medium rounded-lg whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>New Audit Assignment</span>
          </button>
        </div>

        <div className="grid md:grid-cols-2 gap-5">
          {data.audits.map((aud) => (
            <div key={aud.id} className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-xs text-slate-500">{aud.auditType} · {aud.financialYear}</p>
                  <h3 className="text-base font-bold text-[#0B1F3A]">{aud.clientName}</h3>
                </div>
                <span className="text-xs font-medium text-[#0D9488]">{aud.status}</span>
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">{aud.summary}</p>
              <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-xs text-slate-600">
                <span className="font-mono tabular-nums">
                  Checklist: {aud.checklistDone || 0}/{aud.checklistTotal || 30} · Observations: {aud.observationsCount || 0}
                </span>
                <button
                  type="button"
                  onClick={() => advanceAudit(aud)}
                  disabled={aud.status === 'Signed'}
                  className="font-medium text-[#0B1F3A] hover:text-[#0D9488] disabled:opacity-40"
                >
                  {aud.status === 'Signed' ? 'Signed & Locked' : 'Advance Stage →'}
                </button>
              </div>
            </div>
          ))}
        </div>

        {showAddAudit && (
          <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
            <form onSubmit={createAudit} className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6 space-y-3.5">
              <h3 className="text-lg font-bold text-[#0B1F3A]">Initialize Audit Engagement</h3>
              <input
                type="text"
                required
                placeholder="Client Name"
                value={auditForm.clientName}
                onChange={(e) => setAuditForm({ ...auditForm, clientName: e.target.value })}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
              />
              <select
                value={auditForm.auditType}
                onChange={(e) => setAuditForm({ ...auditForm, auditType: e.target.value as AuditEngagement['auditType'] })}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
              >
                <option value="Statutory Audit">Statutory Audit</option>
                <option value="Internal Audit">Internal Audit</option>
                <option value="Tax Audit">Tax Audit (Sec 44AB)</option>
                <option value="Concurrent Audit">Concurrent Audit</option>
                <option value="Bank Audit">Bank Branch Audit</option>
                <option value="Inventory Audit">Inventory Audit</option>
              </select>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setShowAddAudit(false)} className="px-4 py-2 text-xs text-slate-600">Cancel</button>
                <button type="submit" className="px-4 py-2 bg-[#0B1F3A] text-white text-xs font-medium rounded-lg">Create Audit</button>
              </div>
            </form>
          </div>
        )}
      </div>
    );
  }

  if (mode === 'mca') {
    const createMca = async (e: React.FormEvent) => {
      e.preventDefault();
      const id = makeSafeId('mca');
      try {
        await setDoc(doc(db, 'firms', firm.id, 'mcaFilings', id), {
          id,
          firmId: firm.id,
          firmOwnerId: firm.ownerId,
          ...mcaForm,
          status: 'Pending',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        setShowAddMca(false);
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `firms/${firm.id}/mcaFilings/${id}`);
      }
    };

    const advanceMca = async (m: McaFiling) => {
      const order: McaFiling['status'][] = ['Pending', 'Board Approved', 'Prepared', 'Filed'];
      const idx = order.indexOf(m.status);
      if (idx === -1 || idx === order.length - 1) return;
      try {
        await updateDoc(doc(db, 'firms', firm.id, 'mcaFilings', m.id), {
          status: order[idx + 1],
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `firms/${firm.id}/mcaFilings/${m.id}`);
      }
    };

    return (
      <div className="space-y-6">
        <div className="bg-white border border-slate-200 rounded-xl p-5 flex items-center justify-between gap-4">
          <div>
            <p className="text-xs font-medium text-[#0D9488]">Module F · MCA & Corporate Secretarial</p>
            <h2 className="text-lg font-bold text-[#0B1F3A]">ROC Annual Filings, DIN & DSC Expiry Tracker</h2>
          </div>
          <button
            type="button"
            onClick={() => setShowAddMca(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#0B1F3A] text-white text-xs font-medium rounded-lg whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>Add ROC Form</span>
          </button>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-xs text-slate-500">
                <th className="pb-2.5 font-medium">Company / LLP & CIN</th>
                <th className="pb-2.5 font-medium">ROC Form</th>
                <th className="pb-2.5 font-medium">Director & DIN</th>
                <th className="pb-2.5 font-medium">DSC Expiry</th>
                <th className="pb-2.5 font-medium">Due Date</th>
                <th className="pb-2.5 font-medium text-right">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.mcaFilings.map((m) => (
                <tr key={m.id} className="hover:bg-slate-50">
                  <td className="py-3 pr-4">
                    <p className="font-medium text-slate-900">{m.companyName}</p>
                    <p className="text-xs font-mono text-slate-500">{m.cinOrLlpin}</p>
                  </td>
                  <td className="py-3 pr-4 text-xs font-medium text-[#0B1F3A]">{m.formCode}</td>
                  <td className="py-3 pr-4 text-xs text-slate-700">{m.directorName} · DIN {m.din}</td>
                  <td className="py-3 pr-4 text-xs font-mono text-slate-600">{m.dscExpiry}</td>
                  <td className="py-3 pr-4 text-xs font-mono text-slate-600">{m.dueDate}</td>
                  <td className="py-3 text-right">
                    <button
                      type="button"
                      onClick={() => advanceMca(m)}
                      disabled={m.status === 'Filed'}
                      className="text-xs font-medium text-[#0D9488] hover:underline disabled:text-emerald-700"
                    >
                      {m.status} {m.status !== 'Filed' ? '→' : ''}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {showAddMca && (
          <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
            <form onSubmit={createMca} className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6 space-y-3.5">
              <h3 className="text-lg font-bold text-[#0B1F3A]">Add MCA Compliance Record</h3>
              <input
                type="text"
                required
                placeholder="Company / LLP Name"
                value={mcaForm.companyName}
                onChange={(e) => setMcaForm({ ...mcaForm, companyName: e.target.value })}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
              />
              <div className="grid grid-cols-2 gap-3">
                <input
                  type="text"
                  required
                  placeholder="CIN / LLPIN"
                  value={mcaForm.cinOrLlpin}
                  onChange={(e) => setMcaForm({ ...mcaForm, cinOrLlpin: e.target.value.toUpperCase() })}
                  className="px-3 py-2 border border-slate-300 rounded-lg text-sm font-mono"
                />
                <input
                  type="text"
                  required
                  placeholder="Form Code (e.g. AOC-4)"
                  value={mcaForm.formCode}
                  onChange={(e) => setMcaForm({ ...mcaForm, formCode: e.target.value })}
                  className="px-3 py-2 border border-slate-300 rounded-lg text-sm"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setShowAddMca(false)} className="px-4 py-2 text-xs text-slate-600">Cancel</button>
                <button type="submit" className="px-4 py-2 bg-[#0B1F3A] text-white text-xs font-medium rounded-lg">Save MCA Form</button>
              </div>
            </form>
          </div>
        )}
      </div>
    );
  }

  if (mode === 'accounting') {
    const createVoucher = async (e: React.FormEvent) => {
      e.preventDefault();
      const id = makeSafeId('vch');
      try {
        await setDoc(doc(db, 'firms', firm.id, 'vouchers', id), {
          id,
          firmId: firm.id,
          firmOwnerId: firm.ownerId,
          ...voucherForm,
          amount: Number(voucherForm.amount) || 0,
          reconciled: false,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        setShowAddVoucher(false);
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `firms/${firm.id}/vouchers/${id}`);
      }
    };

    const toggleReconciled = async (v: LedgerVoucher) => {
      try {
        await updateDoc(doc(db, 'firms', firm.id, 'vouchers', v.id), {
          reconciled: !v.reconciled,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `firms/${firm.id}/vouchers/${v.id}`);
      }
    };

    return (
      <div className="space-y-6">
        <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-xs font-medium text-[#0D9488]">Module G · Accounting, Ledger & Statements</p>
            <h2 className="text-lg font-bold text-[#0B1F3A]">Vouchers, Bank Reconciliation & Financial Statements</h2>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => downloadTrialBalancePdf(firm.name, data.vouchers)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 border border-slate-300 text-slate-700 text-xs font-medium rounded-lg hover:bg-slate-50"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Trial Balance PDF</span>
            </button>
            <button
              type="button"
              onClick={() =>
                exportRowsToExcel(
                  data.vouchers.map((v) => ({
                    Date: v.date,
                    Client: v.clientName,
                    Type: v.voucherType,
                    DebitLedger: v.debitLedger,
                    CreditLedger: v.creditLedger,
                    AmountINR: v.amount,
                    BankReconciled: v.reconciled ? 'Yes' : 'No',
                  })),
                  'GeneralLedger',
                  'CA360_General_Ledger.xlsx'
                )
              }
              className="inline-flex items-center gap-1.5 px-3.5 py-2 border border-slate-300 text-slate-700 text-xs font-medium rounded-lg hover:bg-slate-50"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>Export Excel</span>
            </button>
            <button
              type="button"
              onClick={() => setShowAddVoucher(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#0B1F3A] text-white text-xs font-medium rounded-lg"
            >
              <Plus className="w-4 h-4" />
              <span>Post Voucher</span>
            </button>
          </div>
        </div>

        {/* Live P&L / Trial Balance Rollup */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <p className="text-xs text-slate-500">Booked Sales</p>
            <p className="mt-1 text-xl font-bold font-mono tabular-nums text-[#0B1F3A]">{formatInr(accountingRollup.sales)}</p>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <p className="text-xs text-slate-500">Purchases & Expenses</p>
            <p className="mt-1 text-xl font-bold font-mono tabular-nums text-[#0B1F3A]">{formatInr(accountingRollup.expenses)}</p>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <p className="text-xs text-slate-500">Net Operating Surplus</p>
            <p className="mt-1 text-xl font-bold font-mono tabular-nums text-[#0D9488]">{formatInr(accountingRollup.netSurplus)}</p>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <p className="text-xs text-slate-500">Unreconciled Bank Entries</p>
            <p className="mt-1 text-xl font-bold font-mono tabular-nums text-amber-700">{accountingRollup.unreconciled}</p>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-xs text-slate-500">
                <th className="pb-2.5 font-medium">Date & Type</th>
                <th className="pb-2.5 font-medium">Client Entity</th>
                <th className="pb-2.5 font-medium">Debit → Credit</th>
                <th className="pb-2.5 font-medium text-right">Amount</th>
                <th className="pb-2.5 font-medium text-right">Bank Recon</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.vouchers.map((v) => (
                <tr key={v.id} className="hover:bg-slate-50">
                  <td className="py-3 pr-4 text-xs">
                    <span className="font-mono text-slate-600">{v.date}</span>
                    <span className="text-slate-400"> · </span>
                    <span className="font-medium text-[#0B1F3A]">{v.voucherType}</span>
                  </td>
                  <td className="py-3 pr-4">
                    <p className="font-medium text-slate-900">{v.clientName}</p>
                    <p className="text-xs text-slate-500">{v.narration}</p>
                  </td>
                  <td className="py-3 pr-4 text-xs text-slate-700">
                    {v.debitLedger} → {v.creditLedger}
                  </td>
                  <td className="py-3 pr-4 text-right font-mono tabular-nums font-medium">{formatInr(v.amount)}</td>
                  <td className="py-3 text-right">
                    <button
                      type="button"
                      onClick={() => toggleReconciled(v)}
                      className={`text-xs font-medium hover:underline ${v.reconciled ? 'text-emerald-700' : 'text-amber-700'}`}
                    >
                      {v.reconciled ? 'Reconciled' : 'Pending Recon'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {showAddVoucher && (
          <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
            <form onSubmit={createVoucher} className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6 space-y-3.5">
              <h3 className="text-lg font-bold text-[#0B1F3A]">Post Accounting Voucher</h3>
              <input
                type="text"
                required
                placeholder="Client Name"
                value={voucherForm.clientName}
                onChange={(e) => setVoucherForm({ ...voucherForm, clientName: e.target.value })}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
              />
              <div className="grid grid-cols-2 gap-3">
                <select
                  value={voucherForm.voucherType}
                  onChange={(e) => setVoucherForm({ ...voucherForm, voucherType: e.target.value as LedgerVoucher['voucherType'] })}
                  className="px-3 py-2 border border-slate-300 rounded-lg text-sm"
                >
                  <option value="Sales">Sales</option>
                  <option value="Purchase">Purchase</option>
                  <option value="Journal">Journal</option>
                  <option value="Payment">Payment</option>
                  <option value="Receipt">Receipt</option>
                  <option value="Contra">Contra</option>
                </select>
                <input
                  type="number"
                  required
                  placeholder="Amount INR"
                  value={voucherForm.amount}
                  onChange={(e) => setVoucherForm({ ...voucherForm, amount: Number(e.target.value) })}
                  className="px-3 py-2 border border-slate-300 rounded-lg text-sm font-mono"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <input
                  type="text"
                  required
                  placeholder="Debit Ledger"
                  value={voucherForm.debitLedger}
                  onChange={(e) => setVoucherForm({ ...voucherForm, debitLedger: e.target.value })}
                  className="px-3 py-2 border border-slate-300 rounded-lg text-sm"
                />
                <input
                  type="text"
                  required
                  placeholder="Credit Ledger"
                  value={voucherForm.creditLedger}
                  onChange={(e) => setVoucherForm({ ...voucherForm, creditLedger: e.target.value })}
                  className="px-3 py-2 border border-slate-300 rounded-lg text-sm"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setShowAddVoucher(false)} className="px-4 py-2 text-xs text-slate-600">Cancel</button>
                <button type="submit" className="px-4 py-2 bg-[#0B1F3A] text-white text-xs font-medium rounded-lg">Save Voucher</button>
              </div>
            </form>
          </div>
        )}
      </div>
    );
  }

  // Module H: Payroll & TDS
  const createPayroll = async (e: React.FormEvent) => {
    e.preventDefault();
    const id = makeSafeId('pay');
    const netPay = Math.max(
      0,
      Number(payrollForm.grossSalary) -
        Number(payrollForm.pfContribution) -
        Number(payrollForm.esiContribution) -
        Number(payrollForm.tdsDeducted)
    );
    try {
      await setDoc(doc(db, 'firms', firm.id, 'payroll', id), {
        id,
        firmId: firm.id,
        firmOwnerId: firm.ownerId,
        ...payrollForm,
        grossSalary: Number(payrollForm.grossSalary),
        pfContribution: Number(payrollForm.pfContribution),
        esiContribution: Number(payrollForm.esiContribution),
        tdsDeducted: Number(payrollForm.tdsDeducted),
        netPay,
        status: 'Processed',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setShowAddPayroll(false);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `firms/${firm.id}/payroll/${id}`);
    }
  };

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex items-center justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-[#0D9488]">Module H · Payroll, PF/ESI & Sec 192 TDS</p>
          <h2 className="text-lg font-bold text-[#0B1F3A]">Salary Runs, Statutory Deductions & Form 16 Tracker</h2>
        </div>
        <button
          type="button"
          onClick={() => setShowAddPayroll(true)}
          className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#0B1F3A] text-white text-xs font-medium rounded-lg whitespace-nowrap"
        >
          <Plus className="w-4 h-4" />
          <span>Process Salary Run</span>
        </button>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl p-5 overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="border-b border-slate-200 text-xs text-slate-500">
              <th className="pb-2.5 font-medium">Employee & Client</th>
              <th className="pb-2.5 font-medium">Month</th>
              <th className="pb-2.5 font-medium text-right">Gross Salary</th>
              <th className="pb-2.5 font-medium text-right">PF / ESI</th>
              <th className="pb-2.5 font-medium text-right">TDS 192</th>
              <th className="pb-2.5 font-medium text-right">Net Pay</th>
              <th className="pb-2.5 font-medium text-right">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {data.payroll.map((p) => (
              <tr key={p.id} className="hover:bg-slate-50">
                <td className="py-3 pr-4">
                  <p className="font-medium text-slate-900">{p.employeeName}</p>
                  <p className="text-xs text-slate-500">{p.clientName || 'Firm Payroll'}</p>
                </td>
                <td className="py-3 pr-4 text-xs text-slate-600">{p.month}</td>
                <td className="py-3 pr-4 text-right font-mono tabular-nums text-xs">{formatInr(p.grossSalary)}</td>
                <td className="py-3 pr-4 text-right font-mono tabular-nums text-xs">
                  {formatInr((p.pfContribution || 0) + (p.esiContribution || 0))}
                </td>
                <td className="py-3 pr-4 text-right font-mono tabular-nums text-xs">{formatInr(p.tdsDeducted || 0)}</td>
                <td className="py-3 pr-4 text-right font-mono tabular-nums text-xs font-semibold text-[#0B1F3A]">
                  {formatInr(p.netPay)}
                </td>
                <td className="py-3 text-right text-xs font-medium text-[#0D9488]">{p.status}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {showAddPayroll && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <form onSubmit={createPayroll} className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6 space-y-3.5">
            <h3 className="text-lg font-bold text-[#0B1F3A]">Add Payroll Entry</h3>
            <input
              type="text"
              required
              placeholder="Employee Name"
              value={payrollForm.employeeName}
              onChange={(e) => setPayrollForm({ ...payrollForm, employeeName: e.target.value })}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
            />
            <div className="grid grid-cols-2 gap-3">
              <input
                type="number"
                required
                placeholder="Gross Salary"
                value={payrollForm.grossSalary}
                onChange={(e) => setPayrollForm({ ...payrollForm, grossSalary: Number(e.target.value) })}
                className="px-3 py-2 border border-slate-300 rounded-lg text-sm font-mono"
              />
              <input
                type="number"
                placeholder="TDS Deducted"
                value={payrollForm.tdsDeducted}
                onChange={(e) => setPayrollForm({ ...payrollForm, tdsDeducted: Number(e.target.value) })}
                className="px-3 py-2 border border-slate-300 rounded-lg text-sm font-mono"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowAddPayroll(false)} className="px-4 py-2 text-xs text-slate-600">Cancel</button>
              <button type="submit" className="px-4 py-2 bg-[#0B1F3A] text-white text-xs font-medium rounded-lg">Process Run</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

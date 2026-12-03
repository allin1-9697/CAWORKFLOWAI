import { doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { Calculator, FileCheck, FileSpreadsheet, Plus, RefreshCw, Save, Upload } from 'lucide-react';
import React, { useState } from 'react';
import type { WorkspaceDataState } from '../../hooks/useFirmWorkspace';
import { exportRowsToExcel, formatInr, parseGstInvoicesFile, type GstInvoiceRow } from '../../lib/exports';
import { db, getAuthHeaders, handleFirestoreError, OperationType } from '../../lib/firebase';
import { makeSafeId } from '../../lib/validators';
import type { GstRecord, TaxReturn } from '../../types/ca360';

interface GstAndTaxViewProps {
  mode: 'gst' | 'income-tax';
  data: WorkspaceDataState;
}

interface ReconResult {
  summary: {
    totalItcBooks: number;
    totalItc2B: number;
    itcAtRisk: number;
    matchedCount: number;
    missingIn2BCount: number;
    mismatchedCount: number;
    missingInBooksCount: number;
  };
  missingIn2B: Array<{ invoiceNo: string; gstin: string; supplier: string; taxAmount: number }>;
  mismatched: Array<{ invoiceNo: string; gstin?: string; supplier: string; booksTax: number; portalTax: number; difference: number }>;
  missingInBooks?: Array<{ invoiceNo: string; gstin: string; supplier: string; taxAmount: number }>;
  aiAdvice: string;
}

interface TaxComparisonApiResponse {
  comparison: {
    newRegime: {
      taxableIncome: number;
      baseTax: number;
      rebate87A: number;
      healthEducationCess: number;
      totalTaxLiability: number;
    };
    oldRegime: {
      taxableIncome: number;
      chapterViaDeductions: number;
      baseTax: number;
      rebate87A: number;
      healthEducationCess: number;
      totalTaxLiability: number;
    };
    recommendedRegime: string;
    estimatedSavings: number;
  };
  aiWorkingNote: string;
}

const SAMPLE_PURCHASE_REGISTER: GstInvoiceRow[] = [
  { invoiceNo: 'INV-2041', gstin: '27AAACA8910L1Z1', supplier: 'Apex Alloys Pvt Ltd', taxableValue: 240000, taxAmount: 43200 },
  { invoiceNo: 'INV-8812', gstin: '27AAACB4412M1Z9', supplier: 'Metro Tooling Co', taxableValue: 95000, taxAmount: 17100 },
  { invoiceNo: 'INV-1099', gstin: '29AAACC1122K1Z3', supplier: 'Southern Bearings LLP', taxableValue: 62000, taxAmount: 11160 },
];

const SAMPLE_GSTR2B: GstInvoiceRow[] = [
  { invoiceNo: 'INV-2041', gstin: '27AAACA8910L1Z1', supplier: 'Apex Alloys Pvt Ltd', taxableValue: 240000, taxAmount: 43200 },
  { invoiceNo: 'INV-8812', gstin: '27AAACB4412M1Z9', supplier: 'Metro Tooling Co', taxableValue: 85000, taxAmount: 15300 },
  { invoiceNo: 'INV-3390', gstin: '27AAACD9988P1Z2', supplier: 'Western Logistics India', taxableValue: 40000, taxAmount: 7200 },
];

export const GstAndTaxView: React.FC<GstAndTaxViewProps> = ({ mode, data }) => {
  const firm = data.firm;

  // GST State
  const [showAddGst, setShowAddGst] = useState(false);
  const [gstForm, setGstForm] = useState({
    clientName: data.clients[0]?.name || '',
    gstin: data.clients[0]?.gstin || '27AABCS1429B1Z5',
    returnType: 'GSTR-3B' as GstRecord['returnType'],
    period: 'Dec 2026',
    outputTax: 180000,
    itcClaimed: 125000,
    itcMismatch: 0,
    notes: '',
  });
  const [reconClientName, setReconClientName] = useState(data.clients[0]?.name || 'Sahyadri Precision Components Pvt Ltd');
  const [reconPeriod, setReconPeriod] = useState('Dec 2026');
  const [purchaseRows, setPurchaseRows] = useState<GstInvoiceRow[]>([]);
  const [gstr2bRows, setGstr2bRows] = useState<GstInvoiceRow[]>([]);
  const [purchaseFileName, setPurchaseFileName] = useState<string>('');
  const [portalFileName, setPortalFileName] = useState<string>('');
  const [reconLoading, setReconLoading] = useState(false);
  const [reconResult, setReconResult] = useState<ReconResult | null>(null);
  const [reconError, setReconError] = useState<string | null>(null);
  const [reconSavedMsg, setReconSavedMsg] = useState<string | null>(null);

  // Income Tax State
  const [showAddItr, setShowAddItr] = useState(false);
  const [itrForm, setItrForm] = useState({
    clientName: data.clients[0]?.name || '',
    pan: data.clients[0]?.pan || 'AABCS1429B',
    assessmentYear: 'AY 2026-27',
    itrForm: 'ITR-3' as TaxReturn['itrForm'],
    regime: 'New Regime (115BAC)' as TaxReturn['regime'],
    grossIncome: 2400000,
    deductions: 75000,
    taxPayable: 312000,
    tdsCredit: 180000,
  });

  const [taxCalcInput, setTaxCalcInput] = useState({
    clientName: data.clients[0]?.name || 'Dr. Vikramaditya Joshi',
    grossIncome: 1850000,
    salaried: true,
    deduction80C: 150000,
    deduction80D: 50000,
    homeLoanInterest: 200000,
    otherDeductions: 50000,
    ageBracket: 'below_60' as 'below_60' | 'senior_60_80' | 'super_senior_80_plus',
  });
  const [taxCalcLoading, setTaxCalcLoading] = useState(false);
  const [taxCalcResult, setTaxCalcResult] = useState<TaxComparisonApiResponse | null>(null);
  const [taxCalcError, setTaxCalcError] = useState<string | null>(null);

  if (!firm) return null;

  const handleCreateGst = async (e: React.FormEvent) => {
    e.preventDefault();
    const recordId = makeSafeId('gst');
    try {
      await setDoc(doc(db, 'firms', firm.id, 'gstRecords', recordId), {
        id: recordId,
        firmId: firm.id,
        firmOwnerId: firm.ownerId,
        clientName: gstForm.clientName.trim() || 'Client Entity',
        gstin: gstForm.gstin.trim().toUpperCase(),
        returnType: gstForm.returnType,
        period: gstForm.period.trim(),
        status: 'Data Pending',
        outputTax: Number(gstForm.outputTax) || 0,
        itcClaimed: Number(gstForm.itcClaimed) || 0,
        itcMismatch: Number(gstForm.itcMismatch) || 0,
        notes: gstForm.notes.trim(),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setShowAddGst(false);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `firms/${firm.id}/gstRecords/${recordId}`);
    }
  };

  const advanceGstStatus = async (rec: GstRecord) => {
    const order: GstRecord['status'][] = ['Data Pending', 'Reconciled', 'Prepared', 'Approved', 'Filed'];
    const idx = order.indexOf(rec.status);
    if (idx === -1 || idx === order.length - 1) return;
    try {
      await updateDoc(doc(db, 'firms', firm.id, 'gstRecords', rec.id), {
        status: order[idx + 1],
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `firms/${firm.id}/gstRecords/${rec.id}`);
    }
  };

  const handleUploadPurchaseFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setReconError(null);
    try {
      const parsed = await parseGstInvoicesFile(file);
      if (parsed.length === 0) {
        setReconError(`No valid invoices found in "${file.name}". Ensure columns include InvoiceNo, GSTIN, and TaxAmount (or IGST/CGST/SGST).`);
        return;
      }
      setPurchaseRows(parsed);
      setPurchaseFileName(`${file.name} (${parsed.length} rows)`);
    } catch (err) {
      setReconError(err instanceof Error ? err.message : 'Unable to parse Purchase Register file.');
    }
  };

  const handleUpload2BFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setReconError(null);
    try {
      const parsed = await parseGstInvoicesFile(file);
      if (parsed.length === 0) {
        setReconError(`No valid B2B invoices found in "${file.name}". Supports GSTN GSTR-2B JSON or Excel/CSV.`);
        return;
      }
      setGstr2bRows(parsed);
      setPortalFileName(`${file.name} (${parsed.length} rows)`);
    } catch (err) {
      setReconError(err instanceof Error ? err.message : 'Unable to parse GSTR-2B file.');
    }
  };

  const run2bReconciliation = async (useSample = false) => {
    setReconError(null);
    setReconSavedMsg(null);
    const books = useSample || purchaseRows.length === 0 ? SAMPLE_PURCHASE_REGISTER : purchaseRows;
    const portal = useSample || gstr2bRows.length === 0 ? SAMPLE_GSTR2B : gstr2bRows;
    if (useSample) {
      setPurchaseRows(SAMPLE_PURCHASE_REGISTER);
      setGstr2bRows(SAMPLE_GSTR2B);
      setPurchaseFileName('Sample Purchase Register (3 rows)');
      setPortalFileName('Sample GSTR-2B (3 rows)');
    }

    setReconLoading(true);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/ai/reconcile-gst', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          clientName: reconClientName || data.clients[0]?.name || 'Client Entity',
          period: reconPeriod || 'Dec 2026',
          purchaseRegister: books,
          gstr2bData: portal,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Reconciliation failed');
      setReconResult(json as ReconResult);
    } catch (err) {
      setReconError(err instanceof Error ? err.message : 'Unable to run GST reconciliation.');
    } finally {
      setReconLoading(false);
    }
  };

  const saveReconToGstRegister = async () => {
    if (!reconResult) return;
    const matchedClient = data.clients.find((c) => c.name === reconClientName);
    const recordId = makeSafeId('gst');
    try {
      await setDoc(doc(db, 'firms', firm.id, 'gstRecords', recordId), {
        id: recordId,
        firmId: firm.id,
        firmOwnerId: firm.ownerId,
        ...(matchedClient ? { clientId: matchedClient.id } : {}),
        clientName: reconClientName,
        gstin: matchedClient?.gstin || '27AABCS1429B1Z5',
        returnType: 'ITC-Recon',
        period: reconPeriod,
        status: reconResult.summary.itcAtRisk > 0 ? 'Data Pending' : 'Reconciled',
        outputTax: 0,
        itcClaimed: reconResult.summary.totalItcBooks,
        itcMismatch: reconResult.summary.itcAtRisk,
        notes: `Matched: ${reconResult.summary.matchedCount} | Missing 2B: ${reconResult.summary.missingIn2BCount} | Variance: ${reconResult.summary.mismatchedCount}`.slice(0, 1900),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setReconSavedMsg('ITC reconciliation summary saved to GST Workflow Register below.');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `firms/${firm.id}/gstRecords/${recordId}`);
    }
  };

  const exportReconExcel = () => {
    if (!reconResult) return;
    const rows: Record<string, unknown>[] = [
      ...reconResult.missingIn2B.map((m) => ({
        Category: 'Missing in GSTR-2B',
        InvoiceNo: m.invoiceNo,
        GSTIN: m.gstin,
        Supplier: m.supplier,
        BooksTax: m.taxAmount,
        PortalTax: 0,
        Variance: m.taxAmount,
      })),
      ...reconResult.mismatched.map((m) => ({
        Category: 'Tax Variance',
        InvoiceNo: m.invoiceNo,
        GSTIN: m.gstin || '',
        Supplier: m.supplier,
        BooksTax: m.booksTax,
        PortalTax: m.portalTax,
        Variance: m.difference,
      })),
      ...(reconResult.missingInBooks || []).map((m) => ({
        Category: 'Unrecorded in Books (In 2B)',
        InvoiceNo: m.invoiceNo,
        GSTIN: m.gstin,
        Supplier: m.supplier,
        BooksTax: 0,
        PortalTax: m.taxAmount,
        Variance: -m.taxAmount,
      })),
    ];
    exportRowsToExcel(
      rows.length > 0 ? rows : [{ Category: 'All Matched', BooksITC: reconResult.summary.totalItcBooks, PortalITC: reconResult.summary.totalItc2B }],
      'GSTR2B_Recon',
      `CA360_GSTR2B_Recon_${reconPeriod.replace(/\s+/g, '_')}.xlsx`
    );
  };

  const handleCreateItr = async (e: React.FormEvent) => {
    e.preventDefault();
    const returnId = makeSafeId('itr');
    try {
      await setDoc(doc(db, 'firms', firm.id, 'taxReturns', returnId), {
        id: returnId,
        firmId: firm.id,
        firmOwnerId: firm.ownerId,
        clientName: itrForm.clientName.trim() || 'Taxpayer',
        pan: itrForm.pan.trim().toUpperCase(),
        assessmentYear: itrForm.assessmentYear,
        itrForm: itrForm.itrForm,
        regime: itrForm.regime,
        grossIncome: Number(itrForm.grossIncome) || 0,
        deductions: Number(itrForm.deductions) || 0,
        taxPayable: Number(itrForm.taxPayable) || 0,
        tdsCredit: Number(itrForm.tdsCredit) || 0,
        status: 'Computation Draft',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setShowAddItr(false);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `firms/${firm.id}/taxReturns/${returnId}`);
    }
  };

  const advanceItrStatus = async (ret: TaxReturn) => {
    const order: TaxReturn['status'][] = ['AIS Pending', 'Computation Draft', 'Partner Review', 'Approved', 'Filed'];
    const idx = order.indexOf(ret.status);
    if (idx === -1 || idx === order.length - 1) return;
    try {
      await updateDoc(doc(db, 'firms', firm.id, 'taxReturns', ret.id), {
        status: order[idx + 1],
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `firms/${firm.id}/taxReturns/${ret.id}`);
    }
  };

  const runRegimeComparison = async (e: React.FormEvent) => {
    e.preventDefault();
    setTaxCalcError(null);
    setTaxCalcLoading(true);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/ai/compute-tax', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          ...taxCalcInput,
          grossIncome: Number(taxCalcInput.grossIncome),
          deduction80C: Number(taxCalcInput.deduction80C),
          deduction80D: Number(taxCalcInput.deduction80D),
          homeLoanInterest: Number(taxCalcInput.homeLoanInterest),
          otherDeductions: Number(taxCalcInput.otherDeductions),
          includeAiNote: true,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Tax comparison failed');
      setTaxCalcResult(json as TaxComparisonApiResponse);
    } catch (err) {
      setTaxCalcError(err instanceof Error ? err.message : 'Unable to compute regime comparison.');
    } finally {
      setTaxCalcLoading(false);
    }
  };

  if (mode === 'gst') {
    return (
      <div className="space-y-6">
        <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-xs font-medium text-[#0D9488]">Module C · GST Compliance & ITC Control</p>
            <h2 className="text-lg font-bold text-[#0B1F3A]">GSTR-1, GSTR-3B, 2B Reconciliation & Notices</h2>
            <p className="text-xs text-slate-500">
              Upload client Purchase Register & GSTR-2B (Excel/CSV/JSON) or run a sample match below.
            </p>
          </div>
          <div className="flex flex-wrap gap-2.5">
            <button
              type="button"
              onClick={() => setShowAddGst(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#0B1F3A] text-white text-xs font-medium rounded-lg hover:bg-[#132C4E] whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span>Add GST Workflow</span>
            </button>
          </div>
        </div>

        {/* File-Driven GSTR-2B vs Purchase Register Workbench */}
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-[#0B1F3A]">GSTR-2B vs Purchase Register ITC Matcher</h3>
              <p className="text-xs text-slate-500">
                Supports Tally/Zoho/Busy Excel & CSV exports as well as official GSTN GSTR-2B JSON files.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={reconClientName}
                onChange={(e) => setReconClientName(e.target.value)}
                className="px-3 py-1.5 border border-slate-300 rounded-lg text-xs bg-white"
              >
                {data.clients.length === 0 ? (
                  <option value={reconClientName}>{reconClientName}</option>
                ) : (
                  data.clients.map((c) => (
                    <option key={c.id} value={c.name}>{c.name}</option>
                  ))
                )}
              </select>
              <input
                type="text"
                value={reconPeriod}
                onChange={(e) => setReconPeriod(e.target.value)}
                placeholder="Period (e.g. Dec 2026)"
                className="w-28 px-3 py-1.5 border border-slate-300 rounded-lg text-xs"
              />
            </div>
          </div>

          <div className="grid md:grid-cols-2 gap-4">
            <label className="p-4 border border-dashed border-slate-300 rounded-xl flex items-center justify-between gap-3 cursor-pointer hover:border-[#0D9488] bg-slate-50/70">
              <div className="min-w-0">
                <p className="text-xs font-semibold text-[#0B1F3A]">1. Upload Purchase Register</p>
                <p className="text-xs text-slate-500 truncate mt-0.5">
                  {purchaseFileName || 'Excel / CSV / JSON (InvoiceNo, GSTIN, TaxAmount)'}
                </p>
              </div>
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white border border-slate-300 rounded-lg text-xs font-medium text-slate-700 shrink-0">
                <Upload className="w-3.5 h-3.5" />
                <span>Choose File</span>
              </span>
              <input type="file" accept=".xlsx,.xls,.csv,.json" onChange={handleUploadPurchaseFile} className="hidden" />
            </label>

            <label className="p-4 border border-dashed border-slate-300 rounded-xl flex items-center justify-between gap-3 cursor-pointer hover:border-[#0D9488] bg-slate-50/70">
              <div className="min-w-0">
                <p className="text-xs font-semibold text-[#0B1F3A]">2. Upload GSTR-2B Portal Data</p>
                <p className="text-xs text-slate-500 truncate mt-0.5">
                  {portalFileName || 'GSTN GSTR-2B JSON or Excel / CSV export'}
                </p>
              </div>
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white border border-slate-300 rounded-lg text-xs font-medium text-slate-700 shrink-0">
                <Upload className="w-3.5 h-3.5" />
                <span>Choose File</span>
              </span>
              <input type="file" accept=".xlsx,.xls,.csv,.json" onChange={handleUpload2BFile} className="hidden" />
            </label>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              disabled={reconLoading}
              onClick={() => run2bReconciliation(false)}
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#0D9488] text-white text-xs font-medium rounded-lg hover:bg-[#0F766E] disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${reconLoading ? 'animate-spin' : ''}`} />
              <span>
                {reconLoading
                  ? 'Reconciling Books vs 2B...'
                  : purchaseRows.length > 0 && gstr2bRows.length > 0
                  ? 'Run Reconciliation on Uploaded Files'
                  : 'Run Sample GSTR-2B Match'}
              </span>
            </button>
            <button
              type="button"
              disabled={reconLoading}
              onClick={() => run2bReconciliation(true)}
              className="px-3.5 py-2 border border-slate-300 text-slate-700 text-xs font-medium rounded-lg hover:bg-slate-50"
            >
              Load Sample Dataset
            </button>
          </div>
        </div>

        {reconError && (
          <div className="p-3 bg-red-50 border border-red-200 rounded-xl text-xs text-red-800">{reconError}</div>
        )}
        {reconSavedMsg && (
          <div className="p-3 bg-teal-50 border border-teal-200 rounded-xl text-xs text-teal-900">{reconSavedMsg}</div>
        )}

        {reconResult && (
          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4">
              <div>
                <h3 className="text-sm font-bold text-[#0B1F3A]">GSTR-2B vs Purchase Register Reconciliation Output</h3>
                <p className="text-xs text-slate-500">
                  Matched: {reconResult.summary.matchedCount} · Missing 2B: {reconResult.summary.missingIn2BCount} · Variance: {reconResult.summary.mismatchedCount} · Unrecorded in Books: {reconResult.summary.missingInBooksCount}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-4 text-xs font-mono tabular-nums">
                <div>Books ITC: <strong>{formatInr(reconResult.summary.totalItcBooks)}</strong></div>
                <div>2B ITC: <strong>{formatInr(reconResult.summary.totalItc2B)}</strong></div>
                <div className="text-red-700">ITC at Risk: <strong>{formatInr(reconResult.summary.itcAtRisk)}</strong></div>
                <button
                  type="button"
                  onClick={exportReconExcel}
                  className="font-sans inline-flex items-center gap-1 px-3 py-1.5 border border-slate-300 rounded-lg text-slate-700 hover:bg-slate-50"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                  <span>Export Excel</span>
                </button>
                <button
                  type="button"
                  onClick={saveReconToGstRegister}
                  className="font-sans inline-flex items-center gap-1 px-3 py-1.5 bg-[#0B1F3A] text-white rounded-lg hover:bg-[#132C4E]"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>Save to Register</span>
                </button>
              </div>
            </div>
            <div className="grid md:grid-cols-2 gap-4 text-xs">
              <div className="p-4 bg-slate-50 rounded-lg border border-slate-200 space-y-1.5">
                <p className="font-semibold text-[#0B1F3A] mb-2">
                  Exceptions ({reconResult.missingIn2B.length + reconResult.mismatched.length + (reconResult.missingInBooks?.length || 0)})
                </p>
                {reconResult.missingIn2B.map((m) => (
                  <p key={`m2b_${m.gstin}_${m.invoiceNo}`} className="text-red-700">
                    {m.invoiceNo} · {m.supplier} · Missing in 2B ({formatInr(m.taxAmount)})
                  </p>
                ))}
                {reconResult.mismatched.map((m) => (
                  <p key={`var_${m.invoiceNo}`} className="text-amber-800">
                    {m.invoiceNo} · {m.supplier} · Tax variance {formatInr(m.difference)}
                  </p>
                ))}
                {(reconResult.missingInBooks || []).map((m) => (
                  <p key={`mib_${m.gstin}_${m.invoiceNo}`} className="text-sky-800">
                    {m.invoiceNo} · {m.supplier} · Present in 2B, unrecorded in Books ({formatInr(m.taxAmount)})
                  </p>
                ))}
                {reconResult.missingIn2B.length === 0 &&
                  reconResult.mismatched.length === 0 &&
                  (reconResult.missingInBooks || []).length === 0 && (
                    <p className="text-emerald-700">100% matched across Purchase Register and GSTR-2B.</p>
                  )}
              </div>
              <div className="p-4 bg-slate-50 rounded-lg border border-slate-200">
                <p className="font-semibold text-[#0B1F3A] mb-2">AI GST Review Summary</p>
                <p className="text-slate-700 whitespace-pre-wrap leading-relaxed">{reconResult.aiAdvice}</p>
              </div>
            </div>
          </div>
        )}

        <div className="bg-white border border-slate-200 rounded-xl p-5 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-xs text-slate-500">
                <th className="pb-2.5 font-medium">Client & GSTIN</th>
                <th className="pb-2.5 font-medium">Return / Type</th>
                <th className="pb-2.5 font-medium">Period</th>
                <th className="pb-2.5 font-medium text-right">Output Tax</th>
                <th className="pb-2.5 font-medium text-right">ITC Claimed</th>
                <th className="pb-2.5 font-medium text-right">Mismatch</th>
                <th className="pb-2.5 font-medium text-right">Workflow Stage</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.gstRecords.map((g) => (
                <tr key={g.id} className="hover:bg-slate-50">
                  <td className="py-3 pr-4">
                    <p className="font-medium text-slate-900">{g.clientName}</p>
                    <p className="text-xs font-mono text-slate-500">{g.gstin}</p>
                  </td>
                  <td className="py-3 pr-4 text-xs font-medium text-[#0B1F3A]">{g.returnType}</td>
                  <td className="py-3 pr-4 text-xs text-slate-600">{g.period}</td>
                  <td className="py-3 pr-4 text-right font-mono tabular-nums text-xs">{formatInr(g.outputTax || 0)}</td>
                  <td className="py-3 pr-4 text-right font-mono tabular-nums text-xs">{formatInr(g.itcClaimed || 0)}</td>
                  <td className={`py-3 pr-4 text-right font-mono tabular-nums text-xs ${(g.itcMismatch || 0) > 0 ? 'text-red-700 font-semibold' : 'text-slate-500'}`}>
                    {formatInr(g.itcMismatch || 0)}
                  </td>
                  <td className="py-3 text-right">
                    <button
                      type="button"
                      onClick={() => advanceGstStatus(g)}
                      disabled={g.status === 'Filed'}
                      className="text-xs font-medium text-[#0D9488] hover:underline disabled:text-emerald-700 disabled:no-underline"
                    >
                      {g.status} {g.status !== 'Filed' ? '→' : ''}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {showAddGst && (
          <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
            <form onSubmit={handleCreateGst} className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6 space-y-3.5">
              <h3 className="text-lg font-bold text-[#0B1F3A]">New GST Return / Notice Workflow</h3>
              <input
                type="text"
                required
                placeholder="Client Name"
                value={gstForm.clientName}
                onChange={(e) => setGstForm({ ...gstForm, clientName: e.target.value })}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
              />
              <div className="grid grid-cols-2 gap-3">
                <input
                  type="text"
                  required
                  placeholder="GSTIN"
                  value={gstForm.gstin}
                  onChange={(e) => setGstForm({ ...gstForm, gstin: e.target.value.toUpperCase() })}
                  className="px-3 py-2 border border-slate-300 rounded-lg text-sm font-mono"
                />
                <select
                  value={gstForm.returnType}
                  onChange={(e) => setGstForm({ ...gstForm, returnType: e.target.value as GstRecord['returnType'] })}
                  className="px-3 py-2 border border-slate-300 rounded-lg text-sm"
                >
                  <option value="GSTR-1">GSTR-1</option>
                  <option value="GSTR-3B">GSTR-3B</option>
                  <option value="GSTR-9">GSTR-9</option>
                  <option value="GSTR-9C">GSTR-9C</option>
                  <option value="ITC-Recon">ITC-Recon</option>
                  <option value="Notice">Notice Reply</option>
                </select>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <input
                  type="text"
                  placeholder="Period"
                  value={gstForm.period}
                  onChange={(e) => setGstForm({ ...gstForm, period: e.target.value })}
                  className="px-3 py-2 border border-slate-300 rounded-lg text-xs"
                />
                <input
                  type="number"
                  placeholder="Output Tax"
                  value={gstForm.outputTax}
                  onChange={(e) => setGstForm({ ...gstForm, outputTax: Number(e.target.value) })}
                  className="px-3 py-2 border border-slate-300 rounded-lg text-xs font-mono"
                />
                <input
                  type="number"
                  placeholder="ITC Claimed"
                  value={gstForm.itcClaimed}
                  onChange={(e) => setGstForm({ ...gstForm, itcClaimed: Number(e.target.value) })}
                  className="px-3 py-2 border border-slate-300 rounded-lg text-xs font-mono"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setShowAddGst(false)} className="px-4 py-2 text-xs text-slate-600">Cancel</button>
                <button type="submit" className="px-4 py-2 bg-[#0B1F3A] text-white text-xs font-medium rounded-lg">Save Workflow</button>
              </div>
            </form>
          </div>
        )}
      </div>
    );
  }

  // Module D: Income Tax Management & Regime Comparator
  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-[#0D9488]">Module D · Income Tax, TDS & Form 3CD</p>
          <h2 className="text-lg font-bold text-[#0B1F3A]">Direct Tax Computations & Old vs New Regime Engine</h2>
        </div>
        <button
          type="button"
          onClick={() => setShowAddItr(true)}
          className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#0B1F3A] text-white text-xs font-medium rounded-lg hover:bg-[#132C4E] whitespace-nowrap"
        >
          <Plus className="w-4 h-4" />
          <span>New Tax Return</span>
        </button>
      </div>

      {/* Interactive Old vs New Regime Calculator */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 grid lg:grid-cols-12 gap-6">
        <form onSubmit={runRegimeComparison} className="lg:col-span-5 space-y-3">
          <div className="flex items-center gap-2 text-sm font-bold text-[#0B1F3A]">
            <Calculator className="w-4 h-4 text-[#0D9488]" />
            <span>AY 2026-27 Regime Comparator (Sec 115BAC vs Old)</span>
          </div>
          <input
            type="text"
            value={taxCalcInput.clientName}
            onChange={(e) => setTaxCalcInput({ ...taxCalcInput, clientName: e.target.value })}
            placeholder="Client Name"
            className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
          />
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-slate-600 mb-1">Gross Income (INR)</label>
              <input
                type="number"
                value={taxCalcInput.grossIncome}
                onChange={(e) => setTaxCalcInput({ ...taxCalcInput, grossIncome: Number(e.target.value) })}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm font-mono"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-600 mb-1">80C (max ₹1.5L)</label>
              <input
                type="number"
                value={taxCalcInput.deduction80C}
                onChange={(e) => setTaxCalcInput({ ...taxCalcInput, deduction80C: Number(e.target.value) })}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm font-mono"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-slate-600 mb-1">80D Medical</label>
              <input
                type="number"
                value={taxCalcInput.deduction80D}
                onChange={(e) => setTaxCalcInput({ ...taxCalcInput, deduction80D: Number(e.target.value) })}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm font-mono"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-600 mb-1">Sec 24(b) Home Loan</label>
              <input
                type="number"
                value={taxCalcInput.homeLoanInterest}
                onChange={(e) => setTaxCalcInput({ ...taxCalcInput, homeLoanInterest: Number(e.target.value) })}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm font-mono"
              />
            </div>
          </div>
          <div className="flex items-center justify-between text-xs pt-1">
            <label className="inline-flex items-center gap-2 text-slate-700">
              <input
                type="checkbox"
                checked={taxCalcInput.salaried}
                onChange={(e) => setTaxCalcInput({ ...taxCalcInput, salaried: e.target.checked })}
                className="accent-[#0D9488]"
              />
              <span>Salaried (Standard Deduction)</span>
            </label>
            <button
              type="submit"
              disabled={taxCalcLoading}
              className="px-4 py-2 bg-[#0D9488] text-white font-medium rounded-lg hover:bg-[#0F766E] disabled:opacity-60"
            >
              {taxCalcLoading ? 'Computing...' : 'Compare Regimes'}
            </button>
          </div>
          {taxCalcError && <p className="text-xs text-red-700">{taxCalcError}</p>}
        </form>

        <div className="lg:col-span-7 bg-slate-50 border border-slate-200 rounded-xl p-5 flex flex-col justify-between">
          {taxCalcResult ? (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
                <div>
                  <p className="text-xs text-slate-500">Recommended Option</p>
                  <p className="text-base font-bold text-[#0B1F3A]">{taxCalcResult.comparison.recommendedRegime}</p>
                </div>
                <div className="text-right">
                  <p className="text-xs text-slate-500">Estimated Tax Savings</p>
                  <p className="text-base font-bold text-[#0D9488] font-mono tabular-nums">
                    {formatInr(taxCalcResult.comparison.estimatedSavings)}
                  </p>
                </div>
              </div>
              <div className="grid sm:grid-cols-2 gap-4 text-xs">
                <div className="bg-white border border-slate-200 rounded-lg p-3.5 space-y-1">
                  <p className="font-semibold text-[#0B1F3A]">New Regime (u/s 115BAC)</p>
                  <p>Taxable Income: <span className="font-mono">{formatInr(taxCalcResult.comparison.newRegime.taxableIncome)}</span></p>
                  <p>Rebate u/s 87A: <span className="font-mono">{formatInr(taxCalcResult.comparison.newRegime.rebate87A)}</span></p>
                  <p>Total Tax + 4% Cess: <strong className="font-mono text-[#0B1F3A]">{formatInr(taxCalcResult.comparison.newRegime.totalTaxLiability)}</strong></p>
                </div>
                <div className="bg-white border border-slate-200 rounded-lg p-3.5 space-y-1">
                  <p className="font-semibold text-[#0B1F3A]">Old Regime</p>
                  <p>Chapter VI-A Deductions: <span className="font-mono">{formatInr(taxCalcResult.comparison.oldRegime.chapterViaDeductions)}</span></p>
                  <p>Taxable Income: <span className="font-mono">{formatInr(taxCalcResult.comparison.oldRegime.taxableIncome)}</span></p>
                  <p>Total Tax + 4% Cess: <strong className="font-mono text-[#0B1F3A]">{formatInr(taxCalcResult.comparison.oldRegime.totalTaxLiability)}</strong></p>
                </div>
              </div>
              {taxCalcResult.aiWorkingNote && (
                <p className="text-xs text-slate-700 leading-relaxed whitespace-pre-wrap border-t border-slate-200 pt-3">
                  {taxCalcResult.aiWorkingNote}
                </p>
              )}
            </div>
          ) : (
            <div className="h-full flex flex-col items-center justify-center text-center py-8 text-sm text-slate-500">
              <FileCheck className="w-8 h-8 text-slate-300 mb-2" />
              <p>Run the regime comparator to calculate exact slab tax, 87A rebate, 4% cess, and CA partner review notes.</p>
            </div>
          )}
        </div>
      </div>

      {/* Income Tax Return Tracker */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="border-b border-slate-200 text-xs text-slate-500">
              <th className="pb-2.5 font-medium">Assessee & PAN</th>
              <th className="pb-2.5 font-medium">Form & AY</th>
              <th className="pb-2.5 font-medium">Regime</th>
              <th className="pb-2.5 font-medium text-right">Gross Income</th>
              <th className="pb-2.5 font-medium text-right">Tax Liability</th>
              <th className="pb-2.5 font-medium text-right">TDS Credit</th>
              <th className="pb-2.5 font-medium text-right">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {data.taxReturns.map((r) => (
              <tr key={r.id} className="hover:bg-slate-50">
                <td className="py-3 pr-4">
                  <p className="font-medium text-slate-900">{r.clientName}</p>
                  <p className="text-xs font-mono text-slate-500">{r.pan}</p>
                </td>
                <td className="py-3 pr-4 text-xs">
                  <span className="font-medium text-[#0B1F3A]">{r.itrForm}</span>
                  <span className="text-slate-500"> · {r.assessmentYear}</span>
                </td>
                <td className="py-3 pr-4 text-xs text-slate-600">{r.regime}</td>
                <td className="py-3 pr-4 text-right font-mono tabular-nums text-xs">{formatInr(r.grossIncome || 0)}</td>
                <td className="py-3 pr-4 text-right font-mono tabular-nums text-xs">{formatInr(r.taxPayable || 0)}</td>
                <td className="py-3 pr-4 text-right font-mono tabular-nums text-xs text-[#0D9488]">{formatInr(r.tdsCredit || 0)}</td>
                <td className="py-3 text-right">
                  <button
                    type="button"
                    onClick={() => advanceItrStatus(r)}
                    disabled={r.status === 'Filed'}
                    className="text-xs font-medium text-[#0D9488] hover:underline disabled:text-emerald-700 disabled:no-underline"
                  >
                    {r.status} {r.status !== 'Filed' ? '→' : ''}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {showAddItr && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <form onSubmit={handleCreateItr} className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6 space-y-3.5">
            <h3 className="text-lg font-bold text-[#0B1F3A]">Create Income Tax Return</h3>
            <input
              type="text"
              required
              placeholder="Client Name"
              value={itrForm.clientName}
              onChange={(e) => setItrForm({ ...itrForm, clientName: e.target.value })}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
            />
            <div className="grid grid-cols-2 gap-3">
              <input
                type="text"
                required
                placeholder="PAN"
                value={itrForm.pan}
                onChange={(e) => setItrForm({ ...itrForm, pan: e.target.value.toUpperCase() })}
                className="px-3 py-2 border border-slate-300 rounded-lg text-sm font-mono"
              />
              <select
                value={itrForm.itrForm}
                onChange={(e) => setItrForm({ ...itrForm, itrForm: e.target.value as TaxReturn['itrForm'] })}
                className="px-3 py-2 border border-slate-300 rounded-lg text-sm"
              >
                <option value="ITR-1">ITR-1</option>
                <option value="ITR-2">ITR-2</option>
                <option value="ITR-3">ITR-3</option>
                <option value="ITR-4">ITR-4</option>
                <option value="ITR-5">ITR-5</option>
                <option value="ITR-6">ITR-6</option>
                <option value="Form 3CD">Form 3CD</option>
                <option value="TDS 26Q">TDS 26Q</option>
              </select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <input
                type="number"
                placeholder="Gross Income"
                value={itrForm.grossIncome}
                onChange={(e) => setItrForm({ ...itrForm, grossIncome: Number(e.target.value) })}
                className="px-3 py-2 border border-slate-300 rounded-lg text-sm font-mono"
              />
              <input
                type="number"
                placeholder="Tax Payable"
                value={itrForm.taxPayable}
                onChange={(e) => setItrForm({ ...itrForm, taxPayable: Number(e.target.value) })}
                className="px-3 py-2 border border-slate-300 rounded-lg text-sm font-mono"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowAddItr(false)} className="px-4 py-2 text-xs text-slate-600">Cancel</button>
              <button type="submit" className="px-4 py-2 bg-[#0B1F3A] text-white text-xs font-medium rounded-lg">Save ITR</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

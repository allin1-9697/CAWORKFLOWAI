import { doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import {
  AlertTriangle,
  CheckCircle2,
  FileSpreadsheet,
  FileText,
  FileUp,
  Search,
  ShieldAlert,
} from 'lucide-react';
import React, { useMemo, useState } from 'react';
import type { WorkspaceDataState } from '../../hooks/useFirmWorkspace';
import { exportRowsToExcel, formatInr } from '../../lib/exports';
import { auth, db, getAuthHeaders, handleFirestoreError, OperationType } from '../../lib/firebase';
import { checkQuota } from '../../lib/plans';
import { clampStr, makeSafeId } from '../../lib/validators';
import type { DocumentRecord } from '../../types/ca360';

interface DocumentProcessingViewProps {
  data: WorkspaceDataState;
}

const CATEGORIES: DocumentRecord['category'][] = [
  'GST Invoice',
  'Bank Statement',
  'Form 26AS / AIS',
  'PAN / KYC',
  'Balance Sheet',
  'MCA / Secretarial',
  'Salary / TDS',
  'Other',
];

export const DocumentProcessingView: React.FC<DocumentProcessingViewProps> = ({ data }) => {
  const firm = data.firm;
  const [selectedClientName, setSelectedClientName] = useState(
    data.clients[0]?.name || 'General Client'
  );
  const [selectedFy, setSelectedFy] = useState('FY 2026-27');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'Flagged' | 'Pending Review' | 'Verified'>('ALL');
  const [search, setSearch] = useState('');
  const [dragActive, setDragActive] = useState(false);

  const [ocrStage, setOcrStage] = useState<string | null>(null);
  const [ocrError, setOcrError] = useState<string | null>(null);
  const [lastProcessNote, setLastProcessNote] = useState<string | null>(null);

  // Selected document for Human Verification & inline field correction
  const [selectedDocId, setSelectedDocId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState<{
    category: DocumentRecord['category'];
    partyName: string;
    gstin: string;
    pan: string;
    documentNumber: string;
    documentDate: string;
    taxableAmountInr: number;
    taxAmountInr: number;
    totalAmountInr: number;
    extractedSummary: string;
  } | null>(null);
  const [savingReview, setSavingReview] = useState(false);

  const filteredDocs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return data.documents.filter((d) => {
      if (statusFilter !== 'ALL' && d.verificationStatus !== statusFilter) return false;
      if (!q) return true;
      return (
        d.fileName.toLowerCase().includes(q) ||
        d.clientName.toLowerCase().includes(q) ||
        (d.gstin || '').toLowerCase().includes(q) ||
        (d.partyName || '').toLowerCase().includes(q)
      );
    });
  }, [data.documents, statusFilter, search]);

  const counts = useMemo(() => {
    return {
      all: data.documents.length,
      flagged: data.documents.filter((d) => d.verificationStatus === 'Flagged').length,
      pending: data.documents.filter((d) => d.verificationStatus === 'Pending Review').length,
      verified: data.documents.filter((d) => d.verificationStatus === 'Verified').length,
    };
  }, [data.documents]);

  const selectedDoc = useMemo(
    () => data.documents.find((d) => d.id === selectedDocId) || null,
    [data.documents, selectedDocId]
  );

  const effectiveClientName = useMemo(() => {
    if (data.clients.some((c) => c.name === selectedClientName)) return selectedClientName;
    return data.clients[0]?.name || 'General Client';
  }, [data.clients, selectedClientName]);

  if (!firm) return null;

  const openReviewer = (d: DocumentRecord) => {
    setSelectedDocId(d.id);
    setEditDraft({
      category: d.category,
      partyName: d.partyName || '',
      gstin: d.gstin || '',
      pan: d.pan || '',
      documentNumber: d.documentNumber || '',
      documentDate: d.documentDate || '',
      taxableAmountInr: d.taxableAmountInr || 0,
      taxAmountInr: d.taxAmountInr || 0,
      totalAmountInr: d.totalAmountInr || 0,
      extractedSummary: d.extractedSummary || '',
    });
  };

  const readFileAsBase64 = (file: File): Promise<string> =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const result = typeof reader.result === 'string' ? reader.result : '';
        const commaIdx = result.indexOf(',');
        resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
      };
      reader.onerror = () => reject(new Error('Failed to read file into memory.'));
      reader.readAsDataURL(file);
    });

  const processFile = async (file: File) => {
    setOcrError(null);
    setLastProcessNote(null);

    const usedRuns = Math.max(
      firm.aiRunsUsed || 0,
      data.aiLogs.length + data.documents.filter((d) => d.confidenceScore !== undefined).length
    );
    const quota = checkQuota(firm, 'aiRuns', usedRuns);
    if (!quota.allowed) {
      setOcrError(quota.message || 'Monthly AI & OCR quota reached.');
      return;
    }

    if (file.size > 6 * 1024 * 1024) {
      setOcrError('File exceeds 6 MB upload limit. Please upload a smaller PDF or image.');
      return;
    }

    const docId = makeSafeId('doc');
    try {
      setOcrStage('Reading file payload...');
      const isTextLike =
        file.type.startsWith('text/') ||
        file.name.endsWith('.csv') ||
        file.name.endsWith('.json') ||
        file.name.endsWith('.txt');

      let base64Data: string | undefined;
      let textContent: string | undefined;

      if (isTextLike) {
        textContent = await file.text();
      } else {
        base64Data = await readFileAsBase64(file);
      }

      setOcrStage('Running Gemini Multimodal OCR & Confidence Scoring...');
      const headers = await getAuthHeaders();
      const res = await fetch('/api/ai/extract-document', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          fileName: file.name,
          mimeType: file.type || 'application/octet-stream',
          base64Data,
          textContent,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Document OCR failed');

      const ext = json.extracted as {
        category?: DocumentRecord['category'];
        partyName?: string;
        pan?: string;
        gstin?: string;
        documentNumber?: string;
        documentDate?: string;
        taxableAmountInr?: number;
        taxAmountInr?: number;
        totalAmountInr?: number;
        confidenceScore?: number;
        summary?: string;
      };

      const category = CATEGORIES.includes(ext.category as DocumentRecord['category'])
        ? (ext.category as DocumentRecord['category'])
        : 'Other';
      const confidenceScore = Math.max(0, Math.min(100, Number(json.confidenceScore ?? ext.confidenceScore ?? 65)));
      const flagReasons = Array.isArray(json.flagReasons)
        ? (json.flagReasons as string[]).map((r) => clampStr(String(r), 200)).slice(0, 10)
        : [];
      const verificationStatus: DocumentRecord['verificationStatus'] =
        json.recommendedStatus === 'Flagged' ? 'Flagged' : 'Pending Review';

      const matchedClient = data.clients.find((c) => c.name === effectiveClientName);
      const resolvedClientId = data.isClientUser
        ? data.userProfile?.clientId || matchedClient?.id
        : matchedClient?.id;
      const resolvedClientUid = data.isClientUser
        ? auth.currentUser?.uid || matchedClient?.clientUid
        : matchedClient?.clientUid;
      const resolvedAssignedUid =
        data.isStaffMember && auth.currentUser?.uid ? auth.currentUser.uid : firm.ownerId;

      setOcrStage('Saving structured extraction to Firestore...');
      await setDoc(doc(db, 'firms', firm.id, 'documents', docId), {
        id: docId,
        firmId: firm.id,
        firmOwnerId: firm.ownerId,
        assignedToUid: resolvedAssignedUid,
        ...(resolvedClientId ? { clientId: resolvedClientId } : {}),
        ...(resolvedClientUid ? { clientUid: resolvedClientUid } : {}),
        clientName: clampStr(effectiveClientName, 160) || 'General Client',
        fileName: clampStr(file.name, 240) || 'document',
        fileType: clampStr(file.type || 'document', 40),
        category,
        financialYear: clampStr(selectedFy, 20),
        partyName: clampStr(ext.partyName, 160),
        pan: clampStr(ext.pan, 10).toUpperCase(),
        gstin: clampStr(ext.gstin, 15).toUpperCase(),
        documentNumber: clampStr(ext.documentNumber, 60),
        documentDate: clampStr(ext.documentDate, 30),
        taxableAmountInr: Number(ext.taxableAmountInr) || 0,
        taxAmountInr: Number(ext.taxAmountInr) || 0,
        totalAmountInr: Number(ext.totalAmountInr) || 0,
        confidenceScore,
        flagReasons,
        extractedSummary: clampStr(ext.summary || 'Processed by CA360 Document OCR.', 3900),
        verificationStatus,
        version: 1,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      if (data.isFirmOwner) {
        updateDoc(doc(db, 'firms', firm.id), {
          aiRunsUsed: usedRuns + 1,
          updatedAt: serverTimestamp(),
        }).catch(() => {});
      }

      setLastProcessNote(
        verificationStatus === 'Flagged'
          ? `"${file.name}" extracted (${confidenceScore}% confidence) and automatically flagged for manual human review.`
          : `"${file.name}" extracted (${confidenceScore}% confidence) and queued for partner verification.`
      );
      setSelectedDocId(docId);
      setEditDraft({
        category,
        partyName: clampStr(ext.partyName, 160),
        gstin: clampStr(ext.gstin, 15).toUpperCase(),
        pan: clampStr(ext.pan, 10).toUpperCase(),
        documentNumber: clampStr(ext.documentNumber, 60),
        documentDate: clampStr(ext.documentDate, 30),
        taxableAmountInr: Number(ext.taxableAmountInr) || 0,
        taxAmountInr: Number(ext.taxAmountInr) || 0,
        totalAmountInr: Number(ext.totalAmountInr) || 0,
        extractedSummary: clampStr(ext.summary || '', 3900),
      });
    } catch (err) {
      setOcrError(err instanceof Error ? err.message : 'Unable to process document.');
    } finally {
      setOcrStage(null);
    }
  };

  const handleFileInput = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) await processFile(file);
  };

  const handleDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    setDragActive(false);
    const file = e.dataTransfer.files?.[0];
    if (file) await processFile(file);
  };

  const handleSaveReview = async (targetStatus: DocumentRecord['verificationStatus']) => {
    if (!selectedDoc || !editDraft) return;
    setSavingReview(true);
    try {
      const nextFlags =
        targetStatus === 'Verified'
          ? []
          : selectedDoc.flagReasons && selectedDoc.flagReasons.length > 0
          ? selectedDoc.flagReasons
          : ['Manually flagged by reviewer for secondary verification'];
      await updateDoc(doc(db, 'firms', firm.id, 'documents', selectedDoc.id), {
        category: editDraft.category,
        partyName: clampStr(editDraft.partyName, 160),
        gstin: clampStr(editDraft.gstin, 15).toUpperCase(),
        pan: clampStr(editDraft.pan, 10).toUpperCase(),
        documentNumber: clampStr(editDraft.documentNumber, 60),
        documentDate: clampStr(editDraft.documentDate, 30),
        taxableAmountInr: Number(editDraft.taxableAmountInr) || 0,
        taxAmountInr: Number(editDraft.taxAmountInr) || 0,
        totalAmountInr: Number(editDraft.totalAmountInr) || 0,
        extractedSummary: clampStr(editDraft.extractedSummary, 3900),
        verificationStatus: targetStatus,
        flagReasons: nextFlags,
        version: (selectedDoc.version || 1) + 1,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `firms/${firm.id}/documents/${selectedDoc.id}`);
    } finally {
      setSavingReview(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header & Controls */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-[#0D9488]">
            Module I · Intelligent Document Processing & OCR
          </p>
          <h2 className="text-lg font-bold text-[#0B1F3A]">
            Automated Field Extraction & Human Review Queue
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <select
            value={effectiveClientName}
            onChange={(e) => setSelectedClientName(e.target.value)}
            className="px-3 py-2 border border-slate-300 rounded-lg text-xs bg-white"
          >
            {data.clients.length === 0 ? (
              <option value="General Client">General Client</option>
            ) : (
              data.clients.map((c) => (
                <option key={c.id} value={c.name}>
                  {c.name}
                </option>
              ))
            )}
          </select>
          <select
            value={selectedFy}
            onChange={(e) => setSelectedFy(e.target.value)}
            className="px-3 py-2 border border-slate-300 rounded-lg text-xs bg-white"
          >
            <option>FY 2026-27</option>
            <option>FY 2025-26</option>
          </select>
          <button
            type="button"
            onClick={() =>
              exportRowsToExcel(
                data.documents.map((d) => ({
                  FileName: d.fileName,
                  Client: d.clientName,
                  Category: d.category,
                  Party: d.partyName || '',
                  GSTIN: d.gstin || '',
                  PAN: d.pan || '',
                  DocNumber: d.documentNumber || '',
                  Date: d.documentDate || '',
                  TotalINR: d.totalAmountInr || 0,
                  TaxINR: d.taxAmountInr || 0,
                  ConfidencePct: d.confidenceScore ?? '',
                  Status: d.verificationStatus,
                })),
                'OCR_Register',
                'CA360_Document_Register.xlsx'
              )
            }
            className="inline-flex items-center gap-1.5 px-3.5 py-2 border border-slate-300 bg-white text-slate-700 text-xs font-medium rounded-lg hover:bg-slate-50 whitespace-nowrap"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            <span>Export Register</span>
          </button>
        </div>
      </div>

      {/* Drag & Drop OCR Uploader */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragActive(true);
        }}
        onDragLeave={() => setDragActive(false)}
        onDrop={handleDrop}
        className={`border-2 border-dashed rounded-xl p-6 transition-colors flex flex-col sm:flex-row items-center justify-between gap-4 ${
          dragActive
            ? 'border-[#0D9488] bg-teal-50/50'
            : 'border-slate-300 bg-white'
        }`}
      >
        <div className="flex items-start gap-3.5">
          <div className="p-2.5 bg-slate-100 rounded-lg text-[#0B1F3A] shrink-0">
            <FileUp className="w-5 h-5" />
          </div>
          <div>
            <p className="text-sm font-semibold text-[#0B1F3A]">
              {ocrStage ? ocrStage : 'Drop a GST invoice, Form 26AS, or bank statement (PDF, PNG, JPEG, CSV)'}
            </p>
            <p className="text-xs text-slate-500 mt-1">
              Extracts GSTIN, PAN, date, taxable & total INR amounts into Firestore. Extractions below 75% confidence or with missing/invalid GSTINs are automatically flagged for manual review.
            </p>
          </div>
        </div>
        <label className="px-4 py-2.5 bg-[#0B1F3A] text-white text-xs font-medium rounded-lg hover:bg-[#132C4E] cursor-pointer whitespace-nowrap shrink-0">
          <span>{ocrStage ? 'Processing...' : 'Select PDF / Image'}</span>
          <input
            type="file"
            accept=".pdf,.png,.jpg,.jpeg,.webp,.csv,.txt"
            disabled={Boolean(ocrStage)}
            onChange={handleFileInput}
            className="hidden"
          />
        </label>
      </div>

      {ocrError && (
        <div className="p-3.5 bg-red-50 border border-red-200 rounded-xl text-xs text-red-800">
          {ocrError}
        </div>
      )}

      {lastProcessNote && (
        <div className="p-3.5 bg-teal-50 border border-teal-200 rounded-xl text-xs text-teal-900 flex items-center justify-between gap-2">
          <span>{lastProcessNote}</span>
          <button
            type="button"
            onClick={() => setLastProcessNote(null)}
            className="text-teal-700 hover:underline shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Segmented Queue Filters + Search */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="inline-flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
          {(
            [
              ['ALL', `All (${counts.all})`],
              ['Flagged', `Flagged for Review (${counts.flagged})`],
              ['Pending Review', `Pending (${counts.pending})`],
              ['Verified', `Verified (${counts.verified})`],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setStatusFilter(id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                statusFilter === id
                  ? 'bg-white text-[#0B1F3A] shadow-sm'
                  : 'text-slate-600 hover:text-[#0B1F3A]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="relative min-w-[240px] flex-1 max-w-sm">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter by file, client, vendor, or GSTIN..."
            className="w-full pl-9 pr-3 py-2 border border-slate-300 rounded-lg text-xs bg-white focus:outline-none focus:ring-2 focus:ring-[#0D9488]"
          />
        </div>
      </div>

      {/* Main Split: Extracted Documents Table + Human Review Inspector */}
      <div className="grid lg:grid-cols-12 gap-6 items-start">
        <div
          className={`${
            selectedDoc ? 'lg:col-span-7' : 'lg:col-span-12'
          } bg-white border border-slate-200 rounded-xl p-5 overflow-x-auto`}
        >
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-xs text-slate-500">
                <th className="pb-2.5 font-medium">Document & Client</th>
                <th className="pb-2.5 font-medium">GSTIN / Date</th>
                <th className="pb-2.5 font-medium text-right">Total INR</th>
                <th className="pb-2.5 font-medium text-right">Confidence</th>
                <th className="pb-2.5 font-medium text-right">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredDocs.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-10 text-center text-xs text-slate-500">
                    No documents match the current filter. Upload a PDF or image above to trigger OCR extraction.
                  </td>
                </tr>
              ) : (
                filteredDocs.map((d) => {
                  const isSelected = d.id === selectedDocId;
                  const conf = d.confidenceScore;
                  return (
                    <tr
                      key={d.id}
                      onClick={() => openReviewer(d)}
                      className={`cursor-pointer transition-colors ${
                        isSelected ? 'bg-teal-50/60' : 'hover:bg-slate-50'
                      }`}
                    >
                      <td className="py-3 pr-3">
                        <p className="font-medium text-slate-900">{d.fileName}</p>
                        <p className="text-xs text-slate-500">
                          {d.clientName} · {d.category}
                        </p>
                      </td>
                      <td className="py-3 pr-3 text-xs font-mono text-slate-700">
                        <div>{d.gstin || d.pan || '—'}</div>
                        <div className="text-slate-500">{d.documentDate || d.financialYear}</div>
                      </td>
                      <td className="py-3 pr-3 text-right font-mono tabular-nums text-xs text-slate-900">
                        {d.totalAmountInr ? formatInr(d.totalAmountInr) : '—'}
                      </td>
                      <td className="py-3 pr-3 text-right font-mono tabular-nums text-xs">
                        {conf !== undefined ? (
                          <span className={conf < 75 ? 'text-red-700 font-semibold' : 'text-slate-700'}>
                            {conf}%
                          </span>
                        ) : (
                          <span className="text-slate-400">Legacy</span>
                        )}
                      </td>
                      <td className="py-3 text-right text-xs font-medium whitespace-nowrap">
                        <span
                          className={
                            d.verificationStatus === 'Verified'
                              ? 'text-emerald-700'
                              : d.verificationStatus === 'Flagged'
                              ? 'text-red-700'
                              : 'text-amber-700'
                          }
                        >
                          {d.verificationStatus}
                        </span>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Manual Review & Field Correction Panel */}
        {selectedDoc && editDraft && (
          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex items-start justify-between gap-2 border-b border-slate-200 pb-3">
              <div>
                <p className="text-xs font-medium text-[#0D9488]">Manual Verification Inspector</p>
                <h3 className="text-sm font-bold text-[#0B1F3A] break-all">{selectedDoc.fileName}</h3>
                <p className="text-xs text-slate-500">
                  {selectedDoc.clientName} · Version {selectedDoc.version || 1}
                  {selectedDoc.confidenceScore !== undefined ? ` · OCR Score ${selectedDoc.confidenceScore}%` : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedDocId(null)}
                className="text-xs text-slate-500 hover:text-slate-800"
              >
                Close
              </button>
            </div>

            {selectedDoc.flagReasons && selectedDoc.flagReasons.length > 0 && (
              <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg space-y-1">
                <p className="text-xs font-semibold text-amber-900 inline-flex items-center gap-1.5">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                  <span>Flagged for Human Review</span>
                </p>
                <ul className="list-disc pl-4 text-xs text-amber-800 space-y-0.5">
                  {selectedDoc.flagReasons.map((reason, i) => (
                    <li key={i}>{reason}</li>
                  ))}
                </ul>
              </div>
            )}

            <div className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-slate-600 mb-1">Category</label>
                  <select
                    value={editDraft.category}
                    onChange={(e) =>
                      setEditDraft({ ...editDraft, category: e.target.value as DocumentRecord['category'] })
                    }
                    className="w-full px-2.5 py-2 border border-slate-300 rounded-lg bg-white"
                  >
                    {CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-slate-600 mb-1">Document Date</label>
                  <input
                    type="text"
                    value={editDraft.documentDate}
                    onChange={(e) => setEditDraft({ ...editDraft, documentDate: e.target.value })}
                    placeholder="YYYY-MM-DD"
                    className="w-full px-2.5 py-2 border border-slate-300 rounded-lg font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block text-slate-600 mb-1">Vendor / Party Name</label>
                <input
                  type="text"
                  value={editDraft.partyName}
                  onChange={(e) => setEditDraft({ ...editDraft, partyName: e.target.value })}
                  className="w-full px-2.5 py-2 border border-slate-300 rounded-lg"
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-slate-600 mb-1">GSTIN (15-char)</label>
                  <input
                    type="text"
                    value={editDraft.gstin}
                    onChange={(e) => setEditDraft({ ...editDraft, gstin: e.target.value.toUpperCase() })}
                    maxLength={15}
                    className="w-full px-2.5 py-2 border border-slate-300 rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label className="block text-slate-600 mb-1">PAN (10-char)</label>
                  <input
                    type="text"
                    value={editDraft.pan}
                    onChange={(e) => setEditDraft({ ...editDraft, pan: e.target.value.toUpperCase() })}
                    maxLength={10}
                    className="w-full px-2.5 py-2 border border-slate-300 rounded-lg font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block text-slate-600 mb-1">Invoice No</label>
                  <input
                    type="text"
                    value={editDraft.documentNumber}
                    onChange={(e) => setEditDraft({ ...editDraft, documentNumber: e.target.value })}
                    className="w-full px-2.5 py-2 border border-slate-300 rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label className="block text-slate-600 mb-1">Tax INR</label>
                  <input
                    type="number"
                    value={editDraft.taxAmountInr}
                    onChange={(e) => setEditDraft({ ...editDraft, taxAmountInr: Number(e.target.value) })}
                    className="w-full px-2.5 py-2 border border-slate-300 rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label className="block text-slate-600 mb-1">Total INR</label>
                  <input
                    type="number"
                    value={editDraft.totalAmountInr}
                    onChange={(e) => setEditDraft({ ...editDraft, totalAmountInr: Number(e.target.value) })}
                    className="w-full px-2.5 py-2 border border-slate-300 rounded-lg font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block text-slate-600 mb-1">Extraction Notes</label>
                <textarea
                  rows={2}
                  value={editDraft.extractedSummary}
                  onChange={(e) => setEditDraft({ ...editDraft, extractedSummary: e.target.value })}
                  className="w-full px-2.5 py-2 border border-slate-300 rounded-lg"
                />
              </div>
            </div>

            {!data.isClientUser && (
              <div className="pt-2 border-t border-slate-200 flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={savingReview}
                  onClick={() => handleSaveReview('Verified')}
                  className="flex-1 py-2 px-3 bg-[#0D9488] text-white text-xs font-medium rounded-lg hover:bg-[#0F766E] disabled:opacity-60 inline-flex items-center justify-center gap-1.5"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>{savingReview ? 'Saving...' : 'Save & Verify'}</span>
                </button>
                <button
                  type="button"
                  disabled={savingReview}
                  onClick={() => handleSaveReview('Flagged')}
                  className="py-2 px-3 border border-red-300 text-red-700 text-xs font-medium rounded-lg hover:bg-red-50 disabled:opacity-60 inline-flex items-center gap-1.5"
                >
                  <ShieldAlert className="w-3.5 h-3.5" />
                  <span>Keep Flagged</span>
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {!selectedDoc && data.documents.length > 0 && (
        <p className="text-xs text-slate-500 inline-flex items-center gap-1.5">
          <FileText className="w-3.5 h-3.5" />
          <span>Select any document row above to inspect extracted GSTIN/PAN/totals and complete human verification.</span>
        </p>
      )}
    </div>
  );
};

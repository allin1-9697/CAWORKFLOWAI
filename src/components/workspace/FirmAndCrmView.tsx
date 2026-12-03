import { doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { FileSpreadsheet, Plus, Search, Upload, Users } from 'lucide-react';
import React, { useMemo, useState } from 'react';
import type { WorkspaceDataState } from '../../hooks/useFirmWorkspace';
import { exportRowsToExcel, parseClientsSpreadsheet } from '../../lib/exports';
import { db, handleFirestoreError, OperationType } from '../../lib/firebase';
import { clientInputSchema, makeSafeId } from '../../lib/validators';
import type { Client, FirmMember } from '../../types/ca360';

interface FirmAndCrmViewProps {
  mode: 'firm' | 'crm';
  data: WorkspaceDataState;
}

export const FirmAndCrmView: React.FC<FirmAndCrmViewProps> = ({ mode, data }) => {
  const firm = data.firm;
  const [search, setSearch] = useState('');
  const [entityFilter, setEntityFilter] = useState<string>('ALL');

  // Client Add Modal State
  const [showAddClient, setShowAddClient] = useState(false);
  const [clientForm, setClientForm] = useState({
    name: '',
    entityType: 'Private Limited' as Client['entityType'],
    pan: '',
    tan: '',
    gstin: '',
    cin: '',
    email: '',
    phone: '',
    groupName: 'SME Retainers',
    riskLevel: 'Low' as Client['riskLevel'],
    kycStatus: 'Pending' as Client['kycStatus'],
    status: 'Active' as Client['status'],
  });
  const [importFeedback, setImportFeedback] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Member Add State
  const [showAddMember, setShowAddMember] = useState(false);
  const [memberForm, setMemberForm] = useState({
    name: '',
    email: '',
    designation: 'Article Assistant',
    department: 'GST & Direct Tax',
    role: 'article' as FirmMember['role'],
    branch: firm?.branches?.[0] || 'Mumbai HQ',
  });

  const filteredClients = useMemo(() => {
    const q = search.trim().toLowerCase();
    return data.clients.filter((c) => {
      if (entityFilter !== 'ALL' && c.entityType !== entityFilter) return false;
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        c.pan.toLowerCase().includes(q) ||
        (c.gstin || '').toLowerCase().includes(q)
      );
    });
  }, [data.clients, search, entityFilter]);

  if (!firm) return null;

  const handleAddClient = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const parsed = clientInputSchema.safeParse(clientForm);
    if (!parsed.success) {
      setFormError('Enter valid client name (min 2 chars) and PAN (5-10 chars).');
      return;
    }
    const clientId = makeSafeId('cli');
    setSaving(true);
    try {
      await setDoc(doc(db, 'firms', firm.id, 'clients', clientId), {
        id: clientId,
        firmId: firm.id,
        firmOwnerId: firm.ownerId,
        assignedToUid: firm.ownerId,
        ...parsed.data,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setShowAddClient(false);
      setClientForm({
        name: '',
        entityType: 'Private Limited',
        pan: '',
        tan: '',
        gstin: '',
        cin: '',
        email: '',
        phone: '',
        groupName: 'SME Retainers',
        riskLevel: 'Low',
        kycStatus: 'Pending',
        status: 'Active',
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `firms/${firm.id}/clients/${clientId}`);
    } finally {
      setSaving(false);
    }
  };

  const handleBulkImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportFeedback(null);
    const existingPans = new Set(data.clients.map((c) => c.pan.toUpperCase()));
    const result = await parseClientsSpreadsheet(file, existingPans);

    let inserted = 0;
    for (const item of result.valid) {
      const clientId = makeSafeId('cli');
      try {
        await setDoc(doc(db, 'firms', firm.id, 'clients', clientId), {
          id: clientId,
          firmId: firm.id,
          firmOwnerId: firm.ownerId,
          assignedToUid: firm.ownerId,
          ...item,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        inserted += 1;
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `firms/${firm.id}/clients/${clientId}`);
      }
    }

    setImportFeedback(
      `Imported ${inserted} clients. Skipped ${result.duplicates.length} duplicates. ${result.errors.length} validation errors.`
    );
    e.target.value = '';
  };

  const handleAddMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!memberForm.name.trim() || !memberForm.email.trim()) return;
    const memberId = makeSafeId('mem');
    setSaving(true);
    try {
      await setDoc(doc(db, 'firms', firm.id, 'members', memberId), {
        id: memberId,
        firmId: firm.id,
        firmOwnerId: firm.ownerId,
        name: memberForm.name.trim(),
        email: memberForm.email.trim(),
        designation: memberForm.designation.trim(),
        department: memberForm.department.trim(),
        role: memberForm.role,
        branch: memberForm.branch,
        attendanceStatus: 'present',
        activeTasksCount: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setShowAddMember(false);
      setMemberForm({
        name: '',
        email: '',
        designation: 'Article Assistant',
        department: 'GST & Direct Tax',
        role: 'article',
        branch: firm.branches?.[0] || 'Mumbai HQ',
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `firms/${firm.id}/members/${memberId}`);
    } finally {
      setSaving(false);
    }
  };

  const cycleAttendance = async (member: FirmMember) => {
    const order: Array<NonNullable<FirmMember['attendanceStatus']>> = [
      'present',
      'remote',
      'audit_site',
      'on_leave',
    ];
    const currentIdx = order.indexOf(member.attendanceStatus || 'present');
    const next = order[(currentIdx + 1) % order.length];
    try {
      await updateDoc(doc(db, 'firms', firm.id, 'members', member.id), {
        attendanceStatus: next,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `firms/${firm.id}/members/${member.id}`);
    }
  };

  if (mode === 'firm') {
    return (
      <div className="space-y-6">
        <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-xs font-medium text-[#0D9488]">Module A · CA Firm & HR Governance</p>
            <h2 className="mt-1 text-xl font-bold text-[#0B1F3A]">{firm.name}</h2>
            <div className="mt-2 flex flex-wrap items-center gap-3 text-xs text-slate-600 font-mono">
              <span>ICAI FRN: {firm.icaiFrn || 'Not Set'}</span>
              <span>·</span>
              <span>PAN: {firm.pan || 'Not Set'}</span>
              <span>·</span>
              <span>GSTIN: {firm.gstin || 'Not Set'}</span>
              <span>·</span>
              <span>Plan: {firm.plan.toUpperCase()}</span>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setShowAddMember(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#0B1F3A] text-white text-xs font-medium rounded-lg hover:bg-[#132C4E] whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>Add Staff / Article</span>
          </button>
        </div>

        {/* Branches & Team Table */}
        <div className="bg-white border border-slate-200 rounded-xl p-6">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-semibold text-[#0B1F3A] inline-flex items-center gap-2">
              <Users className="w-4 h-4 text-[#0D9488]" />
              <span>Partners, Managers & Article Assistants ({data.members.length})</span>
            </h3>
            <span className="text-xs text-slate-500">
              Branches: {(firm.branches || ['Head Office']).join(' · ')}
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs text-slate-500">
                  <th className="pb-2.5 font-medium">Name & Email</th>
                  <th className="pb-2.5 font-medium">Role & Designation</th>
                  <th className="pb-2.5 font-medium">Department</th>
                  <th className="pb-2.5 font-medium">Branch</th>
                  <th className="pb-2.5 font-medium">Attendance (Click to cycle)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.members.map((m) => (
                  <tr key={m.id} className="hover:bg-slate-50">
                    <td className="py-3 pr-4">
                      <p className="font-medium text-slate-900">{m.name}</p>
                      <p className="text-xs text-slate-500">{m.email}</p>
                    </td>
                    <td className="py-3 pr-4 text-xs">
                      <span className="font-medium text-[#0B1F3A] capitalize">{m.role}</span>
                      <span className="text-slate-500"> · {m.designation || 'Staff'}</span>
                    </td>
                    <td className="py-3 pr-4 text-xs text-slate-600">{m.department || 'General'}</td>
                    <td className="py-3 pr-4 text-xs text-slate-600">{m.branch || 'HQ'}</td>
                    <td className="py-3">
                      <button
                        type="button"
                        onClick={() => cycleAttendance(m)}
                        className="text-xs font-medium text-[#0D9488] hover:underline capitalize"
                      >
                        {(m.attendanceStatus || 'present').replace('_', ' ')}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {showAddMember && (
          <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
            <form
              onSubmit={handleAddMember}
              className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6 space-y-4"
            >
              <h3 className="text-lg font-bold text-[#0B1F3A]">Add Team Member</h3>
              <input
                type="text"
                required
                placeholder="Full Name (e.g. CA Siddharth Shah)"
                value={memberForm.name}
                onChange={(e) => setMemberForm({ ...memberForm, name: e.target.value })}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
              />
              <input
                type="email"
                required
                placeholder="Work Email"
                value={memberForm.email}
                onChange={(e) => setMemberForm({ ...memberForm, email: e.target.value })}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
              />
              <div className="grid grid-cols-2 gap-3">
                <select
                  value={memberForm.role}
                  onChange={(e) => setMemberForm({ ...memberForm, role: e.target.value as FirmMember['role'] })}
                  className="px-3 py-2 border border-slate-300 rounded-lg text-sm"
                >
                  <option value="partner">Partner</option>
                  <option value="manager">Tax/Audit Manager</option>
                  <option value="article">Article Assistant</option>
                  <option value="staff">Accounts Staff</option>
                </select>
                <input
                  type="text"
                  placeholder="Branch"
                  value={memberForm.branch}
                  onChange={(e) => setMemberForm({ ...memberForm, branch: e.target.value })}
                  className="px-3 py-2 border border-slate-300 rounded-lg text-sm"
                />
              </div>
              <input
                type="text"
                placeholder="Department (e.g. Statutory Audit)"
                value={memberForm.department}
                onChange={(e) => setMemberForm({ ...memberForm, department: e.target.value })}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
              />
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAddMember(false)}
                  className="px-4 py-2 text-xs text-slate-600 hover:bg-slate-100 rounded-lg"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 bg-[#0B1F3A] text-white text-xs font-medium rounded-lg"
                >
                  {saving ? 'Saving...' : 'Add Member'}
                </button>
              </div>
            </form>
          </div>
        )}
      </div>
    );
  }

  // Module B: Client CRM
  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-[#0D9488]">Module B · Client Relationship Management</p>
          <h2 className="text-lg font-bold text-[#0B1F3A]">Client Master & KYC Register ({data.clients.length})</h2>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <label className="inline-flex items-center gap-1.5 px-3.5 py-2 border border-slate-300 bg-white text-slate-700 text-xs font-medium rounded-lg hover:bg-slate-50 cursor-pointer whitespace-nowrap">
            <Upload className="w-3.5 h-3.5" />
            <span>Bulk Import Excel/CSV</span>
            <input type="file" accept=".csv,.xlsx,.xls" onChange={handleBulkImport} className="hidden" />
          </label>
          <button
            type="button"
            onClick={() =>
              exportRowsToExcel(
                filteredClients.map((c) => ({
                  Name: c.name,
                  EntityType: c.entityType,
                  PAN: c.pan,
                  TAN: c.tan || '',
                  GSTIN: c.gstin || '',
                  CIN: c.cin || '',
                  RiskLevel: c.riskLevel,
                  KYC: c.kycStatus,
                })),
                'Clients',
                'CA360_Clients_Master.xlsx'
              )
            }
            className="inline-flex items-center gap-1.5 px-3.5 py-2 border border-slate-300 bg-white text-slate-700 text-xs font-medium rounded-lg hover:bg-slate-50 whitespace-nowrap"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            <span>Export Excel</span>
          </button>
          <button
            type="button"
            onClick={() => setShowAddClient(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#0B1F3A] text-white text-xs font-medium rounded-lg hover:bg-[#132C4E] whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>New Client</span>
          </button>
        </div>
      </div>

      {importFeedback && (
        <div className="p-3.5 bg-teal-50 border border-teal-200 rounded-xl text-xs text-teal-900">
          {importFeedback}
        </div>
      )}

      {/* Search & Filter */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap gap-3">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search client name, PAN, or GSTIN..."
              className="w-full pl-9 pr-3 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-[#0D9488]"
            />
          </div>
          <select
            value={entityFilter}
            onChange={(e) => setEntityFilter(e.target.value)}
            className="px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white"
          >
            <option value="ALL">All Entity Types</option>
            <option value="Private Limited">Private Limited</option>
            <option value="LLP">LLP</option>
            <option value="Partnership">Partnership</option>
            <option value="Proprietorship">Proprietorship</option>
            <option value="Individual">Individual</option>
            <option value="Trust">Trust</option>
          </select>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-xs text-slate-500">
                <th className="pb-2.5 font-medium">Client Entity</th>
                <th className="pb-2.5 font-medium">PAN / TAN</th>
                <th className="pb-2.5 font-medium">GSTIN / CIN</th>
                <th className="pb-2.5 font-medium">Risk & KYC</th>
                <th className="pb-2.5 font-medium text-right">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredClients.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-10 text-center text-sm text-slate-500">
                    No clients found. Add a client or bulk-import from CSV/Excel (columns: Name, EntityType, PAN, GSTIN, Email).
                  </td>
                </tr>
              ) : (
                filteredClients.map((c) => (
                  <tr key={c.id} className="hover:bg-slate-50">
                    <td className="py-3 pr-4">
                      <p className="font-medium text-slate-900">{c.name}</p>
                      <p className="text-xs text-slate-500">
                        {c.entityType} · {c.groupName || 'General'}
                      </p>
                    </td>
                    <td className="py-3 pr-4 font-mono text-xs text-slate-700">
                      <div>PAN: {c.pan}</div>
                      {c.tan && <div className="text-slate-500">TAN: {c.tan}</div>}
                    </td>
                    <td className="py-3 pr-4 font-mono text-xs text-slate-700">
                      <div>{c.gstin || 'Unregistered'}</div>
                      {c.cin && <div className="text-slate-500">{c.cin}</div>}
                    </td>
                    <td className="py-3 pr-4 text-xs">
                      <span className={c.riskLevel === 'High' ? 'text-red-700 font-medium' : 'text-slate-700'}>
                        Risk: {c.riskLevel}
                      </span>
                      <span className="text-slate-400"> · </span>
                      <span className={c.kycStatus === 'Verified' ? 'text-emerald-700' : 'text-amber-700'}>
                        KYC: {c.kycStatus}
                      </span>
                    </td>
                    <td className="py-3 text-right text-xs font-medium text-[#0B1F3A]">{c.status}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {showAddClient && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <form
            onSubmit={handleAddClient}
            className="bg-white border border-slate-200 rounded-xl max-w-lg w-full p-6 space-y-4 max-h-[90vh] overflow-y-auto"
          >
            <h3 className="text-lg font-bold text-[#0B1F3A]">Register New Client</h3>
            {formError && (
              <div className="p-2.5 bg-red-50 border border-red-200 rounded-lg text-xs text-red-800">{formError}</div>
            )}
            <input
              type="text"
              required
              placeholder="Client / Legal Entity Name"
              value={clientForm.name}
              onChange={(e) => setClientForm({ ...clientForm, name: e.target.value })}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
            />
            <div className="grid grid-cols-2 gap-3">
              <select
                value={clientForm.entityType}
                onChange={(e) => setClientForm({ ...clientForm, entityType: e.target.value as Client['entityType'] })}
                className="px-3 py-2 border border-slate-300 rounded-lg text-sm"
              >
                <option value="Private Limited">Private Limited</option>
                <option value="LLP">LLP</option>
                <option value="Partnership">Partnership</option>
                <option value="Proprietorship">Proprietorship</option>
                <option value="Individual">Individual</option>
                <option value="Public Limited">Public Limited</option>
                <option value="Trust">Trust</option>
              </select>
              <input
                type="text"
                required
                placeholder="PAN (e.g. AABCS1429B)"
                value={clientForm.pan}
                onChange={(e) => setClientForm({ ...clientForm, pan: e.target.value.toUpperCase() })}
                className="px-3 py-2 border border-slate-300 rounded-lg text-sm font-mono"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <input
                type="text"
                placeholder="GSTIN (Optional)"
                value={clientForm.gstin}
                onChange={(e) => setClientForm({ ...clientForm, gstin: e.target.value.toUpperCase() })}
                className="px-3 py-2 border border-slate-300 rounded-lg text-sm font-mono"
              />
              <input
                type="text"
                placeholder="CIN / LLPIN (Optional)"
                value={clientForm.cin}
                onChange={(e) => setClientForm({ ...clientForm, cin: e.target.value.toUpperCase() })}
                className="px-3 py-2 border border-slate-300 rounded-lg text-sm font-mono"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <input
                type="email"
                placeholder="Client Contact Email"
                value={clientForm.email}
                onChange={(e) => setClientForm({ ...clientForm, email: e.target.value })}
                className="px-3 py-2 border border-slate-300 rounded-lg text-sm"
              />
              <select
                value={clientForm.riskLevel}
                onChange={(e) => setClientForm({ ...clientForm, riskLevel: e.target.value as Client['riskLevel'] })}
                className="px-3 py-2 border border-slate-300 rounded-lg text-sm"
              >
                <option value="Low">Low Risk</option>
                <option value="Medium">Medium Risk</option>
                <option value="High">High Risk</option>
              </select>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowAddClient(false)}
                className="px-4 py-2 text-xs text-slate-600 hover:bg-slate-100 rounded-lg"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 bg-[#0B1F3A] text-white text-xs font-medium rounded-lg"
              >
                {saving ? 'Saving...' : 'Save Client'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

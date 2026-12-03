import { doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { Check, Copy, FileSpreadsheet, MailPlus, Plus, Search, Upload, Users, XCircle } from 'lucide-react';
import React, { useMemo, useState } from 'react';
import type { WorkspaceDataState } from '../../hooks/useFirmWorkspace';
import { exportRowsToExcel, parseClientsSpreadsheet } from '../../lib/exports';
import { db, handleFirestoreError, OperationType } from '../../lib/firebase';
import { checkQuota } from '../../lib/plans';
import { clientInputSchema, makeSafeId } from '../../lib/validators';
import type { Client, FirmInvite, FirmMember } from '../../types/ca360';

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

  // Member Add & Invite State
  const [showAddMember, setShowAddMember] = useState(false);
  const [memberForm, setMemberForm] = useState({
    name: '',
    email: '',
    designation: 'Article Assistant',
    department: 'GST & Direct Tax',
    role: 'article' as FirmMember['role'],
    branch: firm?.branches?.[0] || 'Mumbai HQ',
    sendInvite: true,
  });
  const [memberFeedback, setMemberFeedback] = useState<string | null>(null);
  const [copiedInviteId, setCopiedInviteId] = useState<string | null>(null);

  // Client Portal Invite Modal
  const [inviteClientTarget, setInviteClientTarget] = useState<Client | null>(null);
  const [inviteClientEmail, setInviteClientEmail] = useState('');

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

  const clientQuota = checkQuota(firm, 'clients', data.clients.length);
  const memberQuota = checkQuota(firm, 'members', data.members.length);

  const copyInviteUrl = async (inviteId: string) => {
    const url = `${window.location.origin}/?invite=${inviteId}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedInviteId(inviteId);
      setTimeout(() => setCopiedInviteId(null), 2500);
    } catch {
      setMemberFeedback(`Share this invite link: ${url}`);
    }
  };

  const createInvite = async (payload: {
    inviteeEmail: string;
    inviteeName: string;
    role: FirmInvite['role'];
    clientId?: string;
    clientName?: string;
    designation?: string;
    department?: string;
    branch?: string;
  }): Promise<string> => {
    const inviteId = makeSafeId('invt');
    await setDoc(doc(db, 'invites', inviteId), {
      id: inviteId,
      firmId: firm.id,
      firmOwnerId: firm.ownerId,
      firmName: firm.name,
      inviteeEmail: payload.inviteeEmail.trim().toLowerCase(),
      inviteeName: payload.inviteeName.trim(),
      role: payload.role,
      ...(payload.clientId ? { clientId: payload.clientId } : {}),
      ...(payload.clientName ? { clientName: payload.clientName } : {}),
      ...(payload.designation ? { designation: payload.designation } : {}),
      ...(payload.department ? { department: payload.department } : {}),
      ...(payload.branch ? { branch: payload.branch } : {}),
      status: 'pending',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return inviteId;
  };

  const revokeInvite = async (invite: FirmInvite) => {
    try {
      await updateDoc(doc(db, 'invites', invite.id), {
        status: 'revoked',
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `invites/${invite.id}`);
    }
  };

  const handleAddClient = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!clientQuota.allowed) {
      setFormError(clientQuota.message || 'Client quota reached.');
      return;
    }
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
    if (!clientQuota.allowed) {
      setImportFeedback(clientQuota.message || 'Client quota reached.');
      e.target.value = '';
      return;
    }
    const existingPans = new Set(data.clients.map((c) => c.pan.toUpperCase()));
    const result = await parseClientsSpreadsheet(file, existingPans);

    const allowedBatch = Number.isFinite(clientQuota.remaining)
      ? result.valid.slice(0, clientQuota.remaining)
      : result.valid;
    const skippedQuota = result.valid.length - allowedBatch.length;

    let inserted = 0;
    for (const item of allowedBatch) {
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
      `Imported ${inserted} clients. Skipped ${result.duplicates.length} duplicates, ${result.errors.length} validation errors${
        skippedQuota > 0 ? `, ${skippedQuota} over plan quota` : ''
      }.`
    );
    e.target.value = '';
  };

  const handleAddMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!memberForm.name.trim() || !memberForm.email.trim()) return;
    setMemberFeedback(null);
    if (!memberQuota.allowed) {
      setMemberFeedback(memberQuota.message || 'Team seat limit reached.');
      return;
    }
    setSaving(true);
    try {
      if (memberForm.sendInvite && data.isFirmOwner) {
        const inviteId = await createInvite({
          inviteeEmail: memberForm.email,
          inviteeName: memberForm.name,
          role: memberForm.role,
          designation: memberForm.designation,
          department: memberForm.department,
          branch: memberForm.branch,
        });
        setMemberFeedback(
          `Invitation created for ${memberForm.email.trim().toLowerCase()}. Share link: ${window.location.origin}/?invite=${inviteId} (they will auto-join when signing in with Google).`
        );
      } else {
        const memberId = makeSafeId('mem');
        await setDoc(doc(db, 'firms', firm.id, 'members', memberId), {
          id: memberId,
          firmId: firm.id,
          firmOwnerId: firm.ownerId,
          name: memberForm.name.trim(),
          email: memberForm.email.trim().toLowerCase(),
          designation: memberForm.designation.trim(),
          department: memberForm.department.trim(),
          role: memberForm.role,
          branch: memberForm.branch,
          attendanceStatus: 'present',
          activeTasksCount: 0,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      setShowAddMember(false);
      setMemberForm({
        name: '',
        email: '',
        designation: 'Article Assistant',
        department: 'GST & Direct Tax',
        role: 'article',
        branch: firm.branches?.[0] || 'Mumbai HQ',
        sendInvite: true,
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `firms/${firm.id}/members`);
    } finally {
      setSaving(false);
    }
  };

  const handleSendClientPortalInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inviteClientTarget || !inviteClientEmail.trim()) return;
    setSaving(true);
    setImportFeedback(null);
    try {
      const normalized = inviteClientEmail.trim().toLowerCase();
      if ((inviteClientTarget.email || '').trim().toLowerCase() !== normalized) {
        await updateDoc(doc(db, 'firms', firm.id, 'clients', inviteClientTarget.id), {
          email: normalized,
          updatedAt: serverTimestamp(),
        });
      }
      const inviteId = await createInvite({
        inviteeEmail: normalized,
        inviteeName: inviteClientTarget.name,
        role: 'client',
        clientId: inviteClientTarget.id,
        clientName: inviteClientTarget.name,
      });
      setImportFeedback(
        `Client Portal invite ready for ${normalized}. Share link: ${window.location.origin}/?invite=${inviteId}`
      );
      setInviteClientTarget(null);
      setInviteClientEmail('');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'invites');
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
    const pendingInvites = data.invites.filter((i) => i.role !== 'client');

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
              <span>
                Seats: {data.members.length}
                {Number.isFinite(memberQuota.limit) ? `/${memberQuota.limit}` : ' (Unlimited)'}
              </span>
            </div>
          </div>

          {data.isFirmOwner && (
            <button
              type="button"
              onClick={() => setShowAddMember(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#0B1F3A] text-white text-xs font-medium rounded-lg hover:bg-[#132C4E] whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span>Add / Invite Staff</span>
            </button>
          )}
        </div>

        {memberFeedback && (
          <div className="p-3.5 bg-teal-50 border border-teal-200 rounded-xl text-xs text-teal-900">
            {memberFeedback}
          </div>
        )}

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
                  <th className="pb-2.5 font-medium text-right">Attendance & Invite</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.members.map((m) => {
                  const hasGoogleLogin = m.id === firm.ownerId || Boolean(m.inviteId);
                  return (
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
                      <td className="py-3 text-right space-x-3 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => cycleAttendance(m)}
                          className="text-xs font-medium text-[#0D9488] hover:underline capitalize"
                        >
                          {(m.attendanceStatus || 'present').replace('_', ' ')}
                        </button>
                        {data.isFirmOwner && !hasGoogleLogin && (
                          <button
                            type="button"
                            onClick={async () => {
                              const invId = await createInvite({
                                inviteeEmail: m.email,
                                inviteeName: m.name,
                                role: m.role,
                                designation: m.designation,
                                department: m.department,
                                branch: m.branch,
                              });
                              setMemberFeedback(
                                `Invite generated for ${m.email}. Share link: ${window.location.origin}/?invite=${invId}`
                              );
                            }}
                            className="text-xs font-medium text-[#0B1F3A] hover:underline"
                          >
                            Invite Login
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        {/* Pending & Accepted Staff Invitations */}
        {data.isFirmOwner && pendingInvites.length > 0 && (
          <div className="bg-white border border-slate-200 rounded-xl p-6">
            <h3 className="text-sm font-semibold text-[#0B1F3A] mb-3">Team Google Sign-In Invitations ({pendingInvites.length})</h3>
            <div className="space-y-2">
              {pendingInvites.map((inv) => (
                <div
                  key={inv.id}
                  className="p-3 bg-slate-50 border border-slate-200 rounded-lg flex flex-wrap items-center justify-between gap-3 text-xs"
                >
                  <div>
                    <p className="font-medium text-slate-900">
                      {inv.inviteeName} ({inv.inviteeEmail})
                    </p>
                    <p className="text-slate-500 capitalize">
                      Role: {inv.role} · Status: <strong>{inv.status}</strong>
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    {inv.status === 'pending' && (
                      <>
                        <button
                          type="button"
                          onClick={() => copyInviteUrl(inv.id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 border border-slate-300 bg-white rounded text-slate-700 hover:bg-slate-100"
                        >
                          {copiedInviteId === inv.id ? (
                            <Check className="w-3 h-3 text-emerald-600" />
                          ) : (
                            <Copy className="w-3 h-3" />
                          )}
                          <span>{copiedInviteId === inv.id ? 'Copied' : 'Copy Link'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => revokeInvite(inv)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-red-700 hover:bg-red-50 rounded"
                        >
                          <XCircle className="w-3 h-3" />
                          <span>Revoke</span>
                        </button>
                      </>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {showAddMember && (
          <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
            <form
              onSubmit={handleAddMember}
              className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6 space-y-4"
            >
              <h3 className="text-lg font-bold text-[#0B1F3A]">Add / Invite Team Member</h3>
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
                placeholder="Google Workspace / Gmail Address"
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
              <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={memberForm.sendInvite}
                  onChange={(e) => setMemberForm({ ...memberForm, sendInvite: e.target.checked })}
                  className="accent-[#0D9488]"
                />
                <span>Generate Google Sign-In invite link for this staff member</span>
              </label>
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
                  {saving ? 'Saving...' : memberForm.sendInvite ? 'Create Invite Link' : 'Add to Roster'}
                </button>
              </div>
            </form>
          </div>
        )}
      </div>
    );
  }

  // Module B: Client CRM
  const clientInvites = data.invites.filter((i) => i.role === 'client');

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-[#0D9488]">Module B · Client Relationship Management</p>
          <h2 className="text-lg font-bold text-[#0B1F3A]">
            Client Master & KYC Register ({data.clients.length}
            {Number.isFinite(clientQuota.limit) ? `/${clientQuota.limit}` : ''})
          </h2>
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
                <th className="pb-2.5 font-medium text-right">Client Portal</th>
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
                filteredClients.map((c) => {
                  const pendingInvite = clientInvites.find((i) => i.clientId === c.id && i.status === 'pending');
                  return (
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
                      <td className="py-3 text-right text-xs whitespace-nowrap">
                        {c.clientUid ? (
                          <span className="font-medium text-emerald-700">Portal Linked</span>
                        ) : pendingInvite ? (
                          <button
                            type="button"
                            onClick={() => copyInviteUrl(pendingInvite.id)}
                            className="inline-flex items-center gap-1 font-medium text-[#0D9488] hover:underline"
                          >
                            <Copy className="w-3 h-3" />
                            <span>{copiedInviteId === pendingInvite.id ? 'Copied Link' : 'Copy Portal Link'}</span>
                          </button>
                        ) : data.isFirmOwner ? (
                          <button
                            type="button"
                            onClick={() => {
                              setInviteClientTarget(c);
                              setInviteClientEmail(c.email || '');
                            }}
                            className="inline-flex items-center gap-1 font-medium text-[#0B1F3A] hover:text-[#0D9488]"
                          >
                            <MailPlus className="w-3.5 h-3.5" />
                            <span>Invite Portal</span>
                          </button>
                        ) : (
                          <span className="text-slate-400">{c.status}</span>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {inviteClientTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <form
            onSubmit={handleSendClientPortalInvite}
            className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6 space-y-4"
          >
            <h3 className="text-lg font-bold text-[#0B1F3A]">Invite Client to Branded Portal</h3>
            <p className="text-xs text-slate-600">
              Client: <strong>{inviteClientTarget.name}</strong>. When they sign in with this verified Google email, they will get isolated access to their own documents, tasks, and invoices.
            </p>
            <input
              type="email"
              required
              placeholder="Client Google Email Address"
              value={inviteClientEmail}
              onChange={(e) => setInviteClientEmail(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
            />
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setInviteClientTarget(null)}
                className="px-4 py-2 text-xs text-slate-600 hover:bg-slate-100 rounded-lg"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 bg-[#0D9488] text-white text-xs font-medium rounded-lg"
              >
                {saving ? 'Generating...' : 'Create Portal Invite'}
              </button>
            </div>
          </form>
        </div>
      )}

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

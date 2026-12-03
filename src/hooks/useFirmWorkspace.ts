import { collection, doc, onSnapshot, query, where } from 'firebase/firestore';
import { useEffect, useState } from 'react';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import type {
  AiAuditLog,
  AuditEngagement,
  AutomationRule,
  Client,
  DemoLead,
  DocumentRecord,
  Firm,
  FirmInvite,
  FirmMember,
  GstRecord,
  Invoice,
  LedgerVoucher,
  McaFiling,
  PayrollRun,
  Task,
  TaxReturn,
  UserProfile,
  UserRole,
} from '../types/ca360';

export interface WorkspaceDataState {
  firm: Firm | null;
  userProfile: UserProfile | null;
  userRole: UserRole;
  isFirmOwner: boolean;
  isClientUser: boolean;
  isStaffMember: boolean;
  members: FirmMember[];
  clients: Client[];
  tasks: Task[];
  gstRecords: GstRecord[];
  taxReturns: TaxReturn[];
  audits: AuditEngagement[];
  mcaFilings: McaFiling[];
  vouchers: LedgerVoucher[];
  payroll: PayrollRun[];
  documents: DocumentRecord[];
  invoices: Invoice[];
  aiLogs: AiAuditLog[];
  automationRules: AutomationRule[];
  invites: FirmInvite[];
  allFirms: Firm[];
  demoLeads: DemoLead[];
  loading: boolean;
}

export function useFirmWorkspace(
  currentUid: string | null,
  userProfile: UserProfile | null,
  firmId: string | null,
  isSuperAdmin: boolean
): WorkspaceDataState {
  const [firm, setFirm] = useState<Firm | null>(null);
  const [members, setMembers] = useState<FirmMember[]>([]);
  const [clients, setClients] = useState<Client[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [gstRecords, setGstRecords] = useState<GstRecord[]>([]);
  const [taxReturns, setTaxReturns] = useState<TaxReturn[]>([]);
  const [audits, setAudits] = useState<AuditEngagement[]>([]);
  const [mcaFilings, setMcaFilings] = useState<McaFiling[]>([]);
  const [vouchers, setVouchers] = useState<LedgerVoucher[]>([]);
  const [payroll, setPayroll] = useState<PayrollRun[]>([]);
  const [documents, setDocuments] = useState<DocumentRecord[]>([]);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [aiLogs, setAiLogs] = useState<AiAuditLog[]>([]);
  const [automationRules, setAutomationRules] = useState<AutomationRule[]>([]);
  const [invites, setInvites] = useState<FirmInvite[]>([]);
  const [allFirms, setAllFirms] = useState<Firm[]>([]);
  const [demoLeads, setDemoLeads] = useState<DemoLead[]>([]);
  const [loading, setLoading] = useState(true);

  const userRole: UserRole = isSuperAdmin
    ? 'super_admin'
    : userProfile?.role || 'partner';
  const isFirmOwner = Boolean(currentUid && firm?.ownerId === currentUid);
  const isClientUser = !isSuperAdmin && !isFirmOwner && userRole === 'client';
  const isStaffMember = !isSuperAdmin && !isFirmOwner && !isClientUser;

  useEffect(() => {
    if (!firmId || !currentUid) {
      setFirm(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    const firmPath = `firms/${firmId}`;
    const unsubFirm = onSnapshot(
      doc(db, 'firms', firmId),
      (snap) => {
        if (snap.exists()) {
          setFirm(snap.data() as Firm);
        } else {
          setFirm(null);
        }
        setLoading(false);
      },
      (err) => handleFirestoreError(err, OperationType.GET, firmPath)
    );

    return () => unsubFirm();
  }, [firmId, currentUid]);

  useEffect(() => {
    if (!firmId || !firm?.ownerId || !currentUid) {
      return;
    }

    const ownerId = firm.ownerId;
    const subColByField = <T,>(
      name: string,
      field: string,
      value: string,
      setter: React.Dispatch<React.SetStateAction<T[]>>
    ) => {
      const path = `firms/${firmId}/${name}`;
      const q = query(collection(db, 'firms', firmId, name), where(field, '==', value));
      return onSnapshot(
        q,
        (snap) => {
          setter(snap.docs.map((d) => d.data() as T));
        },
        (err) => handleFirestoreError(err, OperationType.LIST, path)
      );
    };

    const unsubs: Array<() => void> = [];

    if (isFirmOwner || isSuperAdmin) {
      unsubs.push(
        subColByField<FirmMember>('members', 'firmOwnerId', ownerId, setMembers),
        subColByField<Client>('clients', 'firmOwnerId', ownerId, setClients),
        subColByField<Task>('tasks', 'firmOwnerId', ownerId, setTasks),
        subColByField<GstRecord>('gstRecords', 'firmOwnerId', ownerId, setGstRecords),
        subColByField<TaxReturn>('taxReturns', 'firmOwnerId', ownerId, setTaxReturns),
        subColByField<AuditEngagement>('audits', 'firmOwnerId', ownerId, setAudits),
        subColByField<McaFiling>('mcaFilings', 'firmOwnerId', ownerId, setMcaFilings),
        subColByField<LedgerVoucher>('vouchers', 'firmOwnerId', ownerId, setVouchers),
        subColByField<PayrollRun>('payroll', 'firmOwnerId', ownerId, setPayroll),
        subColByField<DocumentRecord>('documents', 'firmOwnerId', ownerId, setDocuments),
        subColByField<Invoice>('invoices', 'firmOwnerId', ownerId, setInvoices),
        subColByField<AiAuditLog>('aiLogs', 'firmOwnerId', ownerId, setAiLogs),
        subColByField<AutomationRule>('automationRules', 'firmOwnerId', ownerId, setAutomationRules)
      );

      const qInvites = query(collection(db, 'invites'), where('firmOwnerId', '==', ownerId));
      unsubs.push(
        onSnapshot(
          qInvites,
          (snap) => setInvites(snap.docs.map((d) => d.data() as FirmInvite)),
          (err) => handleFirestoreError(err, OperationType.LIST, 'invites')
        )
      );
    } else if (isClientUser) {
      // Strictly client-scoped listeners obeying Firestore Pillar 8
      setMembers([]);
      setGstRecords([]);
      setTaxReturns([]);
      setAudits([]);
      setMcaFilings([]);
      setVouchers([]);
      setPayroll([]);
      setAiLogs([]);
      setAutomationRules([]);
      setInvites([]);
      unsubs.push(
        subColByField<Client>('clients', 'clientUid', currentUid, setClients),
        subColByField<Task>('tasks', 'clientUid', currentUid, setTasks),
        subColByField<DocumentRecord>('documents', 'clientUid', currentUid, setDocuments),
        subColByField<Invoice>('invoices', 'clientUid', currentUid, setInvoices)
      );
    } else {
      // Invited staff scoped listeners obeying Firestore Pillar 8
      setGstRecords([]);
      setTaxReturns([]);
      setAudits([]);
      setMcaFilings([]);
      setVouchers([]);
      setPayroll([]);
      setInvoices([]);
      setAutomationRules([]);
      setInvites([]);
      unsubs.push(
        subColByField<FirmMember>('members', 'id', currentUid, setMembers),
        subColByField<Client>('clients', 'assignedToUid', currentUid, setClients),
        subColByField<Task>('tasks', 'assignedToUid', currentUid, setTasks),
        subColByField<DocumentRecord>('documents', 'assignedToUid', currentUid, setDocuments),
        subColByField<AiAuditLog>('aiLogs', 'executedByUid', currentUid, setAiLogs)
      );
    }

    return () => {
      unsubs.forEach((u) => u());
    };
  }, [firmId, firm?.ownerId, currentUid, isFirmOwner, isSuperAdmin, isClientUser]);

  useEffect(() => {
    if (!isSuperAdmin) return;
    const unsubFirms = onSnapshot(
      collection(db, 'firms'),
      (snap) => setAllFirms(snap.docs.map((d) => d.data() as Firm)),
      (err) => handleFirestoreError(err, OperationType.LIST, 'firms')
    );
    const unsubLeads = onSnapshot(
      collection(db, 'demoLeads'),
      (snap) => setDemoLeads(snap.docs.map((d) => d.data() as DemoLead)),
      (err) => handleFirestoreError(err, OperationType.LIST, 'demoLeads')
    );
    return () => {
      unsubFirms();
      unsubLeads();
    };
  }, [isSuperAdmin]);

  return {
    firm,
    userProfile,
    userRole,
    isFirmOwner,
    isClientUser,
    isStaffMember,
    members,
    clients,
    tasks,
    gstRecords,
    taxReturns,
    audits,
    mcaFilings,
    vouchers,
    payroll,
    documents,
    invoices,
    aiLogs,
    automationRules,
    invites,
    allFirms,
    demoLeads,
    loading,
  };
}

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
  FirmMember,
  GstRecord,
  Invoice,
  LedgerVoucher,
  McaFiling,
  PayrollRun,
  Task,
  TaxReturn,
} from '../types/ca360';

export interface WorkspaceDataState {
  firm: Firm | null;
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
  allFirms: Firm[];
  demoLeads: DemoLead[];
  loading: boolean;
}

export function useFirmWorkspace(firmId: string | null, isSuperAdmin: boolean): WorkspaceDataState {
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
  const [allFirms, setAllFirms] = useState<Firm[]>([]);
  const [demoLeads, setDemoLeads] = useState<DemoLead[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!firmId) {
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
  }, [firmId]);

  useEffect(() => {
    if (!firmId || !firm?.ownerId) return;

    const ownerId = firm.ownerId;
    const subCol = <T,>(
      name: string,
      setter: React.Dispatch<React.SetStateAction<T[]>>
    ) => {
      const path = `firms/${firmId}/${name}`;
      const q = query(collection(db, 'firms', firmId, name), where('firmOwnerId', '==', ownerId));
      return onSnapshot(
        q,
        (snap) => {
          setter(snap.docs.map((d) => d.data() as T));
        },
        (err) => handleFirestoreError(err, OperationType.LIST, path)
      );
    };

    const unsubs = [
      subCol<FirmMember>('members', setMembers),
      subCol<Client>('clients', setClients),
      subCol<Task>('tasks', setTasks),
      subCol<GstRecord>('gstRecords', setGstRecords),
      subCol<TaxReturn>('taxReturns', setTaxReturns),
      subCol<AuditEngagement>('audits', setAudits),
      subCol<McaFiling>('mcaFilings', setMcaFilings),
      subCol<LedgerVoucher>('vouchers', setVouchers),
      subCol<PayrollRun>('payroll', setPayroll),
      subCol<DocumentRecord>('documents', setDocuments),
      subCol<Invoice>('invoices', setInvoices),
      subCol<AiAuditLog>('aiLogs', setAiLogs),
      subCol<AutomationRule>('automationRules', setAutomationRules),
    ];

    return () => {
      unsubs.forEach((u) => u());
    };
  }, [firmId, firm?.ownerId]);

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
    allFirms,
    demoLeads,
    loading,
  };
}

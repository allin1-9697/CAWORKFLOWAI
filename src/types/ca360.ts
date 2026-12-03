export type UserRole = 'partner' | 'manager' | 'article' | 'staff' | 'client' | 'super_admin';

export type PublicPageId =
  | 'home'
  | 'about'
  | 'features'
  | 'ai-agents'
  | 'solutions-small'
  | 'solutions-large'
  | 'solutions-individual'
  | 'solutions-corporate'
  | 'pricing'
  | 'demo'
  | 'contact'
  | 'blog'
  | 'faqs'
  | 'privacy'
  | 'terms'
  | 'security'
  | 'auth';

export type WorkspaceModuleId =
  | 'overview'
  | 'firm'
  | 'crm'
  | 'gst'
  | 'income-tax'
  | 'audit'
  | 'mca'
  | 'accounting'
  | 'payroll'
  | 'documents'
  | 'tasks'
  | 'billing'
  | 'ai-agents'
  | 'automation'
  | 'client-portal'
  | 'super-admin';

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  firmId?: string;
  role: UserRole;
  clientId?: string;
  branchName?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Firm {
  id: string;
  ownerId: string;
  name: string;
  icaiFrn?: string;
  pan?: string;
  gstin?: string;
  city?: string;
  state?: string;
  plan: 'trial' | 'starter' | 'professional' | 'enterprise';
  billingCycle?: 'monthly' | 'annual';
  subscriptionStatus: 'active' | 'trialing' | 'past_due' | 'cancelled';
  branches?: string[];
  trialEndsAtMs?: number;
  requestedPlan?: 'trial' | 'starter' | 'professional' | 'enterprise';
  planNote?: string;
  aiRunsUsed?: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface FirmMember {
  id: string;
  firmId: string;
  firmOwnerId: string;
  name: string;
  email: string;
  designation?: string;
  department?: string;
  role: 'partner' | 'manager' | 'article' | 'staff';
  branch?: string;
  attendanceStatus?: 'present' | 'on_leave' | 'remote' | 'audit_site';
  activeTasksCount?: number;
  inviteId?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Client {
  id: string;
  firmId: string;
  firmOwnerId: string;
  assignedToUid?: string;
  clientUid?: string;
  name: string;
  entityType: 'Individual' | 'Proprietorship' | 'Partnership' | 'LLP' | 'Private Limited' | 'Public Limited' | 'Trust';
  pan: string;
  tan?: string;
  gstin?: string;
  cin?: string;
  email?: string;
  phone?: string;
  groupName?: string;
  riskLevel: 'Low' | 'Medium' | 'High';
  kycStatus: 'Verified' | 'Pending' | 'Incomplete';
  status: 'Active' | 'Inactive' | 'Onboarding';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Task {
  id: string;
  firmId: string;
  firmOwnerId: string;
  assignedToUid?: string;
  clientUid?: string;
  clientId?: string;
  clientName?: string;
  title: string;
  module: 'GST' | 'Income Tax' | 'Audit' | 'MCA' | 'Accounting' | 'Payroll' | 'General';
  dueDate: string;
  priority: 'Low' | 'Medium' | 'High' | 'Critical';
  status: 'Pending' | 'In Progress' | 'Under Review' | 'Completed' | 'Overdue';
  assigneeName?: string;
  financialYear?: string;
  recurrence?: 'None' | 'Monthly' | 'Quarterly' | 'Annually';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface GstRecord {
  id: string;
  firmId: string;
  firmOwnerId: string;
  clientId?: string;
  clientName: string;
  gstin: string;
  returnType: 'GSTR-1' | 'GSTR-3B' | 'GSTR-9' | 'GSTR-9C' | 'ITC-Recon' | 'Notice';
  period: string;
  status: 'Data Pending' | 'Reconciled' | 'Prepared' | 'Approved' | 'Filed';
  outputTax?: number;
  itcClaimed?: number;
  itcMismatch?: number;
  notes?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface TaxReturn {
  id: string;
  firmId: string;
  firmOwnerId: string;
  clientId?: string;
  clientName: string;
  pan: string;
  assessmentYear: string;
  itrForm: 'ITR-1' | 'ITR-2' | 'ITR-3' | 'ITR-4' | 'ITR-5' | 'ITR-6' | 'ITR-7' | 'Form 3CD' | 'TDS 26Q';
  regime: 'New Regime (115BAC)' | 'Old Regime' | 'Corporate';
  grossIncome?: number;
  deductions?: number;
  taxPayable?: number;
  tdsCredit?: number;
  status: 'AIS Pending' | 'Computation Draft' | 'Partner Review' | 'Approved' | 'Filed';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AuditEngagement {
  id: string;
  firmId: string;
  firmOwnerId: string;
  clientName: string;
  auditType: 'Statutory Audit' | 'Internal Audit' | 'Tax Audit' | 'Concurrent Audit' | 'Bank Audit' | 'Inventory Audit';
  financialYear: string;
  leadPartner?: string;
  riskRating?: 'Low' | 'Moderate' | 'Elevated' | 'High';
  checklistTotal?: number;
  checklistDone?: number;
  observationsCount?: number;
  status: 'Planning' | 'Fieldwork' | 'Evidence Review' | 'Draft Report' | 'Signed';
  summary?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface McaFiling {
  id: string;
  firmId: string;
  firmOwnerId: string;
  companyName: string;
  cinOrLlpin: string;
  formCode: string;
  directorName?: string;
  din?: string;
  dscExpiry?: string;
  dueDate?: string;
  status: 'Pending' | 'Board Approved' | 'Prepared' | 'Filed';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface LedgerVoucher {
  id: string;
  firmId: string;
  firmOwnerId: string;
  clientName: string;
  voucherType: 'Sales' | 'Purchase' | 'Journal' | 'Payment' | 'Receipt' | 'Contra';
  date: string;
  debitLedger: string;
  creditLedger: string;
  amount: number;
  narration?: string;
  reconciled?: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PayrollRun {
  id: string;
  firmId: string;
  firmOwnerId: string;
  clientName?: string;
  employeeName: string;
  month: string;
  grossSalary: number;
  pfContribution?: number;
  esiContribution?: number;
  tdsDeducted?: number;
  netPay: number;
  status: 'Draft' | 'Processed' | 'Paid' | 'Form 16 Issued';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface DocumentRecord {
  id: string;
  firmId: string;
  firmOwnerId: string;
  assignedToUid?: string;
  clientUid?: string;
  clientId?: string;
  clientName: string;
  fileName: string;
  fileType?: string;
  category:
    | 'GST Invoice'
    | 'Bank Statement'
    | 'Form 26AS / AIS'
    | 'PAN / KYC'
    | 'Balance Sheet'
    | 'MCA / Secretarial'
    | 'Salary / TDS'
    | 'Other';
  financialYear: string;
  partyName?: string;
  pan?: string;
  gstin?: string;
  documentNumber?: string;
  documentDate?: string;
  taxableAmountInr?: number;
  taxAmountInr?: number;
  totalAmountInr?: number;
  confidenceScore?: number;
  flagReasons?: string[];
  extractedSummary?: string;
  verificationStatus: 'Pending Review' | 'Verified' | 'Flagged';
  version?: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Invoice {
  id: string;
  firmId: string;
  firmOwnerId: string;
  clientUid?: string;
  invoiceNumber: string;
  clientName: string;
  service: string;
  baseAmount?: number;
  gstAmount?: number;
  totalAmount: number;
  dueDate?: string;
  status: 'Draft' | 'Sent' | 'Paid' | 'Overdue' | 'Credit Note';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AiAuditLog {
  id: string;
  firmId: string;
  firmOwnerId: string;
  agentId: string;
  agentName: string;
  prompt?: string;
  summary?: string;
  requiresApproval?: boolean;
  approvalStatus: 'Not Required' | 'Pending Approval' | 'Approved' | 'Rejected';
  executedByUid: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AutomationRule {
  id: string;
  firmId: string;
  firmOwnerId: string;
  name: string;
  trigger: string;
  channel: 'In-App' | 'Email (Authorized)' | 'WhatsApp (Provider)';
  cadence?: 'Daily' | 'Weekly' | 'Monthly' | 'On Deadline';
  enabled: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface DemoLead {
  id: string;
  name: string;
  email: string;
  firmName: string;
  firmSize?: string;
  message?: string;
  createdAt?: unknown;
}

export interface FirmInvite {
  id: string;
  firmId: string;
  firmOwnerId: string;
  firmName: string;
  inviteeEmail: string;
  inviteeName: string;
  role: 'partner' | 'manager' | 'article' | 'staff' | 'client';
  clientId?: string;
  clientName?: string;
  designation?: string;
  department?: string;
  branch?: string;
  status: 'pending' | 'accepted' | 'revoked';
  acceptedByUid?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AgentMeta {
  id: string;
  name: string;
  roleTitle: string;
  domain: string;
  requiresApprovalByDefault: boolean;
  useSearchGrounding: boolean;
  permissions: string[];
}

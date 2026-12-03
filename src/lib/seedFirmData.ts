import { doc, serverTimestamp, writeBatch } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import { makeSafeId } from './validators';

/**
 * Populates a newly registered CA firm workspace with clearly synthetic Indian
 * practice records (synthetic PANs/GSTINs/CINs) so all modules start with realistic,
 * interactive Firestore data.
 */
export async function seedSyntheticFirmWorkspace(firmId: string, ownerUid: string, ownerName: string, ownerEmail: string): Promise<void> {
  const batch = writeBatch(db);
  const now = serverTimestamp();

  // 1. Seed Firm Members (including owner)
  const members = [
    {
      id: ownerUid,
      name: ownerName,
      email: ownerEmail,
      designation: 'Managing Partner (FCA)',
      department: 'Direct Tax & Advisory',
      role: 'partner',
      branch: 'Mumbai HQ',
      attendanceStatus: 'present',
      activeTasksCount: 4,
    },
    {
      id: makeSafeId('mem'),
      name: 'CA Ananya Deshmukh',
      email: 'ananya.demo@ca360firm.in',
      designation: 'Senior Partner (DISA)',
      department: 'Statutory Audit & Assurance',
      role: 'partner',
      branch: 'Pune Branch',
      attendanceStatus: 'present',
      activeTasksCount: 6,
    },
    {
      id: makeSafeId('mem'),
      name: 'Rohan Kulkarni',
      email: 'rohan.demo@ca360firm.in',
      designation: 'Tax Manager',
      department: 'GST & Indirect Tax',
      role: 'manager',
      branch: 'Mumbai HQ',
      attendanceStatus: 'remote',
      activeTasksCount: 9,
    },
    {
      id: makeSafeId('mem'),
      name: 'Meera Nair',
      email: 'meera.demo@ca360firm.in',
      designation: 'Article Assistant (Final)',
      department: 'Audit & ROC',
      role: 'article',
      branch: 'Mumbai HQ',
      attendanceStatus: 'audit_site',
      activeTasksCount: 7,
    },
  ];

  for (const m of members) {
    batch.set(doc(db, 'firms', firmId, 'members', m.id), {
      ...m,
      firmId,
      firmOwnerId: ownerUid,
      createdAt: now,
      updatedAt: now,
    });
  }

  // 2. Seed Synthetic Clients
  const clients = [
    {
      id: makeSafeId('cli'),
      name: 'Sahyadri Precision Components Pvt Ltd',
      entityType: 'Private Limited',
      pan: 'AABCS1429B',
      tan: 'MUMS10492C',
      gstin: '27AABCS1429B1Z5',
      cin: 'U29100MH2018PTC312490',
      email: 'accounts@sahyadriprecision.example',
      phone: '+91 98200 11223',
      groupName: 'Manufacturing Group',
      riskLevel: 'Medium',
      kycStatus: 'Verified',
      status: 'Active',
    },
    {
      id: makeSafeId('cli'),
      name: 'Deccan Horizon Logistics LLP',
      entityType: 'LLP',
      pan: 'AABFD8821K',
      tan: 'PNED04912A',
      gstin: '27AABFD8821K1Z8',
      cin: 'AAK-8921',
      email: 'finance@deccanhorizon.example',
      phone: '+91 98230 44556',
      groupName: 'Logistics & Trade',
      riskLevel: 'Low',
      kycStatus: 'Verified',
      status: 'Active',
    },
    {
      id: makeSafeId('cli'),
      name: 'Kaveri MedTech Innovations Pvt Ltd',
      entityType: 'Private Limited',
      pan: 'AAECK5510Q',
      tan: 'BLRK19283D',
      gstin: '29AAECK5510Q1Z2',
      cin: 'U72900KA2021PTC148220',
      email: 'cfo@kaverimedtech.example',
      phone: '+91 99001 77889',
      groupName: 'Healthcare & SaaS',
      riskLevel: 'High',
      kycStatus: 'Pending',
      status: 'Active',
    },
    {
      id: makeSafeId('cli'),
      name: 'Dr. Vikramaditya Joshi',
      entityType: 'Individual',
      pan: 'ABCPJ7741M',
      email: 'v.joshi@clinic.example',
      phone: '+91 98111 22334',
      groupName: 'HNI & Professionals',
      riskLevel: 'Low',
      kycStatus: 'Verified',
      status: 'Active',
    },
  ];

  for (const c of clients) {
    batch.set(doc(db, 'firms', firmId, 'clients', c.id), {
      ...c,
      firmId,
      firmOwnerId: ownerUid,
      assignedToUid: ownerUid,
      createdAt: now,
      updatedAt: now,
    });
  }

  // 3. Seed Tasks
  const tasks = [
    {
      id: makeSafeId('tsk'),
      clientId: clients[0].id,
      clientName: clients[0].name,
      title: 'GSTR-3B Monthly Return & 2B ITC Sign-Off',
      module: 'GST',
      dueDate: '2026-12-20',
      priority: 'Critical',
      status: 'Under Review',
      assigneeName: 'Rohan Kulkarni',
      financialYear: 'FY 2026-27',
      recurrence: 'Monthly',
    },
    {
      id: makeSafeId('tsk'),
      clientId: clients[2].id,
      clientName: clients[2].name,
      title: 'Advance Tax Q3 Computation (Sec 234C check)',
      module: 'Income Tax',
      dueDate: '2026-12-15',
      priority: 'High',
      status: 'In Progress',
      assigneeName: ownerName,
      financialYear: 'FY 2026-27',
      recurrence: 'Quarterly',
    },
    {
      id: makeSafeId('tsk'),
      clientId: clients[0].id,
      clientName: clients[0].name,
      title: 'Statutory Audit Inventory Verification & CARO Notes',
      module: 'Audit',
      dueDate: '2026-12-28',
      priority: 'High',
      status: 'Pending',
      assigneeName: 'Meera Nair',
      financialYear: 'FY 2025-26',
      recurrence: 'Annually',
    },
    {
      id: makeSafeId('tsk'),
      clientId: clients[1].id,
      clientName: clients[1].name,
      title: 'MCA Form 8 Statement of Account & Solvency',
      module: 'MCA',
      dueDate: '2026-12-10',
      priority: 'Medium',
      status: 'Overdue',
      assigneeName: 'CA Ananya Deshmukh',
      financialYear: 'FY 2025-26',
      recurrence: 'Annually',
    },
  ];

  for (const t of tasks) {
    batch.set(doc(db, 'firms', firmId, 'tasks', t.id), {
      ...t,
      firmId,
      firmOwnerId: ownerUid,
      assignedToUid: ownerUid,
      createdAt: now,
      updatedAt: now,
    });
  }

  // 4. Seed GST Records
  const gstRecords = [
    {
      id: makeSafeId('gst'),
      clientId: clients[0].id,
      clientName: clients[0].name,
      gstin: clients[0].gstin || '27AABCS1429B1Z5',
      returnType: 'GSTR-3B',
      period: 'Nov 2026',
      status: 'Reconciled',
      outputTax: 482000,
      itcClaimed: 341500,
      itcMismatch: 18400,
      notes: '2 supplier invoices missing in GSTR-2B; vendor reminder drafted.',
    },
    {
      id: makeSafeId('gst'),
      clientId: clients[1].id,
      clientName: clients[1].name,
      gstin: clients[1].gstin || '27AABFD8821K1Z8',
      returnType: 'GSTR-1',
      period: 'Nov 2026',
      status: 'Approved',
      outputTax: 215000,
      itcClaimed: 0,
      itcMismatch: 0,
      notes: 'B2B e-invoices matched with IRN log.',
    },
    {
      id: makeSafeId('gst'),
      clientId: clients[2].id,
      clientName: clients[2].name,
      gstin: clients[2].gstin || '29AAECK5510Q1Z2',
      returnType: 'Notice',
      period: 'FY 2024-25',
      status: 'Prepared',
      outputTax: 0,
      itcClaimed: 125000,
      itcMismatch: 42000,
      notes: 'ASMT-10 reply drafted for Rule 36(4) reconciliation variance.',
    },
  ];

  for (const g of gstRecords) {
    batch.set(doc(db, 'firms', firmId, 'gstRecords', g.id), {
      ...g,
      firmId,
      firmOwnerId: ownerUid,
      createdAt: now,
      updatedAt: now,
    });
  }

  // 5. Seed Income Tax Returns
  const taxReturns = [
    {
      id: makeSafeId('itr'),
      clientId: clients[3].id,
      clientName: clients[3].name,
      pan: clients[3].pan,
      assessmentYear: 'AY 2026-27',
      itrForm: 'ITR-3',
      regime: 'New Regime (115BAC)',
      grossIncome: 4250000,
      deductions: 75000,
      taxPayable: 912600,
      tdsCredit: 640000,
      status: 'Partner Review',
    },
    {
      id: makeSafeId('itr'),
      clientId: clients[0].id,
      clientName: clients[0].name,
      pan: clients[0].pan,
      assessmentYear: 'AY 2026-27',
      itrForm: 'Form 3CD',
      regime: 'Corporate',
      grossIncome: 18500000,
      deductions: 0,
      taxPayable: 4656000,
      tdsCredit: 1920000,
      status: 'Computation Draft',
    },
  ];

  for (const r of taxReturns) {
    batch.set(doc(db, 'firms', firmId, 'taxReturns', r.id), {
      ...r,
      firmId,
      firmOwnerId: ownerUid,
      createdAt: now,
      updatedAt: now,
    });
  }

  // 6. Seed Audit Engagements
  const audits = [
    {
      id: makeSafeId('aud'),
      clientName: clients[0].name,
      auditType: 'Statutory Audit',
      financialYear: 'FY 2025-26',
      leadPartner: 'CA Ananya Deshmukh',
      riskRating: 'Moderate',
      checklistTotal: 42,
      checklistDone: 31,
      observationsCount: 3,
      status: 'Fieldwork',
      summary: 'Working papers verified for Fixed Assets, Inventory valuation (AS-2), and Trade Payables MSME ageing.',
    },
    {
      id: makeSafeId('aud'),
      clientName: clients[2].name,
      auditType: 'Internal Audit',
      financialYear: 'FY 2026-27',
      leadPartner: ownerName,
      riskRating: 'Elevated',
      checklistTotal: 28,
      checklistDone: 14,
      observationsCount: 5,
      status: 'Evidence Review',
      summary: 'Procure-to-pay control testing flagged 2 split-PO approvals above threshold.',
    },
  ];

  for (const a of audits) {
    batch.set(doc(db, 'firms', firmId, 'audits', a.id), {
      ...a,
      firmId,
      firmOwnerId: ownerUid,
      createdAt: now,
      updatedAt: now,
    });
  }

  // 7. Seed MCA Filings
  const mcaFilings = [
    {
      id: makeSafeId('mca'),
      companyName: clients[0].name,
      cinOrLlpin: clients[0].cin || 'U29100MH2018PTC312490',
      formCode: 'AOC-4 / MGT-7',
      directorName: 'Rajeshwar Kulkarni',
      din: '07812345',
      dscExpiry: '2027-04-18',
      dueDate: '2026-12-30',
      status: 'Board Approved',
    },
    {
      id: makeSafeId('mca'),
      companyName: clients[1].name,
      cinOrLlpin: clients[1].cin || 'AAK-8921',
      formCode: 'Form 8 (LLP)',
      directorName: 'Siddharth Deshpande',
      din: '08234119',
      dscExpiry: '2027-01-12',
      dueDate: '2026-12-10',
      status: 'Pending',
    },
  ];

  for (const m of mcaFilings) {
    batch.set(doc(db, 'firms', firmId, 'mcaFilings', m.id), {
      ...m,
      firmId,
      firmOwnerId: ownerUid,
      createdAt: now,
      updatedAt: now,
    });
  }

  // 8. Seed Ledger Vouchers
  const vouchers = [
    {
      id: makeSafeId('vch'),
      clientName: clients[0].name,
      voucherType: 'Sales',
      date: '2026-11-28',
      debitLedger: 'Trade Receivables',
      creditLedger: 'Domestic Sales (18%)',
      amount: 649000,
      narration: 'Invoice #SPC/26-27/118 CNC Assemblies',
      reconciled: true,
    },
    {
      id: makeSafeId('vch'),
      clientName: clients[0].name,
      voucherType: 'Purchase',
      date: '2026-11-29',
      debitLedger: 'Raw Material Steel',
      creditLedger: 'Apex Alloys Pvt Ltd',
      amount: 284000,
      narration: 'GRN-442 Steel Alloy Rods',
      reconciled: false,
    },
    {
      id: makeSafeId('vch'),
      clientName: clients[1].name,
      voucherType: 'Payment',
      date: '2026-11-30',
      debitLedger: 'Office Lease Rent',
      creditLedger: 'HDFC Current A/c',
      amount: 95000,
      narration: 'November Warehouse Lease (TDS 194I deducted)',
      reconciled: true,
    },
  ];

  for (const v of vouchers) {
    batch.set(doc(db, 'firms', firmId, 'vouchers', v.id), {
      ...v,
      firmId,
      firmOwnerId: ownerUid,
      createdAt: now,
      updatedAt: now,
    });
  }

  // 9. Seed Payroll Runs
  const payrollRuns = [
    {
      id: makeSafeId('pay'),
      clientName: clients[0].name,
      employeeName: 'Prakash Sharma (Plant Head)',
      month: 'Nov 2026',
      grossSalary: 145000,
      pfContribution: 1800,
      esiContribution: 0,
      tdsDeducted: 16200,
      netPay: 127000,
      status: 'Processed',
    },
    {
      id: makeSafeId('pay'),
      clientName: clients[2].name,
      employeeName: 'Neha Verma (Biomedical Lead)',
      month: 'Nov 2026',
      grossSalary: 118000,
      pfContribution: 1800,
      esiContribution: 0,
      tdsDeducted: 9500,
      netPay: 106700,
      status: 'Paid',
    },
  ];

  for (const p of payrollRuns) {
    batch.set(doc(db, 'firms', firmId, 'payroll', p.id), {
      ...p,
      firmId,
      firmOwnerId: ownerUid,
      createdAt: now,
      updatedAt: now,
    });
  }

  // 10. Seed Intelligent Documents
  const docs = [
    {
      id: makeSafeId('doc'),
      clientId: clients[0].id,
      clientName: clients[0].name,
      fileName: 'Purchase_Invoice_Apex_Alloys_Nov2026.pdf',
      fileType: 'application/pdf',
      category: 'GST Invoice',
      financialYear: 'FY 2026-27',
      partyName: 'Apex Alloys Pvt Ltd',
      gstin: '27AAACA8910L1Z1',
      documentNumber: 'INV/26-27/442',
      documentDate: '2026-11-29',
      taxableAmountInr: 240678,
      taxAmountInr: 43322,
      totalAmountInr: 284000,
      confidenceScore: 68,
      flagReasons: [
        'Low OCR confidence (68% < 75% threshold)',
        'Supplier invoice amount requires GSTR-2B cross-verification',
      ],
      extractedSummary: 'Supplier GSTIN 27AAACA8910L1Z1 | Taxable INR 2,40,678 | IGST INR 43,322 | HSN 7228',
      verificationStatus: 'Flagged',
      version: 1,
    },
    {
      id: makeSafeId('doc'),
      clientId: clients[3].id,
      clientName: clients[3].name,
      fileName: 'Form_26AS_AIS_ABCPJ7741M_AY2627.pdf',
      fileType: 'application/pdf',
      category: 'Form 26AS / AIS',
      financialYear: 'FY 2025-26',
      partyName: 'Dr. Vikramaditya Joshi',
      pan: 'ABCPJ7741M',
      documentNumber: 'AIS-2627-7741',
      documentDate: '2026-07-15',
      taxableAmountInr: 4250000,
      taxAmountInr: 640000,
      totalAmountInr: 4250000,
      confidenceScore: 96,
      flagReasons: [],
      extractedSummary: 'Professional Receipts Sec 194J: INR 42,50,000 | Total TDS Credit: INR 6,40,000',
      verificationStatus: 'Verified',
      version: 2,
    },
  ];

  for (const d of docs) {
    batch.set(doc(db, 'firms', firmId, 'documents', d.id), {
      ...d,
      firmId,
      firmOwnerId: ownerUid,
      createdAt: now,
      updatedAt: now,
    });
  }

  // 11. Seed Invoices
  const invoices = [
    {
      id: makeSafeId('inv'),
      invoiceNumber: 'CA360/26-27/0104',
      clientName: clients[0].name,
      service: 'Monthly GST Retainer & Statutory Audit Advance',
      baseAmount: 65000,
      gstAmount: 11700,
      totalAmount: 76700,
      dueDate: '2026-12-18',
      status: 'Sent',
    },
    {
      id: makeSafeId('inv'),
      invoiceNumber: 'CA360/26-27/0105',
      clientName: clients[1].name,
      service: 'LLP Annual ROC & Tax Computation',
      baseAmount: 35000,
      gstAmount: 6300,
      totalAmount: 41300,
      dueDate: '2026-12-01',
      status: 'Overdue',
    },
    {
      id: makeSafeId('inv'),
      invoiceNumber: 'CA360/26-27/0101',
      clientName: clients[3].name,
      service: 'ITR-3 Preparation & Capital Gains Advisory',
      baseAmount: 22000,
      gstAmount: 3960,
      totalAmount: 25960,
      dueDate: '2026-11-25',
      status: 'Paid',
    },
  ];

  for (const inv of invoices) {
    batch.set(doc(db, 'firms', firmId, 'invoices', inv.id), {
      ...inv,
      firmId,
      firmOwnerId: ownerUid,
      createdAt: now,
      updatedAt: now,
    });
  }

  // 12. Seed Automation Rules
  const rules = [
    {
      id: makeSafeId('rul'),
      name: 'GSTR-1 & Invoice Upload Reminder (5th of every month)',
      trigger: '5 days before GSTR-1 statutory deadline',
      channel: 'Email (Authorized)',
      cadence: 'Monthly',
      enabled: true,
    },
    {
      id: makeSafeId('rul'),
      name: 'Overdue Statutory Task Escalation to Partner',
      trigger: 'Task past due date > 48 hours',
      channel: 'In-App',
      cadence: 'Daily',
      enabled: true,
    },
    {
      id: makeSafeId('rul'),
      name: 'Pending Fee Follow-up Reminder',
      trigger: 'Invoice overdue > 7 days',
      channel: 'WhatsApp (Provider)',
      cadence: 'Weekly',
      enabled: false,
    },
  ];

  for (const r of rules) {
    batch.set(doc(db, 'firms', firmId, 'automationRules', r.id), {
      ...r,
      firmId,
      firmOwnerId: ownerUid,
      createdAt: now,
      updatedAt: now,
    });
  }

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `firms/${firmId}/seed`);
  }
}

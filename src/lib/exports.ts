import { jsPDF } from 'jspdf';
import * as XLSX from 'xlsx';
import type { Client, Invoice, LedgerVoucher } from '../types/ca360';
import { GSTIN_REGEX, PAN_REGEX } from './validators';

export function formatInr(amount: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(amount || 0);
}

export function exportRowsToExcel(
  rows: Record<string, unknown>[],
  sheetName: string,
  fileName: string
): void {
  const worksheet = XLSX.utils.json_to_sheet(rows);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, sheetName.slice(0, 31));
  XLSX.writeFile(workbook, fileName.endsWith('.xlsx') ? fileName : `${fileName}.xlsx`);
}

export interface ParsedClientImport {
  valid: Array<Omit<Client, 'id' | 'firmId' | 'firmOwnerId' | 'createdAt' | 'updatedAt'>>;
  duplicates: string[];
  errors: string[];
}

export function parseClientsRows(
  rows: Record<string, unknown>[],
  existingPans: Set<string>
): ParsedClientImport {
  const valid: ParsedClientImport['valid'] = [];
  const duplicates: string[] = [];
  const errors: string[] = [];
  const seenInFile = new Set<string>();

  rows.forEach((row, index) => {
    const rowNum = index + 2;
    const name = String(row.Name || row.name || row['Client Name'] || '').trim();
    const pan = String(row.PAN || row.pan || '').trim().toUpperCase();
    const gstin = String(row.GSTIN || row.gstin || '').trim().toUpperCase();
    const entityTypeRaw = String(row.EntityType || row.entityType || row['Entity Type'] || 'Private Limited').trim();
    const email = String(row.Email || row.email || '').trim();
    const phone = String(row.Phone || row.phone || '').trim();

    if (!name || !pan) {
      errors.push(`Row ${rowNum}: Missing required Name or PAN.`);
      return;
    }
    if (!PAN_REGEX.test(pan)) {
      errors.push(`Row ${rowNum}: Invalid PAN format "${pan}" (expected e.g. AABCS1429B).`);
      return;
    }
    if (gstin && !GSTIN_REGEX.test(gstin)) {
      errors.push(`Row ${rowNum}: Invalid GSTIN "${gstin}".`);
      return;
    }
    if (existingPans.has(pan) || seenInFile.has(pan)) {
      duplicates.push(`${name} (${pan})`);
      return;
    }

    seenInFile.add(pan);
    const allowedTypes = [
      'Individual',
      'Proprietorship',
      'Partnership',
      'LLP',
      'Private Limited',
      'Public Limited',
      'Trust',
    ] as const;
    const entityType = allowedTypes.includes(entityTypeRaw as (typeof allowedTypes)[number])
      ? (entityTypeRaw as Client['entityType'])
      : 'Private Limited';

    valid.push({
      name: name.slice(0, 160),
      entityType,
      pan,
      ...(gstin ? { gstin } : {}),
      ...(email ? { email: email.slice(0, 254) } : {}),
      ...(phone ? { phone: phone.slice(0, 20) } : {}),
      riskLevel: 'Low',
      kycStatus: 'Pending',
      status: 'Active',
    });
  });

  return { valid, duplicates, errors };
}

export async function parseClientsSpreadsheet(
  file: File,
  existingPans: Set<string>
): Promise<ParsedClientImport> {
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: 'array' });
  const firstSheet = workbook.Sheets[workbook.SheetNames[0]];
  const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(firstSheet, { defval: '' });
  return parseClientsRows(rows, existingPans);
}

export interface GstInvoiceRow {
  invoiceNo: string;
  gstin: string;
  supplier: string;
  taxableValue: number;
  taxAmount: number;
}

function toNum(v: unknown): number {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  const cleaned = String(v ?? '').replace(/[,₹\s]/g, '');
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : 0;
}

export function normalizeGstInvoiceObjects(input: unknown): GstInvoiceRow[] {
  // Handle official GSTN GSTR-2B JSON format (data.docdata.b2b or b2b)
  if (input && typeof input === 'object' && !Array.isArray(input)) {
    const obj = input as Record<string, unknown>;
    const docdata = (obj.data && typeof obj.data === 'object' ? (obj.data as Record<string, unknown>).docdata : obj.docdata) as Record<string, unknown> | undefined;
    const b2b = (docdata?.b2b || obj.b2b) as Array<Record<string, unknown>> | undefined;
    if (Array.isArray(b2b)) {
      const flat: GstInvoiceRow[] = [];
      for (const sup of b2b) {
        const ctin = String(sup.ctin || sup.gstin || '').trim().toUpperCase();
        const supplier = String(sup.trdnm || sup.supplier || ctin || 'Supplier').trim();
        const invList = Array.isArray(sup.inv) ? (sup.inv as Array<Record<string, unknown>>) : [];
        for (const inv of invList) {
          const items = Array.isArray(inv.items) ? (inv.items as Array<Record<string, unknown>>) : [];
          const itemTax = items.reduce(
            (s, it) => s + toNum(it.igst) + toNum(it.cgst) + toNum(it.sgst) + toNum(it.cess),
            0
          );
          const itemTxval = items.reduce((s, it) => s + toNum(it.txval), 0);
          const taxAmount = toNum(inv.igst) + toNum(inv.cgst) + toNum(inv.sgst) + toNum(inv.taxAmount) || itemTax;
          const taxableValue = toNum(inv.txval) || toNum(inv.val) - taxAmount || itemTxval;
          const invoiceNo = String(inv.inum || inv.invoiceNo || '').trim();
          if (invoiceNo && ctin) {
            flat.push({
              invoiceNo,
              gstin: ctin,
              supplier,
              taxableValue: Math.max(0, Number(taxableValue.toFixed(2))),
              taxAmount: Math.max(0, Number(taxAmount.toFixed(2))),
            });
          }
        }
      }
      if (flat.length > 0) return flat;
    }
  }

  if (!Array.isArray(input)) return [];

  const result: GstInvoiceRow[] = [];
  for (const raw of input) {
    if (!raw || typeof raw !== 'object') continue;
    const r = raw as Record<string, unknown>;
    const invoiceNo = String(
      r.invoiceNo ?? r['Invoice No'] ?? r['Invoice Number'] ?? r.inum ?? r['Document Number'] ?? r['Inv No'] ?? ''
    ).trim();
    const gstin = String(
      r.gstin ?? r.GSTIN ?? r['Supplier GSTIN'] ?? r['GSTIN of supplier'] ?? r.ctin ?? ''
    )
      .trim()
      .toUpperCase();
    const supplier = String(
      r.supplier ?? r.Supplier ?? r['Party Name'] ?? r['Trade Name'] ?? r.trdnm ?? r.Vendor ?? gstin ?? 'Supplier'
    ).trim();
    const taxableValue = toNum(
      r.taxableValue ?? r['Taxable Value'] ?? r['Taxable Amount'] ?? r.txval ?? r.Taxable
    );
    const directTax = toNum(r.taxAmount ?? r['Tax Amount'] ?? r['Total Tax'] ?? r.Tax);
    const splitTax =
      toNum(r.IGST ?? r.igst ?? r.iamt) +
      toNum(r.CGST ?? r.cgst ?? r.camt) +
      toNum(r.SGST ?? r.sgst ?? r.samt);
    const taxAmount = directTax > 0 ? directTax : splitTax;

    if (invoiceNo && gstin) {
      result.push({
        invoiceNo,
        gstin,
        supplier: supplier || 'Supplier',
        taxableValue: Math.max(0, Number(taxableValue.toFixed(2))),
        taxAmount: Math.max(0, Number(taxAmount.toFixed(2))),
      });
    }
  }
  return result;
}

export async function parseGstInvoicesFile(file: File): Promise<GstInvoiceRow[]> {
  if (file.name.toLowerCase().endsWith('.json')) {
    const text = await file.text();
    const parsed = JSON.parse(text) as unknown;
    return normalizeGstInvoiceObjects(parsed);
  }
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: 'array' });
  const firstSheet = workbook.Sheets[workbook.SheetNames[0]];
  const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(firstSheet, { defval: '' });
  return normalizeGstInvoiceObjects(rows);
}

export function downloadInvoicePdf(firmName: string, invoice: Invoice): void {
  const doc = new jsPDF();
  doc.setFillColor(11, 31, 58);
  doc.rect(0, 0, 210, 32, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(18);
  doc.text(firmName, 16, 16);
  doc.setFontSize(10);
  doc.text('TAX INVOICE · CHARTERED ACCOUNTANTS', 16, 24);

  doc.setTextColor(15, 23, 42);
  doc.setFontSize(12);
  doc.text(`Invoice Number: ${invoice.invoiceNumber}`, 16, 48);
  doc.text(`Status: ${invoice.status}`, 150, 48);
  doc.text(`Billed To: ${invoice.clientName}`, 16, 58);
  doc.text(`Due Date: ${invoice.dueDate || 'On Receipt'}`, 16, 66);

  doc.setDrawColor(203, 213, 225);
  doc.line(16, 76, 194, 76);
  doc.setFontSize(11);
  doc.text('Professional Service Description', 16, 86);
  doc.text('Amount (INR)', 155, 86);
  doc.line(16, 90, 194, 90);

  const base = invoice.baseAmount ?? Math.round(invoice.totalAmount / 1.18);
  const gst = invoice.gstAmount ?? invoice.totalAmount - base;

  doc.text(invoice.service, 16, 102);
  doc.text(`Rs. ${base.toLocaleString('en-IN')}`, 155, 102);
  doc.text('IGST / CGST+SGST (18%)', 16, 114);
  doc.text(`Rs. ${gst.toLocaleString('en-IN')}`, 155, 114);

  doc.line(16, 124, 194, 124);
  doc.setFontSize(13);
  doc.text('Total Payable', 16, 134);
  doc.text(`Rs. ${invoice.totalAmount.toLocaleString('en-IN')}`, 155, 134);

  doc.setFontSize(9);
  doc.setTextColor(100, 116, 139);
  doc.text('Generated by CA360 AI Practice Billing', 16, 275);
  doc.save(`${invoice.invoiceNumber}.pdf`);
}

export function downloadTrialBalancePdf(firmName: string, vouchers: LedgerVoucher[]): void {
  const doc = new jsPDF();
  doc.setFontSize(16);
  doc.setTextColor(11, 31, 58);
  doc.text(`${firmName} — Trial Balance Summary`, 16, 20);
  doc.setFontSize(10);
  doc.setTextColor(71, 85, 105);
  doc.text(`Generated: ${new Date().toLocaleDateString('en-IN')} | Entries: ${vouchers.length}`, 16, 28);

  let y = 42;
  doc.setTextColor(15, 23, 42);
  doc.text('Date', 16, y);
  doc.text('Client / Ledger', 42, y);
  doc.text('Debit -> Credit', 100, y);
  doc.text('Amount (INR)', 162, y);
  doc.line(16, y + 3, 194, y + 3);
  y += 10;

  vouchers.slice(0, 32).forEach((v) => {
    doc.text(v.date.slice(0, 12), 16, y);
    doc.text(v.clientName.slice(0, 24), 42, y);
    doc.text(`${v.debitLedger.slice(0, 14)} / ${v.creditLedger.slice(0, 14)}`, 100, y);
    doc.text(v.amount.toLocaleString('en-IN'), 162, y);
    y += 7;
  });

  doc.save('CA360_Trial_Balance.pdf');
}

# CA360 AI — Project Engineering & Agent Governance

## 1. Platform Identity
CA360 AI is a multi-tenant SaaS operating system built for Chartered Accountant firms across India. All features align with Indian statutory workflows (GST, Income Tax Act 1961 / New & Old Regimes, Companies Act 2013 / MCA ROC, ICAI Auditing Standards, and DPDPA 2023 data protection principles).

## 2. Engineering Standards
- **Frontend**: React 19 + TypeScript + Tailwind CSS v4 + Motion + Lucide icons.
- **Backend**: Node.js + Express (`server.ts`) serving Vite in development and static `dist/` in production on port 3000.
- **Database & Auth**: Firebase Authentication (Google Sign-In) + Cloud Firestore with strict tenant isolation (`firmId` scoping) and hardened `firestore.rules`.
- **AI Engine**: Server-side `@google/genai` SDK (`gemini-4-hydrogen`, `gemini-4-neon` only when user selects paid key) accessed strictly through authenticated `/api/ai/*` endpoints.
- **Exports & Imports**: Real `.xlsx` / `.csv` client import & ledger export via `xlsx`, and formatted PDF computation/invoice generation via `jspdf`.

## 3. Mandatory Security & Compliance Boundaries
1. **Zero Secret Exposure**: `GEMINI_API_KEY` and server config live strictly in server-side `process.env`. Never imported in `src/`.
2. **Tenant Isolation**: Every firm record lives under `/firms/{firmId}/...` and carries `firmId`, `firmOwnerId`, and `createdByUid`. Cross-firm reads/writes are denied at Firestore rule level and verified on Express routes.
3. **Human-in-the-Loop Governance**: AI agents NEVER auto-file GST/ITR returns, auto-sign audit reports, or transfer funds. All AI outputs requiring action enter an explicit Human Approval Queue.
4. **No Fabricated Government Integration**: GST portal / Income Tax e-filing / MCA submissions are tracked as internal practice workflows unless connected via authorized GSP/API credentials.
5. **Synthetic Data Only**: All sample/seeded PAN, TAN, GSTIN, CIN, and financial records use clearly synthetic patterns (e.g., `27AABCS1429B1Z5` test structure).

## 4. Agent Roster (12 Specialized Agents)
1. Chief AI Manager (Orchestrator & Router)
2. GST AI Agent (GSTR-1/3B/2B Reconciliation & Notice Drafting)
3. Income Tax AI Agent (Old vs New Regime Computation, 26AS/AIS Analysis)
4. Audit AI Agent (Statutory/Tax Audit Checklists, Risk & Working Papers)
5. Accounting AI Agent (Voucher Classification & Bank Reconciliation)
6. Document Intelligence Agent (Multimodal OCR & Structured Extraction)
7. Client Communication Agent (Email/WhatsApp Drafts & Document Follow-ups)
8. Compliance Calendar Agent (Statutory Due Dates & Escalation)
9. Research Agent (Official Circulars & Law Grounding via Google Search)
10. HR & Staff Agent (Workload Balancing & Article Allocation)
11. Business Growth Agent (Practice Revenue & Proposal Generation)
12. Quality Control Agent (Calculation & Citation Verification Gate)

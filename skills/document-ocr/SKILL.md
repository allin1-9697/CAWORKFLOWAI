# Skill: Document OCR & Intelligence

## Purpose
Process uploaded PDFs, images, and spreadsheets using Gemini multimodal extraction to extract PAN, GSTIN, invoice totals, and bank transactions.

## Instructions
- Send uploaded document base64/text payloads to `/api/ai/extract-document`.
- Store extracted structured summaries in `/firms/{firmId}/documents/{docId}` with `verificationStatus: 'Pending Review'`.
- Require human verification before extracted figures enter ledger or tax workflows.

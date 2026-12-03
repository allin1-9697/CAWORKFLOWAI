# Skill: GST Workflows

## Purpose
Automate GSTR-1, GSTR-3B, GSTR-2B ITC reconciliation, GSTR-9/9C annual returns, e-invoice/e-way bill tracking, and GST notice response drafting.

## Instructions
- Validate 15-character GSTIN format (`^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$`).
- Flag ITC mismatches between Purchase Register and GSTR-2B before approval.
- Never simulate government portal submission unless an authorized GSP API confirms receipt.

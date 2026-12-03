# Skill: Multi-Tenant SaaS Security

## Purpose
Enforce Zero-Trust tenant isolation, DPDPA 2023 safeguards, and OWASP protections across client and server.

## Instructions
- Verify Firebase ID tokens server-side using Google public x509 certificates before executing AI or export actions.
- Never trust client-supplied `role` or `firmId` without validation.
- Enforce `request.time` and `affectedKeys().hasOnly(...)` in `firestore.rules`.

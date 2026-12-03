# Skill: Product Architecture

## Purpose
Define multi-tenant SaaS system boundaries, module decomposition (Modules A-L), and domain contracts for CA360 AI.

## Instructions
- Keep every firm isolated under `/firms/{firmId}/...` with `firmOwnerId` denormalized for cost-safe Firestore list queries.
- Maintain clean separation between Public Website, CA Firm Workspace, Client Portal, and Super Admin Console.

## Security & Testing Checklist
- Verify every module maps 1:1 to `firebase-blueprint.json` entities.
- Confirm zero cross-firm state leakage across React context switches.

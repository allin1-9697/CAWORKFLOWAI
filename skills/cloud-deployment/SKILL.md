# Skill: Cloud Deployment

## Purpose
Configure production Express + Vite build serving on port 3000 for Google Cloud Run and Firebase rules deployment.

## Instructions
- Build client assets into `dist/` via `vite build`.
- Serve static assets and `/api/*` routes from `server.ts` listening on `0.0.0.0:3000`.
- Deploy `firestore.rules` via `DeployRules` RPC after ESLint passes.

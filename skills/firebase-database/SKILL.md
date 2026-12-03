# Skill: Firebase Database

## Purpose
Operate Cloud Firestore reliably with `firebase-applet-config.json`, `serverTimestamp()`, and structured error telemetry.

## Instructions
- Always bind `getFirestore(app, firebaseConfig.firestoreDatabaseId)`.
- Wrap all reads, writes, and `onSnapshot` listeners with `handleFirestoreError` and an `ErrorBoundary`.
- Keep `firebase-blueprint.json` synced with all collections.

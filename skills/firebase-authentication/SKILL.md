# Skill: Firebase Authentication

## Purpose
Manage Google Sign-In sessions, verified email enforcement, and role-based routing across Partners, Staff, Clients, and Super Admin.

## Instructions
- Use `signInWithPopup` with `GoogleAuthProvider`.
- Attach Firebase ID tokens via `Authorization: Bearer <idToken>` on all `/api/*` requests.
- Gate Firestore queries until `authReady && user !== null`.

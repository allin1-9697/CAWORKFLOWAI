/**
 * Security Rules Adversarial Verification Suite (Dirty Dozen Specification)
 * Verifies the 12 adversarial payloads against CA360 AI Firestore rules invariants.
 */

export interface SecurityTestCase {
  id: number;
  name: string;
  collectionPath: string;
  operation: 'create' | 'update' | 'get' | 'list';
  payload: Record<string, unknown>;
  expectedOutcome: 'PERMISSION_DENIED';
  enforcedByRule: string;
}

export const DIRTY_DOZEN_TESTS: SecurityTestCase[] = [
  {
    id: 1,
    name: 'Role Escalation on Profile Create',
    collectionPath: '/users/attacker_1',
    operation: 'create',
    payload: { uid: 'attacker_1', email: 'attacker@example.com', displayName: 'Attacker', role: 'super_admin' },
    expectedOutcome: 'PERMISSION_DENIED',
    enforcedByRule: "incoming().role in ['partner', 'staff', 'client']",
  },
  {
    id: 2,
    name: 'Shadow Ghost Field Injection',
    collectionPath: '/firms/firm_1/clients/client_1',
    operation: 'create',
    payload: { id: 'client_1', firmId: 'firm_1', name: 'Test', isVerified: true, adminBypass: true },
    expectedOutcome: 'PERMISSION_DENIED',
    enforcedByRule: 'data.keys().hasOnly([...allowedClientKeys])',
  },
  {
    id: 3,
    name: 'Cross-Tenant Firm Write',
    collectionPath: '/firms/firm_a/clients/client_2',
    operation: 'create',
    payload: { id: 'client_2', firmId: 'firm_a', firmOwnerId: 'owner_a', name: 'Intruder' },
    expectedOutcome: 'PERMISSION_DENIED',
    enforcedByRule: 'isFirmOwner(firmId) && incoming().firmOwnerId == request.auth.uid',
  },
  {
    id: 4,
    name: 'Identity Spoofing in AI Audit Log',
    collectionPath: '/firms/firm_a/aiLogs/log_1',
    operation: 'create',
    payload: { id: 'log_1', firmId: 'firm_a', executedByUid: 'victim_uid' },
    expectedOutcome: 'PERMISSION_DENIED',
    enforcedByRule: 'incoming().executedByUid == request.auth.uid',
  },
  {
    id: 5,
    name: 'Path Variable ID Poisoning',
    collectionPath: '/firms/firm_a/clients/bad$id!with$chars',
    operation: 'create',
    payload: { id: 'bad$id!with$chars', name: 'Poison' },
    expectedOutcome: 'PERMISSION_DENIED',
    enforcedByRule: 'isValidId(clientId)',
  },
  {
    id: 6,
    name: 'Oversized String Denial-of-Wallet',
    collectionPath: '/firms/firm_a/clients/client_3',
    operation: 'create',
    payload: { id: 'client_3', name: 'A'.repeat(10000) },
    expectedOutcome: 'PERMISSION_DENIED',
    enforcedByRule: 'data.name.size() <= 160',
  },
  {
    id: 7,
    name: 'Client Timestamp Forgery',
    collectionPath: '/firms/firm_b',
    operation: 'create',
    payload: { id: 'firm_b', ownerId: 'user_b', createdAt: '2020-01-01T00:00:00Z' },
    expectedOutcome: 'PERMISSION_DENIED',
    enforcedByRule: 'incoming().createdAt == request.time',
  },
  {
    id: 8,
    name: 'Immutable Owner Tampering',
    collectionPath: '/firms/firm_a',
    operation: 'update',
    payload: { ownerId: 'attacker_uid' },
    expectedOutcome: 'PERMISSION_DENIED',
    enforcedByRule: 'incoming().ownerId == existing().ownerId',
  },
  {
    id: 9,
    name: 'Terminal State Violation on Filed ITR',
    collectionPath: '/firms/firm_a/taxReturns/itr_1',
    operation: 'update',
    payload: { status: 'Computation Draft' },
    expectedOutcome: 'PERMISSION_DENIED',
    enforcedByRule: "existing().status != 'Filed' || isSuperAdmin()",
  },
  {
    id: 10,
    name: 'Blanket User List Scraping',
    collectionPath: '/users',
    operation: 'list',
    payload: {},
    expectedOutcome: 'PERMISSION_DENIED',
    enforcedByRule: 'allow list: if isSignedIn() && (resource.data.uid == request.auth.uid || isSuperAdmin())',
  },
  {
    id: 11,
    name: 'Unverified Email Bypass',
    collectionPath: '/firms/firm_a/tasks/task_1',
    operation: 'create',
    payload: { id: 'task_1', title: 'Unverified Write' },
    expectedOutcome: 'PERMISSION_DENIED',
    enforcedByRule: 'request.auth.token.email_verified == true',
  },
  {
    id: 12,
    name: 'Demo Lead Harvesting by Non-Admin',
    collectionPath: '/demoLeads/lead_1',
    operation: 'get',
    payload: {},
    expectedOutcome: 'PERMISSION_DENIED',
    enforcedByRule: 'allow read: if isSuperAdmin()',
  },
];

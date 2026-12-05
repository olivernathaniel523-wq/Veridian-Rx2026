// Security Verification Matrix (verified against firestore.rules)
// Used as the test runner specification for the Dirty Dozen payloads in security_spec.md.

export interface SecurityTestCase {
  id: number;
  name: string;
  collectionPath: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  actorRole: 'staff' | 'admin' | 'unverified_spoof';
  expected: 'PERMISSION_DENIED';
  rationale: string;
}

export const DIRTY_DOZEN_CASES: SecurityTestCase[] = [
  {
    id: 1,
    name: 'Privilege Escalation on Signup',
    collectionPath: '/users/staff_1',
    operation: 'create',
    actorRole: 'staff',
    expected: 'PERMISSION_DENIED',
    rationale: 'Self-registration enforces incoming().role == "staff" unless isBootstrappedAdmin().',
  },
  {
    id: 2,
    name: 'Self-Promotion via Profile Update',
    collectionPath: '/users/staff_1',
    operation: 'update',
    actorRole: 'staff',
    expected: 'PERMISSION_DENIED',
    rationale: 'Staff profile update restricts affectedKeys().hasOnly(["displayName", "department", "licenseNumber", "requestedRole", "updatedAt"]).',
  },
  {
    id: 3,
    name: 'Unverified Email Spoof',
    collectionPath: '/medications/med_1',
    operation: 'create',
    actorRole: 'unverified_spoof',
    expected: 'PERMISSION_DENIED',
    rationale: 'isSignedIn() and isAdmin() require request.auth.token.email_verified == true.',
  },
  {
    id: 4,
    name: 'PII Cross-User Read',
    collectionPath: '/users/staff_2',
    operation: 'get',
    actorRole: 'staff',
    expected: 'PERMISSION_DENIED',
    rationale: 'User profile reads are strictly gated by isOwner(uid) || isAdmin().',
  },
  {
    id: 5,
    name: 'Shadow Field Injection',
    collectionPath: '/medications/med_1',
    operation: 'create',
    actorRole: 'admin',
    expected: 'PERMISSION_DENIED',
    rationale: 'isValidMedication() enforces exact keys with hasAll and hasOnly.',
  },
  {
    id: 6,
    name: 'Staff Catalog Creation',
    collectionPath: '/medications/med_1',
    operation: 'create',
    actorRole: 'staff',
    expected: 'PERMISSION_DENIED',
    rationale: 'Only isAdmin() may create documents in /medications.',
  },
  {
    id: 7,
    name: 'Staff Illegal Stock Inflation',
    collectionPath: '/medications/med_1',
    operation: 'update',
    actorRole: 'staff',
    expected: 'PERMISSION_DENIED',
    rationale: 'Staff updates require incoming().quantity < existing().quantity (dispense only).',
  },
  {
    id: 8,
    name: 'Staff Catalog Price Tampering',
    collectionPath: '/medications/med_1',
    operation: 'update',
    actorRole: 'staff',
    expected: 'PERMISSION_DENIED',
    rationale: 'Staff updates enforce affectedKeys().hasOnly(["quantity", "updatedBy", "updatedAt"]).',
  },
  {
    id: 9,
    name: 'Orphaned Stock Movement',
    collectionPath: '/stockMovements/mv_1',
    operation: 'create',
    actorRole: 'admin',
    expected: 'PERMISSION_DENIED',
    rationale: 'StockMovement create requires exists(/databases/$(database)/documents/medications/$(incoming().medicationId)).',
  },
  {
    id: 10,
    name: 'Audit Log Tampering',
    collectionPath: '/stockMovements/mv_1',
    operation: 'delete',
    actorRole: 'admin',
    expected: 'PERMISSION_DENIED',
    rationale: 'allow update, delete: if false on /stockMovements preserves an immutable audit trail.',
  },
  {
    id: 11,
    name: 'ID Poisoning',
    collectionPath: '/medications/invalid$id!123',
    operation: 'create',
    actorRole: 'admin',
    expected: 'PERMISSION_DENIED',
    rationale: 'isValidId(medId) enforces ^[a-zA-Z0-9_\\-]+$ and max length 128.',
  },
  {
    id: 12,
    name: 'Client Timestamp Forgery',
    collectionPath: '/medications/med_1',
    operation: 'create',
    actorRole: 'admin',
    expected: 'PERMISSION_DENIED',
    rationale: 'All creations enforce incoming().createdAt == request.time && incoming().updatedAt == request.time.',
  },
];

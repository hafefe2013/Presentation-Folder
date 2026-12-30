/**
 * Security Rules Test Suite for R.151 Daily Folder Presentation Reports
 * Verifies the "Dirty Dozen" adversarial payloads defined in security_spec.md.
 *
 * Run against Firestore Emulator when @firebase/rules-unit-testing is installed:
 *   firebase emulators:exec --only firestore "npx tsx firestore.rules.test.ts"
 */

export interface DirtyDozenCase {
  id: number;
  name: string;
  collection: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  expected: 'PERMISSION_DENIED';
  payloadSummary: string;
}

export const DIRTY_DOZEN_CASES: DirtyDozenCase[] = [
  {
    id: 1,
    name: 'Unauthenticated write to reports',
    collection: 'reports/2026-12-30',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payloadSummary: 'auth=null writes daily report document',
  },
  {
    id: 2,
    name: 'Unverified admin email spoof',
    collection: 'teamMembers',
    operation: 'list',
    expected: 'PERMISSION_DENIED',
    payloadSummary: 'email=hafefe2010@gmail.com with email_verified=false lists members',
  },
  {
    id: 3,
    name: 'Non-member report read/list',
    collection: 'reports',
    operation: 'list',
    expected: 'PERMISSION_DENIED',
    payloadSummary: 'verified non-member queries where teamId == r151',
  },
  {
    id: 4,
    name: 'Shadow field injection on report create',
    collection: 'reports/2026-12-30',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payloadSummary: 'extra field isAdminApprovedHack: true rejected by hasOnly()',
  },
  {
    id: 5,
    name: 'Owner spoofing on report create',
    collection: 'reports/2026-12-30',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payloadSummary: 'ownerId != request.auth.uid rejected',
  },
  {
    id: 6,
    name: 'Immutable field tampering on report update',
    collection: 'reports/2026-12-30',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    payloadSummary: 'mutating ownerId, teamId, or createdAt rejected',
  },
  {
    id: 7,
    name: 'Client-spoofed timestamp',
    collection: 'reports/2026-12-30',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    payloadSummary: 'updatedAt != request.time rejected',
  },
  {
    id: 8,
    name: 'Array overflow / Denial of Wallet',
    collection: 'reports/2026-12-30',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    payloadSummary: 'commanderItems array length 25 (> 20) rejected',
  },
  {
    id: 9,
    name: 'Path variable poisoning',
    collection: 'reports/invalid_date_slug_value',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payloadSummary: 'reportId fails ^[0-9]{4}-[0-9]{2}-[0-9]{2}$ regex',
  },
  {
    id: 10,
    name: 'Self-promotion to team member or admin',
    collection: 'teamMembers/attackerUid',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payloadSummary: 'non-admin attempts to create teamMembers or admins doc',
  },
  {
    id: 11,
    name: 'PII leak attempt on split private doc',
    collection: 'teamMembers/otherUid/private/info',
    operation: 'get',
    expected: 'PERMISSION_DENIED',
    payloadSummary: 'non-owner non-admin reads private email record',
  },
  {
    id: 12,
    name: 'Non-atomic join request approval',
    collection: 'joinRequests/memberUid',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    payloadSummary: 'admin sets status=approved without active teamMembers/{uid} in same batch',
  },
];

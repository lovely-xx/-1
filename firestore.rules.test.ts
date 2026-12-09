/**
 * Security TDD Specification for Firestore Rules ("Dirty Dozen" Verification Matrix).
 * Verifies all 12 adversarial payloads against the Eight Pillars in DRAFT_firestore.rules / firestore.rules.
 */

export interface AdversarialCase {
  id: number;
  name: string;
  targetPath: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  expected: 'PERMISSION_DENIED';
  rationale: string;
}

export const DIRTY_DOZEN_CASES: AdversarialCase[] = [
  {
    id: 1,
    name: 'Cross-User Private Read',
    targetPath: '/users/victim_uid/tasks/task_1',
    operation: 'get',
    expected: 'PERMISSION_DENIED',
    rationale: 'isOwner(userId) requires request.auth.uid == userId.',
  },
  {
    id: 2,
    name: 'Unverified Email Write',
    targetPath: '/users/attacker_uid/tasks/task_1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    rationale: 'isVerifiedUser() enforces request.auth.token.email_verified == true.',
  },
  {
    id: 3,
    name: 'Owner Spoofing on Create',
    targetPath: '/users/attacker_uid/tasks/task_1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    rationale: 'isValidTaskItem checks data.ownerId == request.auth.uid.',
  },
  {
    id: 4,
    name: 'Shadow Field Injection',
    targetPath: '/users/attacker_uid/tasks/task_1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    rationale: 'data.keys().hasOnly(...) rejects unpermitted fields.',
  },
  {
    id: 5,
    name: 'Immutable ownerId / createdAt Mutation',
    targetPath: '/users/attacker_uid/tasks/task_1',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    rationale: 'Update rule enforces incoming().ownerId == existing().ownerId && incoming().createdAt == existing().createdAt.',
  },
  {
    id: 6,
    name: 'Backdated Client Timestamp Forgery',
    targetPath: '/users/attacker_uid/tasks/task_1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    rationale: 'Create rule enforces incoming().createdAt == request.time.',
  },
  {
    id: 7,
    name: 'Path Variable ID Poisoning',
    targetPath: '/users/attacker_uid/tasks/' + 'x'.repeat(200),
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    rationale: 'isValidId(taskId) limits length to <= 128 and restricts charset.',
  },
  {
    id: 8,
    name: 'Oversized Journal Reflection Exhaustion',
    targetPath: '/users/attacker_uid/journalEntries/2026-11-29',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    rationale: 'isValidJournalEntry bounds reflection.size() <= 6000.',
  },
  {
    id: 9,
    name: 'Orphaned Subtopic Creation',
    targetPath: '/users/attacker_uid/subtopics/sub_1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    rationale: 'Subtopic create verifies exists() of both parent subject and chapter.',
  },
  {
    id: 10,
    name: 'Unbounded Array Bomb (>50 Subtasks)',
    targetPath: '/users/attacker_uid/tasks/task_1',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    rationale: 'isBoundedMapList(data.subtasks, 50) blocks oversized arrays.',
  },
  {
    id: 11,
    name: 'Accountability Report Collection Enumeration',
    targetPath: '/accountabilityReports',
    operation: 'list',
    expected: 'PERMISSION_DENIED',
    rationale: 'allow list: if false blocks scraping public report snapshots.',
  },
  {
    id: 12,
    name: 'Immutable Accountability Report Tampering',
    targetPath: '/accountabilityReports/rep_123',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    rationale: 'allow update: if false guarantees report snapshots cannot be altered.',
  },
];

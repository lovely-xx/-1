# Security Specification & Invariants

## 1. Data Invariants
1. All personal workspace documents (`/users/{userId}/**`) belong strictly to `userId` (`request.auth.uid == userId && request.auth.token.email_verified == true`) and must contain `ownerId == request.auth.uid`.
2. `createdAt` and `ownerId` are immutable once created; `createdAt == request.time` on create and `updatedAt == request.time` on update.
3. Document IDs must match `^[a-zA-Z0-9_\-]+$` and stay under 128 characters.
4. Every string field has strict `.size()` upper bounds, and every array field has strict `.size() <= MAX` bounds plus first-element type validation.
5. Study chapters must reference an existing parent subject (`exists()`), and study subtopics must reference existing parent subject and chapter documents (`exists()`).
6. Lapse logs must reference an existing parent habit (`exists()`) and require `missedDays > 5`.
7. `accountabilityReports/{reportId}` are immutable snapshots (`update` forbidden), `list` is forbidden (`allow list: if false;`) to prevent enumeration, and `get` is permitted only by exact unguessable `reportId` without leaking `partnerContact` or email PII.

## 2. Adversarial Payloads ("Dirty Dozen")
1. **Cross-User Read**: Unverified or different UID attempts `get` on `/users/victim/tasks/t1` -> `PERMISSION_DENIED`.
2. **Unverified Email Write**: Authenticated user with `email_verified: false` creates `/users/{uid}/tasks/t1` -> `PERMISSION_DENIED`.
3. **Owner Spoofing**: Authenticated user creates task under own UID with `ownerId: "otherUser"` -> `PERMISSION_DENIED`.
4. **Shadow Field Injection**: Create task with extra ghost key `isAdmin: true` -> `PERMISSION_DENIED`.
5. **Immutable Field Mutation**: Update task attempting to change `ownerId` or `createdAt` -> `PERMISSION_DENIED`.
6. **Client Timestamp Forgery**: Create task with backdated `createdAt` (`!= request.time`) -> `PERMISSION_DENIED`.
7. **ID Poisoning**: Create task with 300-char or slash-containing `taskId` -> `PERMISSION_DENIED`.
8. **Payload Exhaustion**: Create journal entry with 20,000-character reflection -> `PERMISSION_DENIED`.
9. **Orphaned Subtopic**: Create subtopic pointing to non-existent `chapterId` -> `PERMISSION_DENIED`.
10. **Array Bomb**: Update task with 100 subtasks (`> 50`) -> `PERMISSION_DENIED`.
11. **Report Enumeration (`list`)**: Attempt collection query on `/accountabilityReports` -> `PERMISSION_DENIED`.
12. **Report Tampering (`update`)**: Attempt to alter an existing `/accountabilityReports/{reportId}` -> `PERMISSION_DENIED`.

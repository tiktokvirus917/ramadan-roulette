# Security Specification & Threat Model — Royal Lion 64-Participant Tournament

## 1. Data Invariants

1. **Public Read-Only Spectator Access (Zero PII)**: Any visitor can read `/tournaments/main` and list `/tournaments/main/participants` (non-PII display names, draw numbers, and bracket seats) without signing in.
2. **Strict Owner-Only Mutations**: Only the verified owner (`virox48@gmail.com` with `email_verified == true`, or a verified UID present in `/admins/{uid}`) may create, update, or delete `/tournaments/{tournamentId}` or `/tournaments/{tournamentId}/participants/{participantId}`.
3. **Master Gate Relational Sync**: Every participant document in `/tournaments/{tournamentId}/participants/{participantId}` must reference an existing parent `/tournaments/{tournamentId}` document with matching `tournamentId` and `ownerUid`.
4. **Immutable Ownership & Timestamps**: `ownerUid` and `createdAt` are immutable after document creation; all `createdAt` / `updatedAt` fields must equal `request.time`.
5. **Strict Volumetric & Schema Bounds**: `roulettePool` is strictly bounded to `<= 64` strings; all string fields have explicit `.size()` ceilings (`<= 80` for names/champion, `<= 128` for IDs); shadow/ghost fields are rejected via `hasAll` + `hasOnly` + `affectedKeys().hasOnly(...)`.
6. **Admin Isolation**: `/admins/{userId}` cannot be self-created or escalated by non-owner accounts; no blanket reads exist on `/admins`.
7. **Cryptographic Seeding Integrity**: `/tournaments/{id}/seeding/secret` (containing the sealed pre-draw seed & plan) is readable ONLY by the verified owner (`isAdmin()`). Once committed in `/tournaments/{id}/seeding/state`, `rosterByRank` and `commitmentHash` are immutable during draws, `revealedSeed` stays sealed until completion, and `certified` results cannot be altered or redrawn without a logged `unlock` action.
8. **Immutable Fair-Play Audit Trail**: `/tournaments/{id}/auditLogs/{auditId}` denies all `update` and `delete` operations unconditionally; every commit, re-draw reason, certification, and unlock is permanently preserved with `request.time`.

## 2. The "Dirty Dozen" Attack Payloads (All Must Return PERMISSION_DENIED)

1. **Unauthenticated Bracket Overwrite**: Visitor attempts `setDoc('/tournaments/main', { champion: 'Hacker' })` without auth.
2. **Non-Owner Authenticated Write**: Signed-in user `other@example.com` tries to update `/tournaments/main` matches or roulette pool.
3. **Unverified Admin Email Spoof**: Account with `email: 'virox48@gmail.com'` and `email_verified: false` tries to write `/tournaments/main`.
4. **Self-Assigned Admin Escalation**: Non-owner user tries to create `/admins/{theirUid}` with `{ role: 'owner' }`.
5. **Shadow / Ghost Field Injection**: Owner sends `{ ...validTournament, isSuperAdmin: true }` on create or update.
6. **ID Poisoning Attack**: Attempt to write `/tournaments/../../evil$id` or a 500-char document ID failing `isValidId()`.
7. **Denial-of-Wallet Pool Overflow**: Sending `roulettePool` with 65+ entries or non-string element `[123]`.
8. **Value Poisoning on Whitelisted Key**: Updating `champion` with a boolean or a 200-character string (`> 80`).
9. **Client Timestamp Forgery**: Creating or updating a tournament/participant with a client-forged `updatedAt` != `request.time`.
10. **Immutable Field Mutation**: Attempting to alter `ownerUid` or `createdAt` during an update of `/tournaments/main`.
11. **Orphaned Participant Write**: Creating `/tournaments/nonexistent/participants/p1` where parent `/tournaments/nonexistent` does not exist or `tournamentId` mismatches path.
12. **Blanket Admin Scraping**: Unauthenticated or non-owner user attempting `list` on `/admins`.

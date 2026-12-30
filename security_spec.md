# Security Specification — YoutuX (يوتيو-إكس)

## 1. Data Invariants
1. **Private PII Isolation**: `/users/{userId}` stores `email` and wallet state; only the authenticated verified owner (`request.auth.uid == userId`) can `get`, `create`, or `update` it. `list` and `delete` are denied.
2. **Initial Balance Integrity**: Creating `/users/{userId}` strictly requires `credits == 100`, `totalTasksCompleted == 0`, `referralsCount == 0`, `referralEarnings == 0`, and `lastDailyBonusDate == ''`.
3. **Immutable Ownership & Timestamps**: `uid`, `ownerId`, `userId`, `createdAt`, and `completedAt` are immutable; all timestamps must equal `request.time`.
4. **Atomic Completion Receipts**: A user can complete another creator's active campaign exactly once by atomically creating `/campaigns/{campaignId}/completions/{userId}` and incrementing `/campaigns/{campaignId}.current` by exactly `1`.
5. **Terminal State Locking**: Once a campaign reaches `status == 'completed'`, no further updates are allowed (only deletion by owner).
6. **Exact Cost & Reward Coupling**: `views` = 15 credits, `likes` = 10 credits, `subs` = 25 credits; `totalCost == target * costPerUnit`; `1 <= target <= 500`.
7. **Ledger Immutability**: `/creditTransactions/{txId}` records are append-only by the verified owner (`update` and `delete` denied).
8. **Secure List Queries**: Every `allow list` explicitly evaluates `resource.data.ownerId == request.auth.uid` (or `resource.data.status == 'active' || resource.data.ownerId == request.auth.uid` for campaigns).

## 2. Dirty Dozen Payloads (Expected: PERMISSION_DENIED)
1. **PII Read Theft**: User B calls `get /users/userA`.
2. **Self-Minted Credits on Create**: User A creates `/users/userA` with `credits: 999999`.
3. **Shadow Field Injection**: User A creates `/users/userA` with extra field `isAdmin: true`.
4. **Fake Daily Bonus Replay**: User A updates `/users/userA` with `credits: existing + 50` keeping the same `lastDailyBonusDate`.
5. **Campaign Identity Spoofing**: User A creates `/campaigns/c1` with `ownerId: 'userB'`.
6. **Campaign Negative/Oversized Cost**: User A creates `/campaigns/c1` with `target: 100, costPerUnit: 1, totalCost: 1`.
7. **Campaign Progress Jump**: User B updates `/campaigns/c1` changing `current` from `0` to `10` in one write.
8. **Orphan Progress Increment**: User B updates `/campaigns/c1.current + 1` without creating `/campaigns/c1/completions/userB` in the same batch.
9. **Double Reward Claim**: User B creates `/campaigns/c1/completions/userB` a second time.
10. **Completed Campaign Tampering**: User A updates a campaign whose existing status is `'completed'`.
11. **Ledger Tampering**: User A updates or deletes a document in `/creditTransactions/{txId}`.
12. **Poisoned Document ID**: Creating a document with an ID containing spaces/symbols or > 128 chars.

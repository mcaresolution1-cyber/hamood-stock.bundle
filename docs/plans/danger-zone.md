---
title: Admin Danger zone and pnpm db:purge
slug: danger-zone
spec: owner's request in chat, 2026-12-25 (code supplied by the owner)
status: approved # owner chose "Keep the page" after being told it erases the stock history
branch: claude/cool-hypatia-m0m1nt
pr: https://github.com/mcaresolution1-cyber/hamood-stock.bundle/pull/20
---

# Admin Danger zone and pnpm db:purge

A permanent clean-up for admins, on `/admin/danger` and from the command line (`pnpm db:purge`).

## Decisions
- **Exception to "entries are never deleted"** (owner, 2026-12-25): deleting all products or all warehouses also
  deletes every stock entry, approval, return and entry photo. It is all or nothing; single entries are still
  only voided.
- Products: warehouses and users stay. Warehouses: products and users stay, warehouse assignments go.
- Accounts: every other user is deactivated and signed out, never deleted.
- ADMIN only (`settings:manage`). The page needs the word DELETE (same word in Arabic); the command is a dry run
  unless it gets `--yes --admin=<email of an active ADMIN>`.
- One transaction, with its audit row (counts per table) in the same transaction. The audit log is never purged.
- Entry numbers are not restarted, unlike `RESET_TEST_DATA` (docs/plans/reset-test-data.md).
- There is no undo: back up the database first.

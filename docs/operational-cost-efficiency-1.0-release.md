# Operational Cost & Efficiency 1.0 — release evidence
Date: 2026-12-23 00:00 BRT (database migration UTC 03:00).
- Main synchronization: PR #3, merge db3268cd955c2d297170606b643c81f0517f4; branch 0 commits behind main before release.
- Payment ledger + amount checks: 818f9c50a411f10abc1fcc83e8cd38a2109a2086.
- UI: 0824fab2b9afdb3a132af428c51932cee34f9191; existing finance-owner TMS navigation retained.
- Production migration: 20261223030029_pcd_labor_operational_cost_efficiency_v1. Earlier separate feature migrations superseded to match actual production migration history.
- Staging transaction rollback: synthetic migration, closure, partial fixture total, atomic batch across branches with shared request ID, paid-entry immutability, future payment rejection, non-admin reads/writes denied, anon no view privilege, direct relational write revoked. PASS.
- Production dry run: exact source historical reconciliation and admin/non-admin authorization, rolled back. PASS.
- Production migration applied and read-only verification: 62 entries, 7 people, 62 closed, BRL 10,150.00 competence cost and outstanding, BRL 0 paid, anonymous access false, direct relational update false, snapshot trigger enabled. No actual payment was made.
- Security advisor after apply: no findings returned for pcd_labor objects. Other existing project findings remain out of scope.
- UI JavaScript syntax and synthetic group/payment confirmation: PASS. Vercel preview for UI commit: success. Local headless browser unavailable (missing executable); real logged-in visual test not yet performed.
- Design: preserve legacy singleton as the only transactional write path (revision lock), sync relational cost/ledger in the same transaction. Historical activity absent: mapped to NAO CLASSIFICADA. Dashboard amounts by service competence, not cash payment date.

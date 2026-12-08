# SDD ledger — plan: docs/superpowers/plans/2026-11-28-integracao-preview-capitalflow.md

Pre-flight: shared interfaces — Task 1 produces the preview/file matrix consumed by Tasks 2-8; Task 2 preserves the existing routed-advance RPC consumed by later financial tests; Task 3 must not invalidate Task 2 contracts.

Task 1: in_progress

Task 1: complete (inventory `docs/superpowers/evidence/2026-11-28-preview-inventory.md`; verification: `git status`, `git log`, `git merge-base`, `git rev-list`, `git diff --stat`, `git diff --check` — passed with existing CRLF warnings only; no merge or migration)

Task 1: Ruling: `b1b09e4` is a real GitHub candidate but is not the missing aporte implementation — it is a child of `d5ffbfa` focused on Realtime/revalidation/tests; the cost of being wrong is integrating the wrong scope or assuming the aporte is absent when the current `main` already contains `a770edc`/`d5ffbfa`.

Task 2: in_progress

Task 2: complete (verification: `npm run test:financial` -> financial invariants passed, 36/36 + 6/6 + 8/8 + 16/16; `npm run test:wallet-visual-next` -> 74/74; `npx tsx --test tests/architecture/app-sync-connections.test.ts` -> 2/2; no product code changed)

Task 2: Ruling: the routed capital advance is already present in `main` through `a770edc` and `d5ffbfa`; the remaining work in this integration is to expose/verify the requested UI and recover unrelated preview gaps, not duplicate the RPC or create a second aporte implementation. Cost if wrong: a missing user-facing entry point would remain hidden and must be caught by the UI matrix.

Task 4: in_progress (reordered ahead of Task 3 because `b1b09e4` is a self-contained recovery candidate and Task 3 requires a new financial RPC/migration authorization)

Task 4: complete (tests: `node --test tests/wallet/wallet-realtime-recovery.test.mjs` -> 2/2; `npm run test:financial` -> passed including 50.000 fuzz cases; `npm run test:wallet-visual-next` -> 74/74; `npm run test:wallet-module` -> 2/2; `git diff --check` -> exit 0; migration added to repo only, not applied)

Task 4: note: `npm run lint` (`tsc -b`) did not finish within the 30-second command window; no compiler result is claimed. The targeted tests and diff check are green.

Task 4: Ruling: the Realtime migration is included as a candidate file but not applied remotely — the report explicitly marked it pending and the execution contract requires production migration authorization/evidence. Cost if wrong: bank-reference updates remain delayed in production until the migration is applied and verified.

Task 3: complete (TDD: `tests/financial/contract-creation-atomicity.test.ts` failed before the migration and passed after; `npm run lint`, `npm run test:quality`, `npm run test:wallet-visual-next`, `npm run test:financial`, architecture gate and `git diff --check` passed; migration is repository-only and not applied remotely)
Task 3: Ruling: new single-source/card contract issuance now uses `create_contract_atomic_v1`, with persisted request receipts, stable retry fingerprint, profile/source binding and explicit card authorization. The existing multi-source route remains explicitly blocked and automatic client creation remains outside this RPC. Independent review found four risks; follow-up review found none of those remaining. Cost if wrong: an RPC schema mismatch would block issuance; mitigation: migration is staged only and must be applied in an environment with SQL verification before release.

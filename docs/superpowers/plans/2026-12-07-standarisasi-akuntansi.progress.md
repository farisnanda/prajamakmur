# SDD ledger — plan: docs/superpowers/plans/2026-12-07-standarisasi-akuntansi.md
Spec: docs/superpowers/specs/2026-12-07-standarisasi-akuntansi-design.md
BASE0: ce56412a34575db547614252861ade4f276c648e (branch feature/loan-installment-tracking)
User rule: NO git commits unless user asks. Review packages are built from working-tree diff (git add -N for new files), not commits.

## Preflight table
| pair/task | check | finding |
|---|---|---|
| T1 own | PostingRule schema lacks `version` but T2/T6 use `posting_rules.version` | Ruling: PostingRule has `version Int @default(1)`; T6 saveRule increments |
| T1-T2 | referenceNo @unique, no format given | Ruling: referenceNo = `JR-${sourceType}-${sourceId}` deterministic |
| T2-T3 | rebalance correction "sisi terbalik" vague | Ruling: add `postCorrection(tx,{sourceId,date,description,cashAccountId,deltas:{kas,pokok,bunga}})` in post.ts; accounts taken from the ANGSURAN rule; sign decides side; zero deltas skip; sourceType KOREKSI |
| T2-T4/T5 | PostInput.cashAccountId used by all | consistent |
| T3-T7 | ANGSURAN sourceId = payment.id both | consistent |
| T7-T8 | opening date = day before oldest cash tx; backfill requires SALDO_AWAL | consistent |
| T10-T11-T12 | BalanceSheet type shared | consistent |
| T1..T12 | each task text vs own tests | ok |

## Progress
Ruling: DEFAULT_ACCOUNTS = 28 (27 in guide + 3106); my '29' was a miscount — plan/spec fixed. Cost if wrong: none.
Task 1: complete (working tree, review clean; 3 minor notes: sourceId nullable => later tasks must always set sourceId; enums duplicated in defaults.ts)
Task 2: complete (working tree, review clean). Minors folded into T3 dispatch: (a) catch P2002 on create -> treat as skipped/LedgerError, (b) JOURNAL_NOT_FOUND code for reverseJournal missing original, (c) guard: no lines or negative amount -> LedgerError.
Note: postCorrection(tx,{sourceId,date,description,cashAccountId,deltas}) exists in post.ts (ruling from preflight).
RULING: production/dev DB has no posting rules after migrate deploy (seed not run). Must ensure ledger seed runs at deploy: Task 6 adds scripts/ensure-ledger-seed.ts and docker-entrypoint call; until then local dev needs manual seed. Cost if missed: all money flows rejected RULE_MISSING after deploy.
Task 3: fix round 1/5 (4 addressed, 0 open); complete (review clean after 1 round)
Task 3: minor (deferred): events.ts tx typed any; rebalance deltas via JS floats then cents(); redundant non-zero check; Date.now() in KOREKSI sourceId
Task 3: note — pre-release payments have no journals until backfill (T7-T9); rebalance now skips correction if no ANGSURAN journal.
PENDING USER REQUEST (non-plan): refactor entire frontend to clean Tailwind + shadcn/ui (reusable components, tokens) for easy future redesign. Sent as /fixing-metadata args (skill mismatch: metadata-only). Do AFTER ledger plan; touches same pages. Session offer card could not be shown (no composer).
Task 4: Ruling: ALL savings journals use sourceType "SIMPANAN" (plan/brief), sourceId = SavingsTransaction.id, withdrawals included (my dispatch text saying PENARIKAN was an error; spec only requires unique key). Backfill (T7) MUST use the same key. Cost if wrong: duplicate journals.
Task 4: complete (review clean after ruling)
Task 4: minor (deferred): fill-actions.ts:43-46 redirect() inside catch (move after try); import-actions.ts:302 tx timeout 60s -> 120s; no test for LedgerError propagating from recordPrincipalSavings / BANK->1102; non-reindented try bodies; unused receiptNumber select in principalSavings.ts:76; postJournal ~5 queries/journal (could cache rules per batch)
Task 4 -> T7 NOTE (load-bearing): backfill must NOT classify savings as migrated merely for lack of `KAS-<receipt>` row: bulk wajib writes ONE batch cash row `KAS-WAJIB-<period>-<ts>` per batch and transferred withdrawals write `KAS-<requestNumber>`. Real vs migrated for savings: migrated = receipt prefix SLD-/WJB- (anggota/saving-actions.ts) [verify exact prefixes and bulk wajib receipt format in code]; handle the two batch/transfer cash-row shapes.
Task 5: complete (review clean). minor (deferred): per-category account assertion test; comment on KAS-BO mirror row; no action-level rollback test
Task 6: complete (review clean). Phase 1 done. minor (deferred): saveCashMapping accepts any active ASET (should require normalBalance DEBIT / cash range); race deactivate-vs-save rule/mapping; concurrent rule edit lost-update (use optimistic version in updateMany); P2002 on duplicate account create; setAccountActive arg typeof checks; <form> wrappers for non-editors; journal page q length cap + id tiebreaker + rp() hides cents + raw sourceType; weak tests (>=1 length) in ledger-settings.test.ts
MANUAL CHECK NEEDED (user): render /pengaturan/akuntansi and /akuntansi/jurnal as BENDAHARA and AUDITOR (no creds for agents).
Ruling: T7 concerns — keep legacy single-row KAS-<ANG> link (amount-equal only); legacy KAS-ANGSURAN batch rows, pre-2026-07-02 records, KAS_CADANGAN unmapped stay unclassified/blocking; T9 simulation surfaces them, user decides on production data — cost if wrong: manual classification before --tulis
Task 7: review round 0 — spec OK; 1 Important (legacy KAS-<ANG> branch not correctable by rebalance) -> Ruling: drop branch (payments become unclassified); also fix plain Error->LedgerError.
Task 7: minor (deferred): readAll keeps all tables in memory (note for T9); no single read snapshot (run backfill with app quiet / REPEATABLE READ); unclassified `cash` items not dropped by existing-journal filter (document in T9); weak read-only test w/o explicit assertion.
Task 7: review package omitted events.ts and pinjaman/actions.ts diffs (reviewer read them directly, OK).
Task 7: fix round 1/5 (2 addressed, 0 open); Task 7: complete (working tree, review clean)
Task 8: implemented (DONE), concerns: loan w/o MIG-pay in opening but unclassified in backfill (never double); migrated withdrawals reduce; void reversal dated now; ruleVersion 1
Task 8: review round 0 — 1 Important (void reversal dated now -> double count in past periods) + minors a-d sent to implementer (fix round 1).
Task 8: minor (deferred): N+1 in openingState; heavy page load (full tables) per view.
Task 8: PENDING NOTE for T11: Neraca must warn "saldo awal belum lengkap" if migrated data (SLD-/WJB-/MIG-) exists that is not covered by active opening journal (data added after posting); backdated real txn before opening date not prevented.
Task 8: fix round 1/5 (all addressed, 0 open); Task 8: complete (working tree, review clean)
Task 8: minor (deferred): "0.500" US-style parses as 500 (preview mitigates); no direct test of reverseJournal date param in ledger-post.test.ts; add test pinning "1.500"->1500.
Task 9: implemented DONE_WITH_CONCERNS (38 dev unclassified block --tulis; quiet-app doc only; >200 batch unit-tested only)
Task 9: review round 0 — code spec-compliant; Important: (1) unclassified cash/legacy loanPayment block --tulis forever -> Ruling: add `--terima <file>` exact-set acknowledgement (no blanket override), doc states ledger effect; (2) doc cites nonexistent reversal UI -> fix, restore-from-backup is only rollback. Minors: doc commands (restore, docker exec), double batching, CLI glue untested.
Task 9: NOTE for user/final: step 2 rehearsal was on dev copy, not a production dump; >200 batch unit-tested only.
Task 9: fix round 1/5 (2 addressed, 0 open); Task 9: complete (working tree, review clean)
Task 9: minor (deferred): parseAckFile strips from '#'; "accepted" audit row written before batches (cosmetic); CLI glue untested; double batching; rehearsal on dev copy not prod dump.
Task 10: implemented DONE. Ruling: brief Step 3 premise (missing opening => seimbang:false) is wrong since all journals balance; accept openingPosted/incompleteOpening flags + one-sided-line test; Task 11 UI must show warning prominently. Line.group=Account.category; cash=1101/1102+CashAccount.accountCode; tanpaKategori field.
Task 10: review round 0 — spec OK, ruling on Step3 holds; Important: loaders load all journal lines (use groupBy), incompleteOpening true-path untested -> fix round 1 sent.
Task 10: minor (deferred maybe): openingPosted ignores asOf; opening cash in period shows as tanpaKategori; Neraca shows 1101+1102 separately (UI must sum Kas).
Task 11 MUST: show warning prominently when !openingPosted || incompleteOpening (spec line 78).
Task 10: fix round 1/5 (all addressed, 0 open); Task 10: complete (working tree, review clean)
Task 10: PENDING for final/T11: loaders never run vs real Postgres in tests (fake groupBy) -> T11 verify against dev DB in browser; label tanpaKategori row (opening cash in period).
Task 11: implemented DONE; not browser-rendered (no creds); verified loaders on scratch PG, crosscheck OK
Task 11: complete (working tree, review clean — approved, 0 Critical/Important)
Task 11: minor (deferred, triage at final): isNegative() on -0 renders red "0" (use lt(0)); rp() in laporan.tsx uses toNumber float path (use toFixed(2)); kas line hardcoded 1101/1102 vs mapped cash codes; use SHU_ACCOUNT const; REPORT_ROLES duplicates jurnal VIEW_ROLES; sidebar order/naming; saldo-awal link shown to non-editor roles; Arus Kas lacks opening warning; browser rendering not done.
Task 12: implemented DONE; route handler untested automatically; not opened in Excel
Task 12: review round 0 — Critical C1 (download link lacks basePath /prajamakmur -> 404), Important I1 (duplicated grouping code), I2 (route untested); minors M1 (numFmt "@" instead of apostrophe), M2 neg format, M5 formAction button, M6, M7 move roles to lib, M8 -> fix round 1 sent. Step 4 manual download in Excel still outstanding (user, needs login).
Task 12: fix round 1/5 (all addressed, 0 open); Task 12: complete (working tree, review clean). ALL 12 TASKS COMPLETE -> final review. Note: untracked data/ (skill install) breaks next build typecheck (framer-motion) and not in .dockerignore -> remove/ignore before deploy.

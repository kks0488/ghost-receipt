# Ghost Receipt – Tasks

Kiro authored the original seven-task plan (turn 1). The coordinator recorded final completion and evidence below; implementation attribution is in `KIRO_LOG.md`.

- [x] **TASK-01 — Scaffold.** Dependency-free package, `src/`, `tests/`, classic browser/CommonJS boundary. `npm test` works without installation. Links: REQ-NF-01.
- [x] **TASK-02 — Static one-screen shell.** English casebook, paper evidence panel, three actions, persistent `sample data`, fictional-order and preview-only wording. Relative local assets, no server or external request. Links: REQ-NF-02–04.
- [x] **TASK-03 — Kiro reconciliation core.** Whole-ID conflict holds include invalid variants; exact replay counts once; independent item caps; prototype-safe dictionaries; strict shape/identity/zoned-time validation; BigInt arithmetic; explicit overflow diagnostics; immutable deterministic rows with eligibleCents. Links: REQ-01–18. Evidence: turns 2–4, source backup, `.kiro/evidence/04-after-fix.tap`.
- [x] **TASK-04 — Wire the review.** Inspect/I or record click opens source comparison. Recalculate/R reveals the core total after inspection. Reset/X and case switching restore the unreviewed state. Quiet view and reduced motion retain text states. Evidence: `scripts/verify-ui.cjs`, 59 passing assertions. Links: REQ-07, REQ-NF-02–04.
- [x] **TASK-05 — Classification regressions.** Kiro wrote 21 original and 24 adversarial cases; recorded 10 real initial failures before fixing them. Replay, valid simultaneous items, package mismatch, whole-ID conflicts, invalid inputs and independent siblings. Links: REQ-01–03, REQ-05–06, REQ-09–13, REQ-15.
- [x] **TASK-06 — Exact caps and aggregates.** Kiro added strict tests covering original-payment caps, separate cap reductions, near-safe-integer limits, BigInt allocation and zero eligibility with diagnostics on aggregate overflow. Links: REQ-04, REQ-07–08, REQ-14, REQ-16–17.
- [x] **TASK-07 — Mutation, permutations and time.** Four 3-event fixtures × all 6 permutations; repeat counts 1–10 × four arrival arrangements; unchanged-input checks. Coordinator supplied two additional datetime regressions and Kiro fixed both. Final `npm test`: 84 passed, 0 failed. Links: REQ-09, REQ-11, REQ-17–18.

## Delivery evidence

- [x] Three specifications, one always-included steering file and one canonical save-test hook.
- [x] Four dated Kiro conversations with exact prompts and returned responses.
- [x] Actual failing runs and post-fix runs; coordinator test execution saved as `final-tests.tap`.
- [x] Three screenshots, each 1440 × 1024, in `shots/`; browser result in `final-ui.txt`.
- [x] English README with opening/testing commands, MIT license and local Git history.
- [x] Save-hook JSON event/matcher/command inspected.
- [ ] **Save-hook triggering observed in a compatible runtime.** No hook-emitted test output was observed in the CLI sessions; all reported executions were explicit shell commands. Configuration is not counted as runtime proof.

No publication, purchase, new account or real customer data was part of this delivery.


## V2 completion (coordinator verified)

- [x] Seal the first case; reveal source and replay together; link excluded/preserved amounts; reset/case switching reseal.
- [x] Expose A-01 as the fourth runnable case, retaining its $50 payment and two $20 claims; both arrivals held, $0 eligible.
- [x] Kiro full-fraction chronological correction and final deterministic timestamp-text tie break; retain before/after evidence.
- [x] 124 calculation tests passed, 110 offline browser assertions passed; six app screenshots, including 04-conflict-hold.png.
- [x] Preserve old and new real save-hook proofs: one invocation each, 84 then 124 passing tests.
- [x] Coordinator video/doc preparation: four-case recording, live hook monitor, 140-second assembly and 21-caption file. Final video decoding is checked separately by video/verify_v2.sh.

V1 completion counts above remain historical, not current totals. Kiro wrote the calculation fixes; coordinator final frontend polish, four added precision/tie regressions and these alignment notes are identified in KIRO_LOG.md.

# Kiro development record

Ghost Receipt was built for the Kiroween 2026 Costume Contest. All examples use fictional order and return data.

## Specifications and calculation

Kiro CLI 2.36.0 wrote the first [requirements](.kiro/specs/ghost-receipt/requirements.md), [design](.kiro/specs/ghost-receipt/design.md), [task plan](.kiro/specs/ghost-receipt/tasks.md) and [refund rules](.kiro/steering/refund-rules.md). It implemented the refund calculation in `src/reconcile.js` and created the [save-test hook](.kiro/hooks/test-on-save.json).

In the first regression review, Kiro found that two arrivals with the same event ID could list different packages and still leave the otherwise valid $20 claim eligible. The [before run](.kiro/evidence/03-before-fix.tap) recorded 35 passes and 10 failures. Kiro changed the calculation to consider every arrival in an event group, including arrivals that had already failed the package check. The [after run](.kiro/evidence/03-after-fix.tap) recorded 45 passes and zero failures.

A later review added validation and ordering cases. After Kiro's fixes and two independently written timestamp regressions, [the v1 suite](.kiro/evidence/04-after-fix.tap) passed all 84 tests.

## Four review cases and full-precision timestamps

Kiro revised the workbench so the first case opens with its verdict sealed. Inspecting the ghost reveals the source and replay together. Recalculating keeps $42 of the $84 in the refund preview. Kiro added A-01 as the fourth case, where both claims are held because the same event ID lists different packages.

Kiro's first timestamp fix left a failure beyond 15 fractional digits. The [precision regressions](.kiro/evidence/06-review-before.tap) also exercised pre-epoch timestamps and timezone offsets. Kiro compared whole UTC seconds and the complete fractional value, then corrected the [tie case](.kiro/evidence/07-core-before.tap) for different source strings that represent the same instant.

The [final calculation run](.kiro/evidence/v2-final-tests.tap) recorded **124 passes and zero failures**. Kiro wrote 118 tests and the reconciliation fixes. The project team supplied six timestamp regressions. The [browser check](.kiro/evidence/v2-ui.txt) recorded **110 passing assertions**, including all four cases, offline operation, keyboard controls, narrow screens and reduced motion.

## Save-hook verification

In an isolated copy, Kiro CLI added one comment to `src/samples.js`. The existing PostFileSave hook invoked `npm test` once. The v2 record includes the [single invocation](.kiro/evidence/save-hook-v2/invocations.txt), [test output](.kiro/evidence/save-hook-v2/npm-output.txt), [timing](.kiro/evidence/save-hook-v2/timing.json) and [live capture](.kiro/evidence/save-hook-v2/save-hook-live.png). Test output records 124 passes and zero failures. The demo shows the observed save and hook output at 2:00–2:14. The [earlier hook run](.kiro/evidence/save-hook-v1/npm-output.txt) recorded 84 passes.

Test traces use paths relative to this repository.

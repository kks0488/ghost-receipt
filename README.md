# Ghost Receipt

**Some refunds come back twice.** Ghost Receipt is an offline evidence room for a small merchant reviewing returns before approving a refund. A repeated return appears as a ghost copy. Inspect its source, then recalculate the eligible preview without erasing the original records.

Built for **AWS Kiroween 2026 · Costume Contest**. The haunting is functional: the ghost marks a repeated record, the paper panel exposes its evidence, and the crossed-out amount explains exactly what changed.

All records, item names and amounts are **sample data**. This is a fictional review prototype; it does not connect to a store or issue refunds.

## Open it

Open `index.html` in a modern browser. No installation, server, account, network access or API key is needed. The page uses local classic scripts, so it also opens directly with `file://`. To host the workbench on GitHub Pages, serve the repository root. The app needs no build step.

## Try the four cases

| Case | Inspect | Recalculated preview |
| --- | --- | --- |
| The returning ghost | E17 arrives twice with identical item, amount, package and event time | $84.00 arrival total becomes **$42.00**; the replay is `Duplicate` |
| A perfectly normal pair | E21 and E22 share a timestamp but refer to distinct items | **$42.00 + $18.00 = $60.00**; both are `Verified` |
| The wrong parcel | Expected package PK-088, received PK-089 | **$0.00 eligible; $42.00 held**, `Needs evidence` |
| One ID. Two stories. · A-01 | EX lists PKG-A and PKG-WRONG; two $20 claims against a $50 payment | **$0.00 eligible; $40.00 held**; both rows `Needs evidence` |

Choose a case, **Inspect evidence** (or select a return record), then **Recalculate**. **Reset** restores the untouched preview for the current case. Switching cases resets the review too.

Keyboard shortcuts: **I** inspect, **R** recalculate, **X** reset. Every button also works with Tab and Enter/Space. Recalculate stays unavailable until inspection. The shortcut keys are active outside editable controls. Ctrl, Alt and Meta combinations are reserved.

**Quiet view** removes color and motion; the statuses remain written out. The page also respects reduced-motion preferences and announces review results through a live status region. The layout adapts to phone widths.

## Test the calculation

Requires Node.js 18 or later; no package installation is needed.

```sh
npm test
```

Verified v2 result: **124 test cases passed, zero failed**. Kiro authored 118 of these; the coordinator supplied six datetime regressions across v1 and v2, and Kiro implemented the corresponding core fixes. Historical v1: 84 passed. Exact runs and attribution are recorded in `KIRO_LOG.md`.

The pure calculation module is `src/reconcile.js`, usable via `require('./src/reconcile.js')` or `window.GhostReceipt.reconcile`. Amounts are integer USD cents. Exact event replays count once, conflicting versions of an event ID require evidence, and each item is capped by its original payment. Timestamp or amount equality alone never identifies a duplicate. Independent valid items can still qualify when another item is held.

## Reproduce the screenshots and browser checks

The optional browser check needs Playwright and its Chromium browser:

```sh
npm install --no-save --package-lock=false playwright
npx playwright install chromium
node scripts/verify-ui.cjs
```

Use `PLAYWRIGHT_MODULE=/absolute/path/to/playwright` to reuse an existing installation. Use `GHOST_CHROMIUM=/absolute/path/to/chromium` to select an existing isolated Chromium installation. The script starts its own headless browser and closes it in `finally`; it does not attach to a shared browser. It opens the page through `file://` with networking disabled, verifies keyboard review/reset for all four cases, text statuses in Quiet view, reduced motion, mobile width, browser errors and external requests, and writes sealed, paired, recalculated and four-case 1440 × 1024 images to `shots/`. The current run is saved at `.kiro/evidence/v2-ui.txt`; the historical v1 run passed 59 browser assertions.

## What Kiro did

Kiro CLI **2.36.0** authored the initial three specification files, persistent refund rules, save-test hook, reconciliation module and 82 test cases. The coordinator supplied two additional time regressions; Kiro fixed the corresponding core behavior. The coordinator later aligned the specs and completion checklist with the verified implementation. It was then asked to find failing inputs before correcting its implementation. Test results from before and after the fixes, browser check results and save-hook evidence are in `.kiro/evidence/`. See the [Kiro development record](KIRO_LOG.md).

The project team built the original interface, fixtures and browser checks around the Kiro calculation. For v2, Kiro revised the interface, fourth fixture, browser checks, specs and calculation. Six independently written timestamp regressions guided Kiro's fixes. The interface uses original CSS and inline SVG.

The hook in `.kiro/hooks/test-on-save.json` runs `npm test` after a JavaScript file save under `src/` or `tests/` in a compatible Kiro runtime. In an isolated copy, a Kiro CLI edit triggered the hook once and all 124 tests passed. The test output and a screen capture are in [the v2 hook evidence](.kiro/evidence/save-hook-v2/).

## Scope

The workbench offers four fictional cases for reviewing a refund preview. The calculation module also accepts structured fixtures through its API.

## License

[MIT](LICENSE).

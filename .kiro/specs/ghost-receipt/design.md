# Ghost Receipt – Design

> **Sample data notice:** All order IDs, event IDs, amounts, and merchant names in this document are fictional.

---

## Overview

Ghost Receipt is a single-page, offline, static merchant tool for reviewing fictional return evidence. The Halloween motif: return events can arrive as "ghost copies" (exact retransmissions) or as genuine conflicts; the merchant's job is to separate real refund claims from phantoms before releasing money.

The design is split into two parts:

1. **`src/reconcile.js`** – pure logic, no I/O, no DOM.
2. **`index.html`** – single-screen UI that loads `reconcile.js` as a classic script tag.

---

## 1. `src/reconcile.js`

### 1.1 Public interface

```
globalThis.GhostReceipt = { reconcile }   // browser
module.exports = { reconcile }            // Node / CommonJS
```

#### Input

```
reconcile({
  order: {
    id: string,
    items: [{ id: string, name: string, paidCents: integer, packageId: string }]
  },
  events: [{ id: string, itemId: string, amountCents: integer, packageId: string, timestamp: string }]
})
```

#### Output

```
{
  status:         'Verified' | 'Needs evidence',
  totalCents:     integer,   // safe eligible amount after cap; 0 on overflow
  grossCents:     integer,   // sum of valid amountCents (pre-dedup, pre-cap); 0 on overflow
  duplicateCents: integer,   // sum of amounts on Duplicate rows; 0 on overflow
  heldCents:      integer,   // sum of amounts on Needs evidence rows; 0 on overflow
  capReductionCents: integer,// amount removed by per-item cap (never labelled Duplicate)
  rows: [{
    id:            string,
    itemId:        string,
    amountCents:   integer,
    packageId:     string,
    timestamp:     string,
    status:        'Verified' | 'Duplicate' | 'Needs evidence',
    eligibleCents: integer,  // 0 for held/duplicate or aggregate overflow; capped amount otherwise
    reason:        string | null, // human-readable explanation when non-null
  }],
  errors?: string[]  // present only when aggregate overflow or malformed top-level input
}
```

**Status values are exactly the strings** `'Verified'`, `'Duplicate'`, `'Needs evidence'`. Aggregate `status` is `'Needs evidence'` if any row holds that status; otherwise `'Verified'`.

---

### 1.2 Reconciliation algorithm

The coordinator aligned this section with Kiro's final turn-4 implementation and the 84 passing tests; the original plan and earlier revisions are preserved in Git and the Kiro evidence.

1. **Guard the shape.** Require an object with explicit `order` and `events`; `order.id` must be a nonblank string, `order.items` and `events` arrays. Malformed top-level shape returns `Needs evidence`, zero eligibility and `errors`. A valid order with explicit `events: []` is `Verified` zero.
2. **Validate arrivals.** Require nonblank string identities and package references, positive safe integer cents, a known unambiguous item, a matching package and a valid ISO datetime with an explicit timezone. Reject impossible calendar dates. Keep invalid arrivals as evidence rows. Null-prototype dictionaries protect identifiers such as `hasOwnProperty`.
3. **Group all arrivals by identity, including invalid variants.** Compare the four business fields. Any different variant holds the entire ID group. Exact retransmissions count once; extra copies are `Duplicate`. Invalid identical arrivals remain ineligible. Never group by time or amount alone.
4. **Cap each independent item.** Sort unique eligible candidates by event ID. Allocate at most the original item payment proportionally with exact BigInt multiplication and integer division; distribute remainder cents in that stable ID order. Record `capReductionCents` separately from duplicates and expose each row's `eligibleCents`.
5. **Aggregate exactly.** Use BigInt accumulators internally and safe Number cents at the API boundary. Invalid monetary values contribute zero to monetary buckets. If any aggregate, including cap reductions, exceeds `Number.MAX_SAFE_INTEGER`, return `Needs evidence`, explicit errors, zero monetary aggregates and zero row eligibility. Global overflow is the exception to independent sibling eligibility.
6. **Return fresh output.** Preserve every arrival and do not mutate input. Sort rows by actual UTC instant, then ID, classification and business fields for stable ties. A local UI presentation copy places the source before an equal-time exact replay for readability.

Aggregate status is `Needs evidence` for any held row, malformed top-level input or aggregate overflow; otherwise `Verified`. `Verified` on a row alone does not override a held aggregate result.

### 1.3 Integer arithmetic rules

- Inputs and public monetary outputs use Number safe integer cents; zero is valid for output totals, positive values are required for claimed/payment inputs.
- Internal BigInt sums and `(amount * payment) / sum` division avoid floating-point monetary rounding. BigInt values never escape into normal result aggregates.
- Invalid claims are evidence, not arithmetic operands. Overflow has explicit diagnostics, zero aggregates and zero row eligibility; it is not silently rounded or displayed as an eligible total.
- For representable fixtures, `totalCents + duplicateCents + heldCents + capReductionCents = grossCents`. Invalid amount values contribute zero; unsafe aggregates take the documented diagnostic path.

---

### 1.4 Module boundary (browser + Node)

```js
// End of reconcile.js
(function(root, factory) {
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = factory();         // CommonJS / Node
  } else {
    root.GhostReceipt = factory();      // browser global
  }
}(typeof globalThis !== 'undefined' ? globalThis : this, function() {
  // ... reconcile function defined here ...
  return { reconcile };
}));
```

Requires a modern browser with BigInt support (ES2020+). No `import`, no `export`, no top-level `await`. Works with `<script src="src/reconcile.js"></script>` and `file://`.

---

## 2. `index.html` – Single-screen UI

A dark casebook on the left selects one of four fictional returns. The centre shows arrival total, eligible preview, original order and chronological return records. A contrasting paper panel on the right compares identities, amounts, packages and event time. Ghost copies, source comparison and a crossed-out replay amount explain the calculation itself.

| Case | Evidence | Preview after review |
|---|---|---|
| E17 replay | Exact E17 record arrives twice | $84.00 arrival total → $42.00 eligible; Duplicate |
| Normal pair | E21 COAT $42.00 and E22 SCARF $18.00 at one timestamp | $60.00 eligible; Verified |
| Wrong parcel | E31 expects PK-088 but arrived as PK-089 | $0.00 eligible; $42.00 held; Needs evidence |

`src/samples.js` holds these fictional fixtures. `src/app.js` calls the pure core and renders the page; all assets use relative classic-script/CSS paths and work through `file://` without a server or network.

- **Inspect evidence / I:** show the comparison panel. Selecting a return row invokes the same action.
- **Recalculate / R:** reveal the eligible preview after inspection. Disabled before inspection.
- **Reset / X:** restore the current case to its initial unreviewed state; switching cases also resets.
- Persistent `sample data` label, `USD · fictional order` and `Preview only. No refund is issued. Original records stay intact.` keep the scope explicit.
- Text labels Duplicate, Verified and Needs evidence survive Quiet view and reduced motion. Native buttons, focus indicators and a live status region support keyboard review.
- All four desktop states fit 1440 × 1024; a 375px layout has no horizontal page overflow.

---

## 3. Test suite (`tests/*.test.js`)

Uses the Node built-in test runner:

```
npm test  →  node --test tests/*.test.js
```

**Test coverage areas:**

| ID | Area |
|---|---|
| T-01 | Exact E17 replay: second arrival → `Duplicate`; `totalCents` = 4200 |
| T-02 | Distinct items at same timestamp: both `Verified`; `totalCents` = 6000 |
| T-03 | Package mismatch: event → `Needs evidence`; `totalCents` = 0 |
| T-04 | Conflict hold: same event ID, different `amountCents` → all group `Needs evidence` |
| T-05 | Per-item cap: sum > `paidCents` → `totalCents` capped, no row mislabelled `Duplicate` |
| T-06 | Invalid `amountCents` (negative, fractional, unsafe) → `Needs evidence` |
| T-07 | Missing required field → `Needs evidence` |
| T-08 | Unknown `itemId` → `Needs evidence` |
| T-09 | Independent valid item proceeds when sibling is held |
| T-10 | Mutation guard: input arrays unchanged after call |
| T-11 | Determinism: two calls with identical input produce identical output |
| T-12 | Replay multiplicity > 2: only first kept; all others `Duplicate` |
| T-13 | Aggregate status is `'Needs evidence'` when any row holds; `'Verified'` when all clear |
| T-14 | No dedup by time: same timestamp ≠ duplicate |
| T-15 | No dedup by amount: same `amountCents` ≠ duplicate |
| A-01 | Conflict group including pre-invalid variant (pkg mismatch) must hold whole group |
| A-01b | Conflict group including pre-invalid variant (bad amountCents) must hold whole group |
| A-01c | Sibling item is still eligible when a different-ID conflict is held |
| A-02 | `null`/`undefined` input, null event, null order, empty events all handled without throwing |
| A-03 | `'__proto__'` and `'hasOwnProperty'` item/event IDs do not corrupt state |
| A-04 | Numeric event IDs and whitespace-only timestamps require evidence; no eligibility |
| A-05 | Duplicate `item.id` values in `order.items` produce safe, documented behaviour |
| A-06 | Aggregate overflow of `Number.MAX_SAFE_INTEGER` is detected; result is `Needs evidence` not silent imprecision |
| A-07 | Cap allocation is deterministic (id-sorted) regardless of arrival order; `eligibleCents` present on every row |
| A-08 | Missing order/events: Needs evidence, zero eligible, explicit errors |
| A-09 | Valid exact-replay and independently held event for same item are independent |
| A-10 | Conflict where only `itemId` differs within same event ID |
| A-11 | Invalid `amountCents` (NaN, Infinity) never produces NaN/Infinity in aggregates |
| A-12 | Conflict where only `timestamp` differs within same event ID |

---

## 4. File layout

```text
app/
├── .kiro/specs/ghost-receipt/{requirements,design,tasks}.md
├── .kiro/steering/refund-rules.md
├── .kiro/hooks/test-on-save.json
├── .kiro/evidence/                 # regression, browser and save-hook evidence
├── src/{reconcile,samples,app}.js
├── tests/reconcile*.test.js        # four test files
├── scripts/verify-ui.cjs
├── shots/                         # six 1440 × 1024 investigation images
├── index.html
├── styles.css
├── package.json
├── KIRO_LOG.md
├── README.md
└── LICENSE
```

## Final verification

`npm test`: 84 passed, 0 failed (82 Kiro-authored cases, 2 coordinator time regressions). Turn-4 tests cover all six permutations of four three-event fixtures, repeat counts 1–10 in four arrangements, exact malformed-input holds, safe caps and aggregate overflow. Coordinator browser check: 59 assertions passed. See `KIRO_LOG.md` and `.kiro/evidence/` for dated source evidence and the before/after test runs.

The single canonical `PostFileSave` hook invokes `npm test` for JS under `src/` or `tests/`. This run verified the hook configuration. The v2 save probe is documented in the development record.


## V2 verified design alignment (coordinator)

Case 01 uses pending → paired evidence → recalculated exclusion → reset. Both source/replay rows remain visible and carry explicit amount roles. The casebook phase tracks this state; the clue stays a ghost before inspection. Case 04 reuses A-01 decision fields, shows both actual packages, holds both $20 arrivals and previews $0 against the original $50 payment. The calculation compares UTC whole seconds plus all fractional digits, followed by deterministic tie fields including raw timestamp text. The coordinator did not edit the reconciliation implementation.

Current validation: 124 calculation tests, 110 browser assertions, zero failures; six app PNGs. The 84-test/59-browser-assertion paragraphs above describe v1 history. Existing PostFileSave configuration is unchanged; actual v1 (84) and v2 (124) one-invocation proofs are preserved separately. See KIRO_LOG.md for exact authorship and source runs.

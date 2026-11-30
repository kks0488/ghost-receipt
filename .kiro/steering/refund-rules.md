---
inclusion: always
---

# Ghost Receipt – Refund Reconciliation Rules

> **Sample data notice:** All order IDs, event IDs, item names, and monetary amounts referenced in this project are fictional. No real transactions, customers, or payment systems are involved.

These rules govern every code file, test, and UI copy in the Ghost Receipt project. They are non-negotiable constraints; do not relax them without an explicit, documented decision.

---

## Money

- Claim/payment inputs are positive safe integer cents (`Number.isSafeInteger(v) && v > 0`). Output aggregates and eligibleCents are safe nonnegative integer cents.
- Never use floating-point arithmetic for monetary computation. Use BigInt internally for exact multiplication, sums and integer division; expose safe Number cents at the API boundary.
- Reject any `amountCents` value that is negative, zero, fractional (`v !== Math.trunc(v)`), or exceeds `Number.MAX_SAFE_INTEGER`. Mark the owning event `Needs evidence`.
- The same validation applies to `paidCents` on order items. A malformed `paidCents` makes all events for that item `Needs evidence`.

---

## Deduplication

- **Exact retransmission** (same event ID, identical business payload: `itemId`, `amountCents`, `packageId`, `timestamp`): count once, mark extras `Duplicate`.
- **Conflict** (same event ID, any business-payload field differs): mark the entire group `Needs evidence`. Do not count any amount from a conflicting group.
- **Never deduplicate by timestamp or amount.** Two events at the same time or for the same amount are independent if their IDs differ.
- Payload comparison is field-by-field on the four business fields. JSON key order and arrival order are irrelevant.

---

## Per-item cap

- Eligible refund for any item cannot exceed `order.items[i].paidCents`.
- When the cap applies, record `capReductionCents` in the aggregate. Do **not** relabel capped-excess as `Duplicate` — it is a cap reduction, not a ghost copy.

---

## Status labels

The only valid per-row status strings are:

| String | Meaning |
|---|---|
| `'Verified'` | Cleared record; only eligibleCents contributes, subject to the aggregate hold/overflow result. |
| `'Duplicate'` | Exact retransmission; amount not counted again. |
| `'Needs evidence'` | Conflicting payload, package mismatch, validation failure, or unknown item reference. Amount held. |

Aggregate `status` is `'Needs evidence'` if any row is held, top-level shape is malformed or an aggregate overflows. Otherwise it is `'Verified'`. Global overflow zeros all monetary aggregates and per-row eligibility with explicit diagnostics.

---

## Module constraints

- `src/reconcile.js` has **zero runtime dependencies**.
- It must work as a classic browser `<script>` loaded via `file://` (no ES modules, no `import`, no `fetch`, no CDN) **and** as a CommonJS module in Node.js.
- Use the UMD wrapper pattern described in `design.md §1.4`.

---

## UI copy rules

- Always display the persistent **"sample data"** label and the fictional-order context.
- Always display: **"Preview only. No refund is issued. Original records stay intact."**
- Never use copy that implies a refund was sent, submitted, or processed by any external system.
- Status labels must be legible as plain text. Colour and animation may supplement but never replace text.

---

## Test rules

- `npm test` resolves to `node --test tests/*.test.js` (Node built-in runner, no Mocha/Jest/Vitest).
- Every test file that contains monetary fixtures must include the inline comment `// SAMPLE DATA` adjacent to those fixtures.
- Tests must import reconcile via `require('../src/reconcile')` only — no direct function access that bypasses the module boundary.

---

## Invariants (do not break these)

1. `reconcile()` never mutates its input.
2. `reconcile()` is deterministic: identical inputs → identical outputs.
3. Output rows sort by actual UTC instant, then ID and deterministic classification/business-field ties. Require a valid zoned ISO datetime, not an ambiguous local date.
4. Gross sums valid safe positive amountCents regardless of row status; invalid monetary values contribute zero. Unsafe aggregates follow the explicit zero-and-error path.
5. For representable fixtures, total + duplicate + held + cap reduction = gross. All public aggregates and row eligibility remain safe nonnegative integers.

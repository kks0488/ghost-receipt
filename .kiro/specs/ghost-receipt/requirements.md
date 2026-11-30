# Ghost Receipt – Requirements

> **Sample data notice:** All order IDs, event IDs, amounts, and merchant names used throughout this project are fictional and exist solely for demonstration purposes. No real transactions, customers, or refunds are represented.

## Context

Ghost Receipt is a Kiroween 2026 Costume Contest entry. A small merchant reviews fictional return evidence on a single static offline screen before approving a refund. The Halloween theme explains duplicate records as "ghost copies" — phantom retransmissions of a return event that must be identified and collapsed before any amount is released.

The tool is practical first. Text-based status labels (`Duplicate`, `Verified`, `Needs evidence`) must convey meaning without colour or motion.

---

## Functional Requirements (EARS style)

### REQ-01 – Exact-replay deduplication

**WHEN** the system receives two or more return events that share the same event ID and have identical business payloads (itemId, amountCents, packageId, timestamp),  
**THEN** the system SHALL count that event exactly once and mark every additional arrival as `Duplicate`.

*Linked tasks: TASK-03, TASK-05*

---

### REQ-02 – Conflict hold

**WHEN** two or more return events share the same event ID but differ in any business-payload field (itemId, amountCents, packageId, or timestamp),  
**THEN** the system SHALL mark every event in that conflicting-ID group as `Needs evidence` and SHALL NOT include any of their amounts in the eligible total.

This applies even when only some arrivals within the group would otherwise fail pre-validation (e.g. one arrival has a package mismatch). The whole group is held because the payloads are conflicting.

*Linked tasks: TASK-03, TASK-05*

---

### REQ-03 – Independent valid items

**WHEN** a return event for one item is held or duplicated,  
**THEN** the system SHALL still evaluate all other return events for different items independently, and eligible amounts SHALL count toward the total.

*Linked tasks: TASK-03, TASK-05*

---

### REQ-04 – Per-item payment cap

**WHEN** the sum of eligible return amounts for a given item exceeds the original payment recorded in the order for that item,  
**THEN** the system SHALL cap the eligible amount at the original `paidCents` value and SHALL report the reduction separately; it SHALL NOT label the excess as `Duplicate`.

*Linked tasks: TASK-03, TASK-05, TASK-06*

---

### REQ-05 – Package mismatch hold

**WHEN** a return event references a `packageId` that does not match the `packageId` recorded for that item in the order,  
**THEN** the system SHALL mark that event as `Needs evidence`.

*Linked tasks: TASK-03, TASK-05*

---

### REQ-06 – Invalid / missing reference hold

**WHEN** a return event references an `itemId` that does not exist in the order,  
**OR WHEN** a return event contains a negative, fractional, or unsafe-integer `amountCents` value,  
**OR WHEN** any required field (id, itemId, amountCents, packageId, timestamp) is missing or null,  
**THEN** the system SHALL mark that event as `Needs evidence`.

*Linked tasks: TASK-03, TASK-05*

---

### REQ-07 – Aggregate status

**WHEN** any event in the result set carries the status `Needs evidence`,  
**THEN** the aggregate `status` field of the reconciliation result SHALL be `'Needs evidence'`.  
**OR WHEN** malformed top-level shape or aggregate overflow is detected, the aggregate status SHALL be `'Needs evidence'`. Otherwise it SHALL be `'Verified'`.

(`Duplicate`-only results aggregate as `'Verified'` because all evidence is accounted for.)

*Linked tasks: TASK-03, TASK-06*

---

### REQ-08 – Money in safe integer cents

**WHEN** processing any monetary value,  
**THEN** the system SHALL compute it exactly using integer cents (BigInt internally) and expose only safe Number monetary aggregates; unsafe aggregate sums SHALL take REQ-14 rather than use floating-point rounding.

*Linked tasks: TASK-03*

---

### REQ-09 – Business-payload comparison

**WHEN** determining whether two events with the same ID are exact replays or conflicts,  
**THEN** the system SHALL compare business content (itemId, amountCents, packageId, timestamp) field-by-field and SHALL NOT use arrival order, JSON key order, or object identity.

*Linked tasks: TASK-03*

---

### REQ-10 – No time/amount deduplication

**WHEN** two or more events share the same timestamp or the same amountCents value but have different event IDs,  
**THEN** the system SHALL NOT treat them as duplicates; each SHALL be evaluated independently.

*Linked tasks: TASK-03, TASK-05*

---

### REQ-11 – Nonmutating deterministic output

**WHEN** `reconcile()` is called with any valid input,  
**THEN** it SHALL return a new result object without modifying its input arguments, and repeated calls with the same input SHALL produce identical output with rows in a stable sort order.

*Linked tasks: TASK-03, TASK-07*

---

### REQ-12 – Conservative handling of malformed input

**WHEN** the input contains extra unknown fields, out-of-order arrays, or additional unexpected data,  
**THEN** the system SHALL NOT throw; it SHALL process recognised fields and mark unresolvable events as `Needs evidence`.

**WHEN** the top-level input is `null`, `undefined`, or not an object,  
**THEN** `reconcile()` SHALL return a zero-eligibility `Needs evidence` result rather than throwing.

**WHEN** an individual event entry within the events array is `null` or `undefined`,  
**THEN** that entry SHALL be treated as a missing-field event and appear in `rows` as `Needs evidence` rather than causing a crash.

*Linked tasks: TASK-03*

---

### REQ-13 – Prototype-safe identifier handling

**WHEN** `order.items` contains an item whose `id` is a JavaScript prototype-critical string (e.g. `'__proto__'`, `'hasOwnProperty'`),  
**THEN** the system SHALL NOT corrupt the JavaScript prototype chain or shadow any built-in methods, and SHALL return a result with correct aggregates as safe integers.

*Linked tasks: TASK-03*

---

### REQ-14 – Aggregate integer safety

**WHEN** the sum of `amountCents` values across all events would exceed `Number.MAX_SAFE_INTEGER`,  
**THEN** the system SHALL detect the overflow, force the aggregate `status` to `'Needs evidence'`, include an `errors` field with an explicit diagnostic, and return `0` for all monetary aggregates rather than silently returning an imprecise floating-point value.

**WHEN** an event has an invalid (non-numeric, NaN, Infinity) `amountCents`,  
**THEN** that entry SHALL contribute `0` to the `grossCents` accumulation so that aggregates remain finite.

*Linked tasks: TASK-03*

---

### REQ-15 – Duplicate item ID in order

**WHEN** `order.items` contains two or more entries with the same `id`,  
**THEN** the system SHALL mark all events for that `id` as `Needs evidence` rather than silently applying a last-write-wins cap from the second definition.

*Linked tasks: TASK-03*

---

### REQ-16 – Per-row eligibleCents

**WHEN** `reconcile()` returns its result,  
**THEN** every entry in `rows` SHALL include an `eligibleCents` field: the actual eligible amount for `Verified` rows (after proportional cap if applied), and `0` for `Duplicate` and `Needs evidence` rows. Aggregate overflow SHALL zero all row eligibility, including otherwise Verified rows.

*Linked tasks: TASK-03*

---

### REQ-17 – Deterministic cap allocation

**WHEN** the per-item cap requires distributing `paidCents` proportionally across multiple candidate events,  
**THEN** remainder cents SHALL be allocated starting from the event with the lexicographically smallest `id`, so that the per-row `eligibleCents` values are identical regardless of input arrival order.

*Linked tasks: TASK-03*

---

### REQ-18 – Strict identity and chronological time

**WHEN** the input shape, identities or timestamp is malformed, **THEN** the system SHALL hold the affected claim; malformed top-level shape SHALL return zero eligibility with errors. Identifiers SHALL be nonblank strings. Timestamps SHALL be valid ISO datetimes with an explicit timezone and a possible calendar date. **WHEN** ordering valid records, **THEN** the system SHALL compare actual UTC instants, with deterministic ties independent of input arrival order.

*Linked tasks: TASK-03, TASK-07; tests: B-01–B-05 and reconcile-time.test.js.*

---

## Non-functional Requirements

### REQ-NF-01 – No dependencies

The reconcile module (`src/reconcile.js`) SHALL have zero runtime dependencies. It SHALL run as a classic browser `<script>` loaded via `file://` (no ES modules, no `fetch`, no CDN) and simultaneously as a CommonJS module in Node.js.

### REQ-NF-02 – Single-screen offline UI

The UI SHALL be a single static page with local assets that works offline, including direct file:// access. It SHALL show a persistent `sample data` label. It SHALL present three user actions: **Inspect evidence**, **Recalculate preview**, and **Reset**. Keyboard shortcuts SHALL be I, R and X; recalculate SHALL remain unavailable before inspection.

### REQ-NF-03 – Colour/motion independence

All status values (`Duplicate`, `Verified`, `Needs evidence`) SHALL be legible as plain text. No status SHALL be communicated by colour or animation alone.

### REQ-NF-04 – No real-refund claim

The UI SHALL never display language implying that a real refund was sent, processed, or submitted to any payment system.

---

## Four illustrative scenarios (sample data)

> All figures are fictional.

| Scenario | Description | Expected `totalCents` |
|---|---|---|
| **E17 Replay** | Event E17 arrives twice with identical payload (`itemId: "COAT"`, `amountCents: 4200`, `packageId: "PK-042"`). Second arrival is `Duplicate`; total = $42. Without dedup total would be $84. | 4200 |
| **Same-timestamp distinct** | Events E21 (`itemId: "COAT"`, 4200 ¢) and E22 (`itemId: "SCARF"`, 1800 ¢) share the same timestamp but different IDs and items. Both are `Verified`; total = $60. | 6000 |
| **Package mismatch** | Event E31 references `packageId: "PK-089"` but order records `packageId: "PK-088"` for that item. E31 is `Needs evidence`; refund held. | 0 |

| **A-01 conflict** | Same EX/I1 and timestamp, PKG-A versus PKG-WRONG, 2000 cents per claim against a 5000-cent payment. Both held; gross/held = 4000. | 0 |

Coordinator completion alignment: Kiro created these requirements and corrected REQ-02/REQ-13–17; the coordinator recorded the final turn-4 validation/time contract and actual UI wording here. Historical v1 core: 84 tests passed. Current v2: 124 passed, zero failed.


## V2 acceptance additions

- First-case list and arrival rows SHALL withhold their decision until inspection. A ghost clue SHALL remain clickable. Inspection SHALL reveal both SOURCE and REPLAY with paired emphasis. Recalculation SHALL label the preserved $42 and excluded $42 on their respective rows, with matching references in the proof panel. Reset/case switching SHALL reseal the case.
- A fourth, runnable A-01 example SHALL preserve both conflicting $20 arrivals as Needs evidence and show $0 eligible, using each row's actual package and 10:00:00 event time. Original payment SHALL be $50 as in the original regression.
- REQ-18 chronological ordering SHALL compare every fractional-second digit, with UTC offsets normalized and no fixed precision cutoff. Equal instants SHALL use deterministic business fields and a final raw timestamp tie break. Neither input permutations nor equivalent textual time representations SHALL introduce nondeterministic row order. Monetary rules are unchanged.
- Evidence SHALL distinguish observed save-hook runs from explicit shell tests. Recorded proof is in KIRO_LOG.md and the save-hook-v1/v2 evidence directories.

These v2 alignment notes were written by the coordinator after verification; they are not attributed to Kiro.

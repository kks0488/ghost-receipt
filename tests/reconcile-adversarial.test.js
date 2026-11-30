'use strict';
/**
 * Ghost Receipt – tests/reconcile-adversarial.test.js
 * Adversarial regression tests targeting boundary conditions not covered
 * by the original 21-test suite.  Node built-in test runner.
 *
 * Run with: npm test
 *
 * SAMPLE DATA – All order IDs, event IDs, item names and monetary amounts
 * in this file are fictional.  No real transactions are represented.
 */

const { test } = require('node:test');
const assert   = require('node:assert/strict');
const { reconcile } = require('../src/reconcile');

// ─── Helpers ────────────────────────────────────────────────────────────────

function ev(id, itemId, amountCents, packageId, timestamp) {
  // SAMPLE DATA
  return { id, itemId, amountCents, packageId, timestamp };
}

function assertIdentity(result, label) {
  const lhs = result.totalCents + result.duplicateCents +
              result.heldCents  + result.capReductionCents;
  assert.equal(lhs, result.grossCents,
    `Accounting identity failed (${label}): ${lhs} !== grossCents ${result.grossCents}`);
}

function assertSafeInt(v, label) {
  assert.equal(typeof v, 'number', `${label} must be a number`);
  assert.ok(Number.isFinite(v), `${label} must be finite (got ${v})`);
  assert.ok(Number.isSafeInteger(v), `${label} must be a safe integer (got ${v})`);
  assert.ok(v >= 0, `${label} must be >= 0 (got ${v})`);
}

// ─── A-01  Conflict-group includes pre-invalid variants ──────────────────────
// Same event ID arrives twice: once valid, once with a package mismatch.
// The two arrivals have different packageId → conflicting payloads.
// WHOLE GROUP must be Needs evidence, not one Verified + one Needs evidence.
test('A-01: conflict group must include pre-invalid variant (pkg mismatch)', () => {
  // SAMPLE DATA
  const order = {
    id: 'ORD-A01',
    items: [{ id: 'I1', name: 'Widget', paidCents: 5000, packageId: 'PKG-A' }]
  };
  const events = [
    ev('EX', 'I1', 2000, 'PKG-A',   '2026-10-31T10:00:00Z'), // valid
    ev('EX', 'I1', 2000, 'PKG-WRONG','2026-10-31T10:00:00Z')  // pkg mismatch → pre-invalid
  ];
  const result = reconcile({ order, events });

  // Both arrivals share ID EX but differ in packageId — conflict.
  // No amount should be eligible.
  assert.equal(result.totalCents, 0,
    'conflicting group including pre-invalid variant must hold all amounts');
  assert.equal(result.status, 'Needs evidence',
    'aggregate status must be Needs evidence');
  assert.ok(result.rows.every(r => r.status === 'Needs evidence'),
    'every row in a conflicting group must be Needs evidence');
  assertIdentity(result, 'A-01');
});

// A-01b: conflict with pre-invalid due to invalid amountCents (not pkg mismatch)
test('A-01b: conflict group includes pre-invalid variant (bad amountCents)', () => {
  // SAMPLE DATA
  const order = {
    id: 'ORD-A01B',
    items: [{ id: 'I1', name: 'Widget', paidCents: 5000, packageId: 'PKG-A' }]
  };
  // EY arrives with two copies: one valid, one with invalid amountCents.
  // They share the same id but different amountCents → conflict.
  const events = [
    ev('EY', 'I1', 2000, 'PKG-A', '2026-10-31T10:00:00Z'), // valid
    { id: 'EY', itemId: 'I1', amountCents: -1, packageId: 'PKG-A', timestamp: '2026-10-31T10:00:00Z' } // invalid
    // SAMPLE DATA
  ];
  const result = reconcile({ order, events });

  assert.equal(result.totalCents, 0,
    'conflicting group with bad amountCents variant must hold all amounts');
  assert.equal(result.status, 'Needs evidence');
  assert.ok(result.rows.every(r => r.status === 'Needs evidence'),
    'both rows must be Needs evidence');
  assertIdentity(result, 'A-01b');
});

// A-01c: same ID, valid + invalid amountCents, independent sibling still eligible
test('A-01c: sibling item is still eligible when different-ID conflict is held', () => {
  // SAMPLE DATA
  const order = {
    id: 'ORD-A01C',
    items: [
      { id: 'I1', name: 'Widget', paidCents: 5000, packageId: 'PKG-A' },
      { id: 'I2', name: 'Gadget', paidCents: 3000, packageId: 'PKG-B' }
    ]
  };
  const events = [
    ev('EX', 'I1', 2000, 'PKG-A',    '2026-10-31T10:00:00Z'), // EX valid
    ev('EX', 'I1', 2000, 'PKG-WRONG','2026-10-31T10:00:00Z'), // EX conflict
    ev('EZ', 'I2', 1500, 'PKG-B',    '2026-10-31T10:00:00Z')  // independent, valid
  ];
  const result = reconcile({ order, events });

  // EX group held, EZ Verified
  const exRows = result.rows.filter(r => r.id === 'EX');
  const ezRow  = result.rows.find(r => r.id === 'EZ');
  assert.ok(exRows.every(r => r.status === 'Needs evidence'), 'EX rows must be held');
  assert.equal(ezRow.status, 'Verified', 'sibling EZ must still be Verified');
  assert.equal(result.totalCents, 1500, 'only EZ amount eligible');
  assertIdentity(result, 'A-01c');
});

// ─── A-02  Null / undefined / malformed top-level input ─────────────────────
test('A-02a: reconcile(null) must not throw; returns Needs evidence', () => {
  let result;
  assert.doesNotThrow(() => { result = reconcile(null); },
    'reconcile(null) must not throw');
  assert.equal(result.status, 'Needs evidence');
  assert.equal(result.totalCents, 0);
  assertSafeInt(result.grossCents, 'grossCents');
  assertSafeInt(result.totalCents, 'totalCents');
});

test('A-02b: reconcile(undefined) must not throw; returns Needs evidence', () => {
  let result;
  assert.doesNotThrow(() => { result = reconcile(undefined); },
    'reconcile(undefined) must not throw');
  assert.equal(result.status, 'Needs evidence');
  assert.equal(result.totalCents, 0);
});

test('A-02c: reconcile({}) must not throw; returns Needs evidence with zero totals', () => {
  let result;
  assert.doesNotThrow(() => { result = reconcile({}); });
  // {} has neither order nor events — both are required. Must be Needs evidence.
  assert.equal(result.status, 'Needs evidence',
    'reconcile({}) must be Needs evidence (missing order and events)');
  assert.equal(result.totalCents, 0);
  assert.ok(Array.isArray(result.errors) && result.errors.length > 0,
    'reconcile({}) must have non-empty errors array');
  assertSafeInt(result.grossCents, 'grossCents');
});

test('A-02d: null event in events array must not throw; treated as Needs evidence row', () => {
  // SAMPLE DATA
  const order = {
    id: 'ORD-A02D',
    items: [{ id: 'I1', name: 'Widget', paidCents: 5000, packageId: 'PKG-A' }]
  };
  let result;
  assert.doesNotThrow(() => {
    result = reconcile({ order, events: [null] });
  }, 'null event must not throw');
  // A null event is not a valid event object — it should be held.
  if (result.rows.length > 0) {
    assert.ok(result.rows.every(r => r.status === 'Needs evidence'),
      'null event row must be Needs evidence');
  }
  assert.equal(result.totalCents, 0);
});

test('A-02e: null order must not throw; returns Needs evidence', () => {
  // SAMPLE DATA
  const events = [ev('E1', 'I1', 500, 'PKG-A', '2026-10-31T10:00:00Z')]; // SAMPLE DATA
  let result;
  assert.doesNotThrow(() => {
    result = reconcile({ order: null, events });
  });
  assert.equal(result.totalCents, 0);
});

test('A-02f: explicit valid order + events:[] returns Verified with zero totals', () => {
  // SAMPLE DATA
  const order = {
    id: 'ORD-EMPTY',
    items: [{ id: 'I1', name: 'Widget', paidCents: 5000, packageId: 'PKG-A' }]
  };
  const result = reconcile({ order, events: [] });
  assert.equal(result.status, 'Verified', 'no events → Verified');
  assert.equal(result.totalCents, 0);
  assert.equal(result.grossCents, 0);
  assert.equal(result.rows.length, 0);
  assertIdentity(result, 'A-02f');
});

// ─── A-03  Prototype-pollution keys ─────────────────────────────────────────
test('A-03a: item with id "__proto__" must not corrupt the prototype', () => {
  // SAMPLE DATA
  const order = {
    id: 'ORD-A03',
    items: [
      { id: '__proto__', name: 'Ghost', paidCents: 1000, packageId: 'PKG-A' }
    ]
  };
  const events = [
    ev('E1', '__proto__', 500, 'PKG-A', '2026-10-31T10:00:00Z') // SAMPLE DATA
  ];
  let result;
  assert.doesNotThrow(() => { result = reconcile({ order, events }); },
    '__proto__ item id must not throw');
  // After the call the plain object prototype must still be intact.
  const probe = {};
  assert.equal(probe.paidCents, undefined,
    'Object prototype must not have been polluted with paidCents');
  // The result aggregates must all be safe integers.
  assertSafeInt(result.grossCents, 'grossCents');
  assertSafeInt(result.totalCents, 'totalCents');
  assertSafeInt(result.heldCents, 'heldCents');
  assertSafeInt(result.duplicateCents, 'duplicateCents');
  assertSafeInt(result.capReductionCents, 'capReductionCents');
  assertIdentity(result, 'A-03a');
});

test('A-03b: item with id "hasOwnProperty" must not break lookups', () => {
  // SAMPLE DATA
  const order = {
    id: 'ORD-A03B',
    items: [
      { id: 'hasOwnProperty', name: 'Ghost', paidCents: 1000, packageId: 'PKG-A' }
    ]
  };
  const events = [
    ev('E1', 'hasOwnProperty', 500, 'PKG-A', '2026-10-31T10:00:00Z') // SAMPLE DATA
  ];
  let result;
  assert.doesNotThrow(() => { result = reconcile({ order, events }); });
  assertSafeInt(result.grossCents, 'grossCents');
  assertIdentity(result, 'A-03b');
});

// ─── A-04  Blank / non-string identifiers ───────────────────────────────────
test('A-04a: event id of 0 (number) must be Needs evidence', () => {
  // SAMPLE DATA
  const order = {
    id: 'ORD-A04',
    items: [{ id: 'I1', name: 'Widget', paidCents: 5000, packageId: 'PKG-A' }]
  };
  const events = [
    { id: 0, itemId: 'I1', amountCents: 500, packageId: 'PKG-A', timestamp: '2026-10-31T10:00:00Z' }
    // SAMPLE DATA
  ];
  const result = reconcile({ order, events });
  // id=0 is a number, not a non-empty string — must be treated as invalid.
  assert.equal(result.rows[0].status, 'Needs evidence',
    'id=0 (number) must be Needs evidence');
  assert.equal(result.totalCents, 0, 'id=0 must not contribute to totalCents');
  assertSafeInt(result.grossCents, 'grossCents');
  assertSafeInt(result.totalCents, 'totalCents');
  assertIdentity(result, 'A-04a');
});

test('A-04b: whitespace-only timestamp must be Needs evidence', () => {
  // SAMPLE DATA
  const order = {
    id: 'ORD-A04B',
    items: [{ id: 'I1', name: 'Widget', paidCents: 5000, packageId: 'PKG-A' }]
  };
  const events = [
    ev('E1', 'I1', 500, 'PKG-A', '   ') // SAMPLE DATA – blank timestamp
  ];
  const result = reconcile({ order, events });
  // A whitespace-only timestamp is not a valid ISO 8601 string.
  assert.equal(result.rows[0].status, 'Needs evidence',
    'whitespace-only timestamp must be Needs evidence');
  assert.equal(result.totalCents, 0, 'whitespace timestamp must not contribute to totalCents');
  assertSafeInt(result.grossCents, 'grossCents');
  assertIdentity(result, 'A-04b');
});

// ─── A-05  Duplicate order item IDs ─────────────────────────────────────────
test('A-05: duplicate item IDs in order.items — behaviour must be safe', () => {
  // SAMPLE DATA
  // Two items with id 'I1' — different paidCents.  The second silently
  // overwrites the first in a plain object map, changing the cap.
  const order = {
    id: 'ORD-A05',
    items: [
      { id: 'I1', name: 'Widget-v1', paidCents: 1000, packageId: 'PKG-A' },
      { id: 'I1', name: 'Widget-v2', paidCents: 9000, packageId: 'PKG-A' }
    ]
  };
  const events = [
    ev('E1', 'I1', 800, 'PKG-A', '2026-10-31T10:00:00Z') // SAMPLE DATA
  ];
  const result = reconcile({ order, events });
  // With duplicate item IDs, the cap is ambiguous (1000 or 9000?).
  // Acceptable outcomes:
  //   (a) treat the event as Needs evidence (safest)
  //   (b) use the first definition consistently (documented choice)
  // What is NOT acceptable: silently using the second (last-write-wins) without
  // documentation, or producing unsafe-integer or NaN aggregates.
  assert.doesNotThrow(() => reconcile({ order, events }));
  assertSafeInt(result.grossCents, 'grossCents');
  assertSafeInt(result.totalCents, 'totalCents');
  assertSafeInt(result.heldCents, 'heldCents');
  assertIdentity(result, 'A-05');
  // Duplicate item IDs make the item ambiguous — events for that item must be held.
  assert.equal(result.totalCents, 0, 'A-05: ambiguous item id must hold all events');
  assert.equal(result.status, 'Needs evidence', 'A-05: ambiguous item id → Needs evidence');
});

// ─── A-06  Aggregate integer overflow ───────────────────────────────────────
test('A-06: many large-amount events must not produce non-safe-integer aggregates', () => {
  // SAMPLE DATA
  // Create enough events to overflow Number.MAX_SAFE_INTEGER when summed.
  // Each event is for a different item so no cap is applied.
  // We use two events each for half MAX_SAFE_INTEGER — sum exceeds MAX_SAFE_INTEGER.
  const halfMax = Math.floor(Number.MAX_SAFE_INTEGER / 2); // 4503599627370495
  const order = {
    id: 'ORD-OVERFLOW',
    items: [
      { id: 'IA', name: 'Ghost-A', paidCents: halfMax, packageId: 'PKG-A' },
      { id: 'IB', name: 'Ghost-B', paidCents: halfMax, packageId: 'PKG-B' },
      { id: 'IC', name: 'Ghost-C', paidCents: halfMax, packageId: 'PKG-C' }
    ]
  };
  // SAMPLE DATA
  const events = [
    ev('EA', 'IA', halfMax, 'PKG-A', '2026-10-31T10:00:00Z'),
    ev('EB', 'IB', halfMax, 'PKG-B', '2026-10-31T10:01:00Z'),
    ev('EC', 'IC', halfMax, 'PKG-C', '2026-10-31T10:02:00Z')
    // sum = 3 * halfMax ≈ 1.35e16, which exceeds MAX_SAFE_INTEGER (9.007e15)
  ];
  const result = reconcile({ order, events });
  // The implementation must NOT silently return a non-safe-integer aggregate.
  // Acceptable outcomes:
  //   (a) return Needs evidence with an explicit diagnostic, zeroing the unsafe total
  //   (b) use BigInt internally and return a safe serialisable value
  // What is NOT acceptable: returning NaN, Infinity, or a silently imprecise float.
  assert.ok(Number.isFinite(result.grossCents),
    `grossCents must be finite, got ${result.grossCents}`);
  assert.ok(Number.isFinite(result.totalCents),
    `totalCents must be finite, got ${result.totalCents}`);
  assert.ok(result.grossCents >= 0,
    `grossCents must be >= 0, got ${result.grossCents}`);
  // If unsafe, it should NOT silently claim Verified with wrong numbers
  if (!Number.isSafeInteger(result.grossCents)) {
    assert.equal(result.status, 'Needs evidence',
      'unsafe aggregate grossCents must trigger Needs evidence, not Verified');
  }
  assertIdentity(result, 'A-06');
});

// A-06b: a single event at MAX_SAFE_INTEGER amount (valid) must work correctly
test('A-06b: single event at MAX_SAFE_INTEGER amount processes correctly', () => {
  // SAMPLE DATA
  const max = Number.MAX_SAFE_INTEGER; // 9007199254740991
  const order = {
    id: 'ORD-MAXAMT',
    items: [{ id: 'I1', name: 'BigWidget', paidCents: max, packageId: 'PKG-A' }]
  };
  const events = [ev('E1', 'I1', max, 'PKG-A', '2026-10-31T10:00:00Z')]; // SAMPLE DATA
  const result = reconcile({ order, events });
  assert.equal(result.rows[0].status, 'Verified');
  assert.equal(result.totalCents, max);
  assert.equal(result.grossCents, max);
  assertSafeInt(result.totalCents, 'totalCents');
  assertSafeInt(result.grossCents, 'grossCents');
  assertIdentity(result, 'A-06b');
});

// ─── A-07  Cap allocation must be deterministic (order-independent) ──────────
test('A-07a: cap eligible amounts are deterministic regardless of arrival order', () => {
  // SAMPLE DATA
  // Two events for same item, equal amountCents, cap is odd so one gets +1 cent.
  // The extra cent must always go to the event with the lexicographically smaller id.
  const order = {
    id: 'ORD-A07',
    items: [{ id: 'I1', name: 'Widget', paidCents: 101, packageId: 'PKG-A' }]
  };
  // EA and EB both claim 100 cents; cap is 101; proportional: each gets 50, +1 to first by id
  // With equal amounts: floor(100/200 * 101) = 50 each; 1 cent remainder → first by id sort
  const events1 = [
    ev('EA', 'I1', 100, 'PKG-A', '2026-10-31T10:00:00Z'), // SAMPLE DATA
    ev('EB', 'I1', 100, 'PKG-A', '2026-10-31T10:01:00Z')
  ];
  const events2 = [
    ev('EB', 'I1', 100, 'PKG-A', '2026-10-31T10:01:00Z'), // SAMPLE DATA – reversed
    ev('EA', 'I1', 100, 'PKG-A', '2026-10-31T10:00:00Z')
  ];
  const r1 = reconcile({ order, events: events1 });
  const r2 = reconcile({ order, events: events2 });

  assert.equal(r1.totalCents, 101, 'r1 total must equal cap');
  assert.equal(r2.totalCents, 101, 'r2 total must equal cap');

  // Find EA and EB rows in both results and check they have the same eligible amounts.
  // eligibleCents must be on each row.
  const r1EA = r1.rows.find(r => r.id === 'EA');
  const r1EB = r1.rows.find(r => r.id === 'EB');
  const r2EA = r2.rows.find(r => r.id === 'EA');
  const r2EB = r2.rows.find(r => r.id === 'EB');

  assert.equal(r1EA.eligibleCents, r2EA.eligibleCents,
    'EA eligible must be same regardless of arrival order');
  assert.equal(r1EB.eligibleCents, r2EB.eligibleCents,
    'EB eligible must be same regardless of arrival order');

  assertIdentity(r1, 'A-07a r1');
  assertIdentity(r2, 'A-07a r2');
});

test('A-07b: eligibleCents is present on every row', () => {
  // SAMPLE DATA
  const order = {
    id: 'ORD-A07B',
    items: [{ id: 'I1', name: 'Widget', paidCents: 5000, packageId: 'PKG-A' }]
  };
  const events = [
    ev('E1', 'I1', 2000, 'PKG-A',   '2026-10-31T10:00:00Z'), // SAMPLE DATA – Verified
    ev('E2', 'I1', 2000, 'PKG-A',   '2026-10-31T10:00:00Z'), // Duplicate of E1? No: different id
    ev('E3', 'I1', 2000, 'PKG-NOPE','2026-10-31T10:00:00Z'), // Needs evidence
    ev('E4', 'I1', 2000, 'PKG-A',   '2026-10-31T10:00:00Z'), // SAMPLE DATA
    ev('E4', 'I1', 2000, 'PKG-A',   '2026-10-31T10:00:00Z')  // Duplicate of E4
  ];
  const result = reconcile({ order, events });
  for (const row of result.rows) {
    assert.ok('eligibleCents' in row,
      `Row ${row.id} must have eligibleCents property`);
    assert.ok(typeof row.eligibleCents === 'number',
      `Row ${row.id} eligibleCents must be a number`);
    assert.ok(row.eligibleCents >= 0,
      `Row ${row.id} eligibleCents must be >= 0`);
  }
  assertIdentity(result, 'A-07b');
});

// ─── A-08  Missing-shape input returns structured error, not crash ───────────
test('A-08a: missing order field returns Needs evidence with zero eligible', () => {
  // SAMPLE DATA
  const events = [ev('E1', 'I1', 500, 'PKG-A', '2026-10-31T10:00:00Z')];
  let result;
  assert.doesNotThrow(() => { result = reconcile({ events }); });
  assert.equal(result.status, 'Needs evidence',
    'A-08a: missing order must be Needs evidence');
  assert.equal(result.totalCents, 0);
  assert.ok(Array.isArray(result.errors) && result.errors.length > 0,
    'A-08a: must have non-empty errors');
  assertSafeInt(result.grossCents, 'grossCents');
});

test('A-08b: missing events field returns Needs evidence with zero totals', () => {
  // SAMPLE DATA
  const order = {
    id: 'ORD-A08B',
    items: [{ id: 'I1', name: 'Widget', paidCents: 5000, packageId: 'PKG-A' }]
  };
  let result;
  assert.doesNotThrow(() => { result = reconcile({ order }); });
  assert.equal(result.status, 'Needs evidence',
    'A-08b: missing events must be Needs evidence');
  assert.equal(result.totalCents, 0);
  assert.ok(Array.isArray(result.errors) && result.errors.length > 0,
    'A-08b: must have non-empty errors');
  assertIdentity(result, 'A-08b');
});

// ─── A-09  Exact replay stays Verified even if sibling event for same item is held ──
test('A-09: valid exact-replay and held event for same item are independent', () => {
  // SAMPLE DATA
  // E1 is a valid event (Verified). E2 is a package-mismatch event (Needs evidence).
  // E3 is an exact replica of E1 (Duplicate). The Needs evidence E2 must not
  // contaminate E1/E3 — E1 stays Verified, E3 stays Duplicate.
  const order = {
    id: 'ORD-A09',
    items: [{ id: 'I1', name: 'Widget', paidCents: 5000, packageId: 'PKG-A' }]
  };
  const events = [
    ev('E1', 'I1', 2000, 'PKG-A',   '2026-10-31T10:00:00Z'), // SAMPLE DATA – Verified
    ev('E1', 'I1', 2000, 'PKG-A',   '2026-10-31T10:00:00Z'), // Duplicate of E1
    ev('E2', 'I1',  500, 'PKG-WRONG','2026-10-31T10:01:00Z') // Needs evidence
  ];
  const result = reconcile({ order, events });
  const e1Rows = result.rows.filter(r => r.id === 'E1');
  const e2Row  = result.rows.find(r => r.id === 'E2');
  const statuses = e1Rows.map(r => r.status).sort();
  assert.deepEqual(statuses, ['Duplicate', 'Verified'],
    'E1 group must have one Verified and one Duplicate');
  assert.equal(e2Row.status, 'Needs evidence');
  assert.equal(result.totalCents, 2000);
  assertIdentity(result, 'A-09');
});

// ─── A-10  Conflict detection: same ID, payload differs only in itemId ───────
test('A-10: conflict where only itemId differs within same event ID', () => {
  // SAMPLE DATA
  const order = {
    id: 'ORD-A10',
    items: [
      { id: 'I1', name: 'Widget-1', paidCents: 5000, packageId: 'PKG-A' },
      { id: 'I2', name: 'Widget-2', paidCents: 5000, packageId: 'PKG-A' }
    ]
  };
  // Same event ID, same amountCents and packageId, but different itemId
  const events = [
    ev('EX', 'I1', 2000, 'PKG-A', '2026-10-31T10:00:00Z'), // SAMPLE DATA
    ev('EX', 'I2', 2000, 'PKG-A', '2026-10-31T10:00:00Z')
  ];
  const result = reconcile({ order, events });
  assert.equal(result.totalCents, 0, 'conflicting itemId must hold the whole group');
  assert.ok(result.rows.every(r => r.status === 'Needs evidence'));
  assertIdentity(result, 'A-10');
});

// ─── A-11  NaN/Infinity must never appear in output aggregates ───────────────
test('A-11: invalid amountCents never produces NaN/Infinity in aggregates', () => {
  // SAMPLE DATA
  const order = {
    id: 'ORD-A11',
    items: [{ id: 'I1', name: 'Widget', paidCents: 5000, packageId: 'PKG-A' }]
  };
  const badValues = [NaN, Infinity, -Infinity, Number.MAX_SAFE_INTEGER + 1, 0, -1, 1.5];
  for (const bad of badValues) {
    const events = [{ id: 'E1', itemId: 'I1', amountCents: bad, packageId: 'PKG-A', timestamp: '2026-10-31T10:00:00Z' }]; // SAMPLE DATA
    const result = reconcile({ order, events });
    for (const key of ['totalCents', 'grossCents', 'duplicateCents', 'heldCents', 'capReductionCents']) {
      assert.ok(Number.isFinite(result[key]),
        `amountCents=${bad}: ${key} must be finite, got ${result[key]}`);
      assert.ok(result[key] >= 0,
        `amountCents=${bad}: ${key} must be >= 0, got ${result[key]}`);
    }
  }
});

// ─── A-12  Conflict detection: same ID, payload differs only in timestamp ────
test('A-12: conflict where only timestamp differs within same event ID', () => {
  // SAMPLE DATA
  const order = {
    id: 'ORD-A12',
    items: [{ id: 'I1', name: 'Widget', paidCents: 5000, packageId: 'PKG-A' }]
  };
  const events = [
    ev('EX', 'I1', 2000, 'PKG-A', '2026-10-31T10:00:00Z'), // SAMPLE DATA
    ev('EX', 'I1', 2000, 'PKG-A', '2026-10-31T11:00:00Z')  // different timestamp
  ];
  const result = reconcile({ order, events });
  assert.equal(result.totalCents, 0, 'timestamp conflict must hold the whole group');
  assert.ok(result.rows.every(r => r.status === 'Needs evidence'));
  assertIdentity(result, 'A-12');
});

'use strict';
/**
 * Ghost Receipt – tests/reconcile.test.js
 * Node built-in test runner.  Run with: npm test
 *
 * SAMPLE DATA – All order IDs, event IDs, item names and monetary amounts
 * in this file are fictional.  No real transactions are represented.
 */

const { test } = require('node:test');
const assert   = require('node:assert/strict');
const { reconcile } = require('../src/reconcile');

// ─── Helpers ────────────────────────────────────────────────────────────────

/** Minimal valid order used as a base fixture. */
function baseOrder() {
  // SAMPLE DATA
  return {
    id: 'ORD-TEST-001',
    items: [
      { id: 'I1', name: 'Cauldron', paidCents: 4200, packageId: 'PKG-A' },
      { id: 'I2', name: 'Broomstick', paidCents: 1800, packageId: 'PKG-B' }
    ]
  };
}

/** Build a minimal valid event. */
function ev(id, itemId, amountCents, packageId, timestamp) {
  // SAMPLE DATA
  return { id, itemId, amountCents, packageId, timestamp };
}

// Accounting identity: totalCents + duplicateCents + heldCents + capReductionCents === grossCents
function assertIdentity(result) {
  const lhs = result.totalCents + result.duplicateCents +
              result.heldCents  + result.capReductionCents;
  assert.equal(lhs, result.grossCents,
    `Accounting identity failed: ${lhs} !== grossCents ${result.grossCents}`);
}

// ─── T-01  Exact E17 replay (2 arrivals) ────────────────────────────────────
test('T-01: exact replay – second arrival is Duplicate; totalCents = 4200', () => {
  // SAMPLE DATA
  const order = baseOrder();
  const events = [
    ev('E17', 'I1', 4200, 'PKG-A', '2026-10-31T10:00:00Z'),
    ev('E17', 'I1', 4200, 'PKG-A', '2026-10-31T10:00:00Z')
  ];
  const result = reconcile({ order, events });

  assert.equal(result.totalCents,     4200);
  assert.equal(result.duplicateCents, 4200);
  assert.equal(result.grossCents,     8400);
  assert.equal(result.status, 'Verified');

  const rows = result.rows;
  assert.equal(rows.length, 2);
  const statuses = rows.map(r => r.status).sort();
  assert.deepEqual(statuses, ['Duplicate', 'Verified']);
  assertIdentity(result);
});

// ─── T-01b  Exact replay permutations (all payload field orders) ─────────────
test('T-01b: replay – payload field order does not affect Duplicate detection', () => {
  // SAMPLE DATA
  const order = baseOrder();
  // Construct second event with same values but keys in different object order
  const e1 = { id: 'E17', itemId: 'I1', amountCents: 4200, packageId: 'PKG-A', timestamp: '2026-10-31T10:00:00Z' };
  const e2 = { timestamp: '2026-10-31T10:00:00Z', packageId: 'PKG-A', amountCents: 4200, itemId: 'I1', id: 'E17' };
  const result = reconcile({ order, events: [e1, e2] });

  assert.equal(result.totalCents,     4200);
  assert.equal(result.duplicateCents, 4200);
  assertIdentity(result);
});

// ─── T-01c  Replay multiplicity 1–10 ────────────────────────────────────────
test('T-01c: replay multiplicity – only first counts; rest are Duplicate', () => {
  // SAMPLE DATA
  const order = baseOrder();
  for (let n = 1; n <= 10; n++) {
    const events = Array.from({ length: n }, () =>
      ev('E17', 'I1', 4200, 'PKG-A', '2026-10-31T10:00:00Z')
    );
    const result = reconcile({ order, events });
    assert.equal(result.totalCents,     4200,         `n=${n} totalCents`);
    assert.equal(result.duplicateCents, 4200 * (n-1), `n=${n} duplicateCents`);
    assert.equal(result.grossCents,     4200 * n,     `n=${n} grossCents`);
    const dupRows = result.rows.filter(r => r.status === 'Duplicate');
    assert.equal(dupRows.length, n - 1, `n=${n} duplicate row count`);
    assertIdentity(result);
  }
});

// ─── T-02  Distinct items at same timestamp total 6000 ──────────────────────
test('T-02: same timestamp, distinct IDs → both Verified; totalCents = 6000', () => {
  // SAMPLE DATA
  const order = baseOrder();
  const ts = '2026-10-31T10:00:00Z';
  const events = [
    ev('E21', 'I1', 4200, 'PKG-A', ts),
    ev('E22', 'I2', 1800, 'PKG-B', ts)
  ];
  const result = reconcile({ order, events });

  assert.equal(result.totalCents,     6000);
  assert.equal(result.duplicateCents, 0);
  assert.equal(result.heldCents,      0);
  assert.equal(result.grossCents,     6000);
  assert.equal(result.status,         'Verified');
  assert.equal(result.rows.every(r => r.status === 'Verified'), true);
  assertIdentity(result);
});

// ─── T-03  Package mismatch hold ────────────────────────────────────────────
test('T-03: package mismatch → Needs evidence; totalCents = 0', () => {
  // SAMPLE DATA
  const order = baseOrder();
  const events = [
    ev('E30', 'I1', 2500, 'PKG-Z', '2026-10-31T11:00:00Z')  // PKG-Z ≠ PKG-A
  ];
  const result = reconcile({ order, events });

  assert.equal(result.totalCents, 0);
  assert.equal(result.heldCents,  2500);
  assert.equal(result.status,     'Needs evidence');
  assert.equal(result.rows[0].status, 'Needs evidence');
  assertIdentity(result);
});

// ─── T-04  Conflict hold – same event ID, differing amountCents ─────────────
test('T-04: conflicting payloads → entire ID group is Needs evidence', () => {
  // SAMPLE DATA
  const order = baseOrder();
  const events = [
    ev('E99', 'I1', 4200, 'PKG-A', '2026-10-31T10:00:00Z'),
    ev('E99', 'I1', 999,  'PKG-A', '2026-10-31T10:00:00Z')  // different amountCents
  ];
  const result = reconcile({ order, events });

  assert.equal(result.totalCents, 0);
  assert.equal(result.status,     'Needs evidence');
  assert.equal(result.rows.every(r => r.status === 'Needs evidence'), true);
  assertIdentity(result);
});

// ─── T-04b  Conflict – both orders produce hold (conflict before or after good rows) ──
test('T-04b: conflicting IDs in both arrival orders still hold', () => {
  // SAMPLE DATA
  const order = baseOrder();
  // Arrive as [conflict, clean] and [clean, conflict]
  for (const [first, second] of [
    [ev('EX', 'I1', 4200, 'PKG-A', '2026-10-31T10:00:00Z'),
     ev('EX', 'I1', 999,  'PKG-A', '2026-10-31T10:00:00Z')],
    [ev('EX', 'I1', 999,  'PKG-A', '2026-10-31T10:00:00Z'),
     ev('EX', 'I1', 4200, 'PKG-A', '2026-10-31T10:00:00Z')]
  ]) {
    const result = reconcile({ order, events: [first, second] });
    assert.equal(result.totalCents, 0, 'conflict must hold regardless of order');
    assert.equal(result.status, 'Needs evidence');
  }
});

// ─── T-05  Per-item cap ──────────────────────────────────────────────────────
test('T-05: per-item cap – eligible capped at paidCents; no row mislabelled Duplicate', () => {
  // SAMPLE DATA
  const order = {
    id: 'ORD-CAP-001',
    items: [{ id: 'I1', name: 'Cauldron', paidCents: 4200, packageId: 'PKG-A' }]
  };
  const events = [
    // Two independent events that together exceed paidCents of 4200
    ev('EA', 'I1', 3000, 'PKG-A', '2026-10-31T10:00:00Z'),
    ev('EB', 'I1', 3000, 'PKG-A', '2026-10-31T10:01:00Z')
  ];
  const result = reconcile({ order, events });

  assert.equal(result.totalCents, 4200,       'capped to paidCents');
  assert.equal(result.grossCents, 6000,        'gross is full sum');
  assert.equal(result.capReductionCents, 1800, 'cap reduction = 6000 - 4200');
  assert.equal(result.duplicateCents, 0,       'no row mislabelled Duplicate');
  assert.equal(result.status, 'Verified',     'capped items are still Verified');

  // No row should be Duplicate
  assert.equal(result.rows.every(r => r.status !== 'Duplicate'), true);
  assertIdentity(result);
});

// ─── T-05b  Different items have independent caps ───────────────────────────
test('T-05b: different item caps enforced independently', () => {
  // SAMPLE DATA
  const order = {
    id: 'ORD-MULTICAP-001',
    items: [
      { id: 'I1', name: 'Cauldron',   paidCents: 4200, packageId: 'PKG-A' },
      { id: 'I2', name: 'Broomstick', paidCents: 1800, packageId: 'PKG-B' }
    ]
  };
  const events = [
    ev('EA', 'I1', 5000, 'PKG-A', '2026-10-31T10:00:00Z'), // exceeds I1 cap
    ev('EB', 'I2', 1000, 'PKG-B', '2026-10-31T10:01:00Z')  // under I2 cap
  ];
  const result = reconcile({ order, events });

  assert.equal(result.totalCents,        4200 + 1000); // I1 capped to 4200, I2 full 1000
  assert.equal(result.capReductionCents, 800);         // 5000 - 4200
  assert.equal(result.grossCents,        6000);
  assertIdentity(result);
});

// ─── T-06  Invalid amountCents ───────────────────────────────────────────────
test('T-06: invalid amountCents variants → Needs evidence', () => {
  // SAMPLE DATA
  const order = baseOrder();
  const badAmounts = [
    0,                      // zero
    -1,                     // negative
    1.5,                    // fractional
    Number.MAX_SAFE_INTEGER + 1, // unsafe integer
    NaN,                    // not a number
    null,                   // null
    'abc'                   // string
  ];
  for (const bad of badAmounts) {
    const events = [{ id: 'EBad', itemId: 'I1', amountCents: bad, packageId: 'PKG-A', timestamp: '2026-10-31T10:00:00Z' }];
    const result = reconcile({ order, events });
    assert.equal(result.totalCents, 0, `amountCents=${bad} should produce totalCents=0`);
    assert.equal(result.rows[0].status, 'Needs evidence', `amountCents=${bad} should be Needs evidence`);
  }
});

// ─── T-07  Missing required field ───────────────────────────────────────────
test('T-07: missing required fields → Needs evidence', () => {
  // SAMPLE DATA
  const order = baseOrder();
  const base = { id: 'E1', itemId: 'I1', amountCents: 4200, packageId: 'PKG-A', timestamp: '2026-10-31T10:00:00Z' };
  const requiredFields = ['id', 'itemId', 'amountCents', 'packageId', 'timestamp'];
  for (const field of requiredFields) {
    const events = [Object.assign({}, base, { [field]: null })];
    const result = reconcile({ order, events });
    assert.equal(result.rows[0].status, 'Needs evidence',
      `Null ${field} should be Needs evidence`);
    assert.equal(result.totalCents, 0);
  }
  // Also test missing (undefined) fields
  for (const field of requiredFields) {
    const copy = Object.assign({}, base);
    delete copy[field];
    const result = reconcile({ order, events: [copy] });
    assert.equal(result.rows[0].status, 'Needs evidence',
      `Missing ${field} should be Needs evidence`);
  }
});

// ─── T-08  Unknown itemId ────────────────────────────────────────────────────
test('T-08: unknown itemId → Needs evidence', () => {
  // SAMPLE DATA
  const order = baseOrder();
  const events = [ev('E50', 'I_GHOST', 1000, 'PKG-A', '2026-10-31T10:00:00Z')];
  const result = reconcile({ order, events });

  assert.equal(result.totalCents, 0);
  assert.equal(result.heldCents,  1000);
  assert.equal(result.status,     'Needs evidence');
  assertIdentity(result);
});

// ─── T-09  Independent valid item proceeds when sibling is held ──────────────
test('T-09: held item does not block sibling valid item', () => {
  // SAMPLE DATA
  const order = baseOrder();
  const events = [
    ev('EGOOD', 'I2', 1800, 'PKG-B', '2026-10-31T09:00:00Z'),  // valid
    ev('EBAD',  'I1', 500,  'PKG-Z', '2026-10-31T10:00:00Z')   // package mismatch → held
  ];
  const result = reconcile({ order, events });

  assert.equal(result.totalCents, 1800);
  assert.equal(result.heldCents,  500);
  assert.equal(result.status,     'Needs evidence'); // because one row is held
  assertIdentity(result);
});

// ─── T-10  No mutation ───────────────────────────────────────────────────────
test('T-10: reconcile does not mutate its input', () => {
  // SAMPLE DATA
  const order = baseOrder();
  const events = [
    ev('E17', 'I1', 4200, 'PKG-A', '2026-10-31T10:00:00Z'),
    ev('E17', 'I1', 4200, 'PKG-A', '2026-10-31T10:00:00Z')
  ];

  // Deep-clone originals for comparison
  const orderBefore  = JSON.parse(JSON.stringify(order));
  const eventsBefore = JSON.parse(JSON.stringify(events));

  reconcile({ order, events });

  assert.deepEqual(order,  orderBefore,  'order mutated');
  assert.deepEqual(events, eventsBefore, 'events mutated');
});

// ─── T-11  Determinism ───────────────────────────────────────────────────────
test('T-11: identical inputs produce identical outputs on repeated calls', () => {
  // SAMPLE DATA
  const order = baseOrder();
  const events = [
    ev('E17', 'I1', 4200, 'PKG-A', '2026-10-31T10:00:00Z'),
    ev('E17', 'I1', 4200, 'PKG-A', '2026-10-31T10:00:00Z'),
    ev('E22', 'I2', 1800, 'PKG-B', '2026-10-31T11:00:00Z')
  ];

  const r1 = reconcile({ order, events });
  const r2 = reconcile({ order, events });
  assert.deepEqual(r1, r2);
});

// ─── T-12  Aggregate status rules ───────────────────────────────────────────
test('T-13: aggregate status is Needs evidence if any row is; Verified otherwise', () => {
  // SAMPLE DATA
  const order = baseOrder();

  // All Verified
  const r1 = reconcile({ order, events: [ev('E1', 'I1', 100, 'PKG-A', '2026-10-31T10:00:00Z')] });
  assert.equal(r1.status, 'Verified');

  // One Needs evidence
  const r2 = reconcile({ order, events: [
    ev('E1', 'I1', 100,  'PKG-A', '2026-10-31T10:00:00Z'),
    ev('E2', 'I1', 500,  'PKG-Z', '2026-10-31T10:01:00Z') // mismatch
  ]});
  assert.equal(r2.status, 'Needs evidence');

  // Only Duplicate rows → Verified
  const r3 = reconcile({ order, events: [
    ev('EX', 'I1', 100, 'PKG-A', '2026-10-31T10:00:00Z'),
    ev('EX', 'I1', 100, 'PKG-A', '2026-10-31T10:00:00Z')
  ]});
  assert.equal(r3.status, 'Verified');
});

// ─── T-13  No dedup by timestamp ────────────────────────────────────────────
test('T-14: same timestamp, different IDs → not duplicates', () => {
  // SAMPLE DATA
  const order = baseOrder();
  const ts = '2026-10-31T10:00:00Z';
  const events = [
    ev('E21', 'I1', 4200, 'PKG-A', ts),
    ev('E22', 'I1', 4200, 'PKG-A', ts)  // same ts, same amount, different ID
  ];
  const result = reconcile({ order, events });

  // Both should not be dedup'd; cap applies because sum (8400) > paidCents (4200)
  assert.equal(result.duplicateCents, 0, 'must not dedup by timestamp');
  assert.equal(result.rows.every(r => r.status !== 'Duplicate'), true);
});

// ─── T-14  No dedup by amount ────────────────────────────────────────────────
test('T-15: same amountCents, different IDs → not duplicates', () => {
  // SAMPLE DATA
  const order = {
    id: 'ORD-NODUP-001',
    items: [{ id: 'I1', name: 'Widget', paidCents: 10000, packageId: 'PKG-A' }]
  };
  const events = [
    ev('E10', 'I1', 500, 'PKG-A', '2026-10-31T10:00:00Z'),
    ev('E11', 'I1', 500, 'PKG-A', '2026-10-31T10:01:00Z'),
    ev('E12', 'I1', 500, 'PKG-A', '2026-10-31T10:02:00Z')
  ];
  const result = reconcile({ order, events });

  assert.equal(result.duplicateCents, 0,    'must not dedup by amount');
  assert.equal(result.totalCents,     1500, 'all three should count');
  assertIdentity(result);
});

// ─── T-15  Row sort order ────────────────────────────────────────────────────
test('T-16: rows sorted timestamp ASC then id ASC', () => {
  // SAMPLE DATA
  const order = baseOrder();
  const events = [
    ev('EC', 'I1', 100, 'PKG-A', '2026-10-31T12:00:00Z'),
    ev('EA', 'I1', 200, 'PKG-A', '2026-10-31T10:00:00Z'),
    ev('EB', 'I1', 300, 'PKG-A', '2026-10-31T10:00:00Z')
  ];
  const result = reconcile({ order, events });

  // EA and EB share timestamp, so sort by id; EC comes last
  assert.equal(result.rows[0].id, 'EA');
  assert.equal(result.rows[1].id, 'EB');
  assert.equal(result.rows[2].id, 'EC');
});

// ─── T-16  Integer validation – paidCents on item ───────────────────────────
test('T-17: malformed paidCents on item makes all events for that item Needs evidence', () => {
  // SAMPLE DATA
  const order = {
    id: 'ORD-BADPAID-001',
    items: [
      { id: 'I1', name: 'Widget', paidCents: -1,   packageId: 'PKG-A' }, // invalid
      { id: 'I2', name: 'Gadget', paidCents: 1800, packageId: 'PKG-B' }  // valid
    ]
  };
  const events = [
    ev('E1', 'I1', 500,  'PKG-A', '2026-10-31T10:00:00Z'), // item invalid paidCents
    ev('E2', 'I2', 1000, 'PKG-B', '2026-10-31T10:01:00Z')  // should still work
  ];
  const result = reconcile({ order, events });

  const row1 = result.rows.find(r => r.id === 'E1');
  const row2 = result.rows.find(r => r.id === 'E2');
  assert.equal(row1.status, 'Needs evidence', 'invalid paidCents item → Needs evidence');
  assert.equal(row2.status, 'Verified',       'sibling item with valid paidCents is fine');
  assert.equal(result.totalCents, 1000);
  assertIdentity(result);
});

// ─── Accounting identity spot-check across a richer fixture ─────────────────
test('Accounting identity holds across a mixed fixture', () => {
  // SAMPLE DATA
  const order = {
    id: 'ORD-MIX-001',
    items: [
      { id: 'I1', name: 'Cauldron',   paidCents: 4200, packageId: 'PKG-A' },
      { id: 'I2', name: 'Broomstick', paidCents: 1800, packageId: 'PKG-B' },
      { id: 'I3', name: 'Spellbook',  paidCents: 3300, packageId: 'PKG-C' }
    ]
  };
  const events = [
    ev('E1',  'I1', 4200, 'PKG-A', '2026-10-31T10:00:00Z'), // Verified
    ev('E1',  'I1', 4200, 'PKG-A', '2026-10-31T10:00:00Z'), // Duplicate
    ev('E2',  'I2', 1800, 'PKG-B', '2026-10-31T10:01:00Z'), // Verified
    ev('E3',  'I3', 500,  'PKG-Z', '2026-10-31T10:02:00Z'), // Needs evidence (pkg mismatch)
    ev('E4',  'I3', 3300, 'PKG-C', '2026-10-31T10:03:00Z'), // Verified (I3 at cap)
    ev('E5',  'I3', 100,  'PKG-C', '2026-10-31T10:04:00Z'), // cap excess
  ];
  const result = reconcile({ order, events });
  assertIdentity(result);
});

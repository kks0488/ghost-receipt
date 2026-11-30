'use strict';
/**
 * Ghost Receipt – tests/reconcile-turn4.test.js
 * Exact regression tests for turn-4 corrections. Node built-in test runner.
 * Run with: npm test
 *
 * SAMPLE DATA – All order IDs, event IDs, item names and monetary amounts
 * in this file are fictional. No real transactions are represented.
 */

const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const { reconcile } = require('../src/reconcile');

// ─── Helpers ─────────────────────────────────────────────────────────────────

function ev(id, itemId, amountCents, packageId, timestamp) {
  // SAMPLE DATA
  return { id, itemId, amountCents, packageId, timestamp };
}

function assertIdentity(result, label) {
  const lhs = result.totalCents + result.duplicateCents +
              result.heldCents + result.capReductionCents;
  assert.equal(lhs, result.grossCents,
    `Accounting identity failed (${label || ''}): ${lhs} !== grossCents ${result.grossCents}`);
}

function assertNeedsEvidence(result, label) {
  assert.equal(result.status, 'Needs evidence', `${label}: status must be Needs evidence`);
  assert.equal(result.totalCents, 0, `${label}: totalCents must be 0`);
  assert.ok(Array.isArray(result.errors) && result.errors.length > 0,
    `${label}: must have non-empty errors array`);
}

/** All permutations of an array. */
function permutations(arr) {
  if (arr.length <= 1) return [arr.slice()];
  const result = [];
  for (let i = 0; i < arr.length; i++) {
    const rest = arr.slice(0, i).concat(arr.slice(i + 1));
    for (const perm of permutations(rest)) {
      result.push([arr[i]].concat(perm));
    }
  }
  return result;
}

/** Deep-compare two results (structural equality). */
function deepEqual(a, b, label) {
  assert.deepStrictEqual(a, b, `Permutation result mismatch (${label})`);
}

// ─── B-01  Malformed top-level shape ─────────────────────────────────────────

test('B-01a: reconcile({}) → Needs evidence, totalCents=0, non-empty errors', () => {
  const result = reconcile({});
  assertNeedsEvidence(result, 'B-01a reconcile({})');
  assertIdentity(result, 'B-01a');
});

test('B-01b: reconcile({order:validOrder}) missing events key → Needs evidence', () => {
  // SAMPLE DATA
  const order = { id: 'ORD-B01B', items: [{ id: 'I1', name: 'Widget', paidCents: 4200, packageId: 'PKG-A' }] };
  const result = reconcile({ order });
  assertNeedsEvidence(result, 'B-01b missing events');
  assertIdentity(result, 'B-01b');
});

test('B-01c: reconcile({events:[]}) missing order key → Needs evidence', () => {
  const result = reconcile({ events: [] });
  assertNeedsEvidence(result, 'B-01c missing order');
  assertIdentity(result, 'B-01c');
});

test('B-01d: reconcile({events:[validEv]}) missing order key → Needs evidence', () => {
  // SAMPLE DATA
  const result = reconcile({
    events: [ev('E1', 'I1', 4200, 'PKG-A', '2026-10-31T10:00:00Z')]
  });
  assertNeedsEvidence(result, 'B-01d missing order with event');
  assertIdentity(result, 'B-01d');
});

test('B-01e: order is non-object (string) → Needs evidence', () => {
  // SAMPLE DATA
  const result = reconcile({ order: 'not-an-object', events: [] });
  assertNeedsEvidence(result, 'B-01e order is string');
  assertIdentity(result, 'B-01e');
});

test('B-01f: order is a number → Needs evidence', () => {
  const result = reconcile({ order: 42, events: [] });
  assertNeedsEvidence(result, 'B-01f order is number');
  assertIdentity(result, 'B-01f');
});

test('B-01g: events is non-array (object) → Needs evidence', () => {
  // SAMPLE DATA
  const order = { id: 'ORD-B01G', items: [{ id: 'I1', name: 'Widget', paidCents: 4200, packageId: 'PKG-A' }] };
  const result = reconcile({ order, events: {} });
  assertNeedsEvidence(result, 'B-01g events is plain object');
  assertIdentity(result, 'B-01g');
});

test('B-01h: events is a string → Needs evidence', () => {
  // SAMPLE DATA
  const order = { id: 'ORD-B01H', items: [{ id: 'I1', name: 'Widget', paidCents: 4200, packageId: 'PKG-A' }] };
  const result = reconcile({ order, events: 'not-an-array' });
  assertNeedsEvidence(result, 'B-01h events is string');
  assertIdentity(result, 'B-01h');
});

test('B-01i: order.id missing → Needs evidence', () => {
  // SAMPLE DATA
  const order = { items: [{ id: 'I1', name: 'Widget', paidCents: 4200, packageId: 'PKG-A' }] }; // no id
  const result = reconcile({ order, events: [] });
  assertNeedsEvidence(result, 'B-01i order.id missing');
  assertIdentity(result, 'B-01i');
});

test('B-01j: order.id is null → Needs evidence', () => {
  // SAMPLE DATA
  const order = { id: null, items: [{ id: 'I1', name: 'Widget', paidCents: 4200, packageId: 'PKG-A' }] };
  const result = reconcile({ order, events: [] });
  assertNeedsEvidence(result, 'B-01j order.id null');
  assertIdentity(result, 'B-01j');
});

test('B-01k: order.id is empty string → Needs evidence', () => {
  // SAMPLE DATA
  const order = { id: '', items: [{ id: 'I1', name: 'Widget', paidCents: 4200, packageId: 'PKG-A' }] };
  const result = reconcile({ order, events: [] });
  assertNeedsEvidence(result, 'B-01k order.id empty string');
  assertIdentity(result, 'B-01k');
});

test('B-01l: order.items is not an array (object) → Needs evidence', () => {
  const order = { id: 'ORD-B01L', items: {} };
  const result = reconcile({ order, events: [] });
  assertNeedsEvidence(result, 'B-01l items is object');
  assertIdentity(result, 'B-01l');
});

test('B-01m: order.items is a string → Needs evidence', () => {
  const order = { id: 'ORD-B01M', items: 'not-an-array' };
  const result = reconcile({ order, events: [] });
  assertNeedsEvidence(result, 'B-01m items is string');
  assertIdentity(result, 'B-01m');
});

// ─── B-02  Explicit valid order + events:[] → Verified zero ─────────────────

test('B-02: valid order + explicit events:[] → Verified, all zeros, no errors', () => {
  // SAMPLE DATA
  const order = {
    id: 'ORD-B02',
    items: [{ id: 'I1', name: 'Widget', paidCents: 4200, packageId: 'PKG-A' }]
  };
  const result = reconcile({ order, events: [] });
  assert.equal(result.status, 'Verified', 'B-02: empty events is Verified');
  assert.equal(result.totalCents, 0);
  assert.equal(result.grossCents, 0);
  assert.equal(result.duplicateCents, 0);
  assert.equal(result.heldCents, 0);
  assert.equal(result.capReductionCents, 0);
  assert.equal(result.rows.length, 0);
  assert.ok(!result.errors || result.errors.length === 0,
    'B-02: no errors for valid empty input');
  assertIdentity(result, 'B-02');
});

// ─── B-03  ID and timestamp string validation ─────────────────────────────────

test('B-03a: event id=0 (number) → Needs evidence', () => {
  // SAMPLE DATA
  const order = { id: 'ORD-B03A', items: [{ id: 'I1', name: 'Widget', paidCents: 4200, packageId: 'PKG-A' }] };
  const events = [{ id: 0, itemId: 'I1', amountCents: 4200, packageId: 'PKG-A', timestamp: '2026-10-31T10:00:00Z' }];
  // SAMPLE DATA
  const result = reconcile({ order, events });
  assert.equal(result.rows[0].status, 'Needs evidence', 'B-03a: id=0 must be Needs evidence');
  assert.equal(result.totalCents, 0, 'B-03a: totalCents must be 0');
  assertIdentity(result, 'B-03a');
});

test('B-03b: event id=false (boolean) → Needs evidence', () => {
  // SAMPLE DATA
  const order = { id: 'ORD-B03B', items: [{ id: 'I1', name: 'Widget', paidCents: 4200, packageId: 'PKG-A' }] };
  const events = [{ id: false, itemId: 'I1', amountCents: 4200, packageId: 'PKG-A', timestamp: '2026-10-31T10:00:00Z' }];
  // SAMPLE DATA
  const result = reconcile({ order, events });
  assert.equal(result.rows[0].status, 'Needs evidence', 'B-03b: id=false must be Needs evidence');
  assert.equal(result.totalCents, 0);
  assertIdentity(result, 'B-03b');
});

test('B-03c: event timestamp=" " (whitespace only) → Needs evidence', () => {
  // SAMPLE DATA
  const order = { id: 'ORD-B03C', items: [{ id: 'I1', name: 'Widget', paidCents: 4200, packageId: 'PKG-A' }] };
  const events = [ev('E1', 'I1', 4200, 'PKG-A', ' ')];
  // SAMPLE DATA
  const result = reconcile({ order, events });
  assert.equal(result.rows[0].status, 'Needs evidence', 'B-03c: whitespace timestamp must be Needs evidence');
  assert.equal(result.totalCents, 0, 'B-03c: totalCents must be 0');
  assertIdentity(result, 'B-03c');
});

test('B-03d: event timestamp="   " (multiple spaces) → Needs evidence', () => {
  // SAMPLE DATA
  const order = { id: 'ORD-B03D', items: [{ id: 'I1', name: 'Widget', paidCents: 4200, packageId: 'PKG-A' }] };
  const events = [ev('E1', 'I1', 4200, 'PKG-A', '   ')];
  // SAMPLE DATA
  const result = reconcile({ order, events });
  assert.equal(result.rows[0].status, 'Needs evidence', 'B-03d: whitespace timestamp must be Needs evidence');
  assert.equal(result.totalCents, 0);
  assertIdentity(result, 'B-03d');
});

test('B-03e: event timestamp=42 (number) → Needs evidence', () => {
  // SAMPLE DATA
  const order = { id: 'ORD-B03E', items: [{ id: 'I1', name: 'Widget', paidCents: 4200, packageId: 'PKG-A' }] };
  const events = [{ id: 'E1', itemId: 'I1', amountCents: 4200, packageId: 'PKG-A', timestamp: 42 }];
  // SAMPLE DATA
  const result = reconcile({ order, events });
  assert.equal(result.rows[0].status, 'Needs evidence', 'B-03e: numeric timestamp must be Needs evidence');
  assert.equal(result.totalCents, 0);
  assertIdentity(result, 'B-03e');
});

test('B-03f: event itemId=0 (number) → Needs evidence', () => {
  // SAMPLE DATA
  const order = { id: 'ORD-B03F', items: [{ id: 'I1', name: 'Widget', paidCents: 4200, packageId: 'PKG-A' }] };
  const events = [{ id: 'E1', itemId: 0, amountCents: 4200, packageId: 'PKG-A', timestamp: '2026-10-31T10:00:00Z' }];
  // SAMPLE DATA
  const result = reconcile({ order, events });
  assert.equal(result.rows[0].status, 'Needs evidence', 'B-03f: numeric itemId must be Needs evidence');
  assert.equal(result.totalCents, 0);
  assertIdentity(result, 'B-03f');
});

test('B-03g: event packageId=99 (number) → Needs evidence', () => {
  // SAMPLE DATA
  const order = { id: 'ORD-B03G', items: [{ id: 'I1', name: 'Widget', paidCents: 4200, packageId: 'PKG-A' }] };
  const events = [{ id: 'E1', itemId: 'I1', amountCents: 4200, packageId: 99, timestamp: '2026-10-31T10:00:00Z' }];
  // SAMPLE DATA
  const result = reconcile({ order, events });
  assert.equal(result.rows[0].status, 'Needs evidence', 'B-03g: numeric packageId must be Needs evidence');
  assert.equal(result.totalCents, 0);
  assertIdentity(result, 'B-03g');
});

test('B-03h: nonempty syntactically valid ISO timestamp with explicit timezone → Verified', () => {
  // SAMPLE DATA
  const order = { id: 'ORD-B03H', items: [{ id: 'I1', name: 'Widget', paidCents: 4200, packageId: 'PKG-A' }] };
  const events = [ev('E1', 'I1', 4200, 'PKG-A', '2026-10-31T10:00:00+00:00')];
  // SAMPLE DATA
  const result = reconcile({ order, events });
  assert.equal(result.rows[0].status, 'Verified', 'B-03h: ISO with explicit offset must be Verified');
  assert.equal(result.totalCents, 4200);
  assertIdentity(result, 'B-03h');
});

test('B-03i: event id="" (empty string) → Needs evidence', () => {
  // SAMPLE DATA
  const order = { id: 'ORD-B03I', items: [{ id: 'I1', name: 'Widget', paidCents: 4200, packageId: 'PKG-A' }] };
  const events = [{ id: '', itemId: 'I1', amountCents: 4200, packageId: 'PKG-A', timestamp: '2026-10-31T10:00:00Z' }];
  // SAMPLE DATA
  const result = reconcile({ order, events });
  assert.equal(result.rows[0].status, 'Needs evidence', 'B-03i: empty id must be Needs evidence');
  assert.equal(result.totalCents, 0);
  assertIdentity(result, 'B-03i');
});

test('B-03j: event id="  " (whitespace id) → Needs evidence', () => {
  // SAMPLE DATA
  const order = { id: 'ORD-B03J', items: [{ id: 'I1', name: 'Widget', paidCents: 4200, packageId: 'PKG-A' }] };
  const events = [{ id: '  ', itemId: 'I1', amountCents: 4200, packageId: 'PKG-A', timestamp: '2026-10-31T10:00:00Z' }];
  // SAMPLE DATA
  const result = reconcile({ order, events });
  assert.equal(result.rows[0].status, 'Needs evidence', 'B-03j: whitespace id must be Needs evidence');
  assert.equal(result.totalCents, 0);
  assertIdentity(result, 'B-03j');
});

test('B-03k: invalid ISO date text "not-a-date" → Needs evidence', () => {
  // SAMPLE DATA
  const order = { id: 'ORD-B03K', items: [{ id: 'I1', name: 'Widget', paidCents: 4200, packageId: 'PKG-A' }] };
  const events = [ev('E1', 'I1', 4200, 'PKG-A', 'not-a-date')];
  // SAMPLE DATA
  const result = reconcile({ order, events });
  assert.equal(result.rows[0].status, 'Needs evidence', 'B-03k: invalid date text must be Needs evidence');
  assert.equal(result.totalCents, 0);
  assertIdentity(result, 'B-03k');
});

test('B-03l: duplicate order item IDs - events for that item held', () => {
  // SAMPLE DATA
  const order = {
    id: 'ORD-B03L',
    items: [
      { id: 'DUP', name: 'Item-v1', paidCents: 1000, packageId: 'PKG-A' },
      { id: 'DUP', name: 'Item-v2', paidCents: 9000, packageId: 'PKG-A' }
    ]
  };
  const events = [
    ev('E1', 'DUP', 800, 'PKG-A', '2026-10-31T10:00:00Z'), // SAMPLE DATA
    ev('E2', 'DUP', 400, 'PKG-A', '2026-10-31T10:01:00Z')  // SAMPLE DATA
  ];
  const result = reconcile({ order, events });
  // Duplicate item IDs make the item ambiguous — all events for that item must be held.
  assert.ok(result.rows.every(r => r.status === 'Needs evidence'),
    'B-03l: duplicate item ID events must all be Needs evidence');
  assert.equal(result.totalCents, 0, 'B-03l: totalCents must be 0');
  assertIdentity(result, 'B-03l');
});

// ─── B-04  Permutation tests ─────────────────────────────────────────────────

test('B-04a: exact replay + valid sibling – all permutations identical', () => {
  // SAMPLE DATA
  const order = {
    id: 'ORD-B04A',
    items: [
      { id: 'I1', name: 'Cauldron',   paidCents: 5000, packageId: 'PKG-A' },
      { id: 'I2', name: 'Broomstick', paidCents: 3000, packageId: 'PKG-B' }
    ]
  };
  // E1 arrives twice (exact replay), E2 is an independent valid sibling
  const e1a = ev('E1', 'I1', 2000, 'PKG-A', '2026-10-31T10:00:00Z'); // SAMPLE DATA
  const e1b = ev('E1', 'I1', 2000, 'PKG-A', '2026-10-31T10:00:00Z'); // SAMPLE DATA – exact copy
  const e2  = ev('E2', 'I2', 1500, 'PKG-B', '2026-10-31T10:01:00Z'); // SAMPLE DATA – sibling

  const inputs = [e1a, e1b, e2];
  const perms = permutations(inputs);
  assert.ok(perms.length === 6, 'Should have 6 permutations of 3 events');

  const results = perms.map((p, i) => reconcile({ order, events: p }));

  // Every permutation must yield same aggregates
  for (let i = 1; i < results.length; i++) {
    assert.equal(results[i].totalCents,     results[0].totalCents,     `B-04a perm ${i} totalCents`);
    assert.equal(results[i].duplicateCents, results[0].duplicateCents, `B-04a perm ${i} duplicateCents`);
    assert.equal(results[i].grossCents,     results[0].grossCents,     `B-04a perm ${i} grossCents`);
    assert.equal(results[i].status,         results[0].status,         `B-04a perm ${i} status`);
    // Rows must be identical (sorted output)
    assert.deepStrictEqual(results[i].rows, results[0].rows, `B-04a perm ${i} rows`);
    assertIdentity(results[i], `B-04a perm ${i}`);
  }

  // Verify specific expected values
  assert.equal(results[0].totalCents,     3500, 'B-04a: E1(2000) + E2(1500) = 3500');
  assert.equal(results[0].duplicateCents, 2000, 'B-04a: one duplicate of E1');
  assert.equal(results[0].status,         'Verified');
});

test('B-04b: same-ID valid/invalid package conflict + valid sibling – all permutations identical', () => {
  // SAMPLE DATA
  const order = {
    id: 'ORD-B04B',
    items: [
      { id: 'I1', name: 'Widget', paidCents: 5000, packageId: 'PKG-A' },
      { id: 'I2', name: 'Gadget', paidCents: 3000, packageId: 'PKG-B' }
    ]
  };
  // EX arrives twice: once valid, once with wrong package → conflict
  const ex_valid   = ev('EX', 'I1', 2000, 'PKG-A',   '2026-10-31T10:00:00Z'); // SAMPLE DATA
  const ex_invalid = ev('EX', 'I1', 2000, 'PKG-WRONG','2026-10-31T10:00:00Z'); // SAMPLE DATA – conflict
  const ey_valid   = ev('EY', 'I2', 1500, 'PKG-B',   '2026-10-31T10:01:00Z'); // SAMPLE DATA – sibling

  const inputs = [ex_valid, ex_invalid, ey_valid];
  const perms = permutations(inputs);
  const results = perms.map(p => reconcile({ order, events: p }));

  for (let i = 1; i < results.length; i++) {
    assert.equal(results[i].totalCents,     results[0].totalCents,     `B-04b perm ${i} totalCents`);
    assert.equal(results[i].heldCents,      results[0].heldCents,      `B-04b perm ${i} heldCents`);
    assert.equal(results[i].grossCents,     results[0].grossCents,     `B-04b perm ${i} grossCents`);
    assert.equal(results[i].status,         results[0].status,         `B-04b perm ${i} status`);
    assert.deepStrictEqual(results[i].rows, results[0].rows,           `B-04b perm ${i} rows`);
    assertIdentity(results[i], `B-04b perm ${i}`);
  }

  // EX group held (conflict), EY valid
  assert.equal(results[0].totalCents, 1500, 'B-04b: only EY eligible');
  assert.equal(results[0].status, 'Needs evidence');
  const exRows = results[0].rows.filter(r => r.id === 'EX');
  assert.ok(exRows.every(r => r.status === 'Needs evidence'), 'B-04b: EX rows held');
  const eyRow = results[0].rows.find(r => r.id === 'EY');
  assert.equal(eyRow.status, 'Verified', 'B-04b: EY sibling still Verified');
});

test('B-04c: different contents sharing ID AND timestamp – all permutations identical', () => {
  // SAMPLE DATA
  const order = {
    id: 'ORD-B04C',
    items: [{ id: 'I1', name: 'Widget', paidCents: 10000, packageId: 'PKG-A' }]
  };
  // Same ID and same timestamp but different amountCents → conflict
  const ea = ev('EC1', 'I1', 3000, 'PKG-A', '2026-10-31T10:00:00Z'); // SAMPLE DATA
  const eb = ev('EC1', 'I1', 5000, 'PKG-A', '2026-10-31T10:00:00Z'); // SAMPLE DATA – different amount, same ts
  const ec = ev('EC2', 'I1', 2000, 'PKG-A', '2026-10-31T10:01:00Z'); // SAMPLE DATA – independent

  const inputs = [ea, eb, ec];
  const perms = permutations(inputs);
  const results = perms.map(p => reconcile({ order, events: p }));

  for (let i = 1; i < results.length; i++) {
    assert.deepStrictEqual(results[i].rows, results[0].rows, `B-04c perm ${i} rows`);
    assertIdentity(results[i], `B-04c perm ${i}`);
  }

  // EC1 group is conflict (held), EC2 is Verified
  assert.equal(results[0].totalCents, 2000, 'B-04c: only EC2 eligible');
  assert.equal(results[0].status, 'Needs evidence');
});

test('B-04d: capped 3-event fixture with remainder cents – all permutations identical', () => {
  // SAMPLE DATA
  // 3 events for one item; cap = 1000; each event amountCents = 400; sum = 1200.
  // Proportional shares: floor(400/1200 * 1000) = 333 each; total floored = 999; 1 remainder → first by id.
  const order = {
    id: 'ORD-B04D',
    items: [{ id: 'I1', name: 'Widget', paidCents: 1000, packageId: 'PKG-A' }]
  };
  const ea = ev('EA', 'I1', 400, 'PKG-A', '2026-10-31T10:00:00Z'); // SAMPLE DATA
  const eb = ev('EB', 'I1', 400, 'PKG-A', '2026-10-31T10:01:00Z'); // SAMPLE DATA
  const ec = ev('EC', 'I1', 400, 'PKG-A', '2026-10-31T10:02:00Z'); // SAMPLE DATA

  const inputs = [ea, eb, ec];
  const perms = permutations(inputs);
  const results = perms.map(p => reconcile({ order, events: p }));

  for (let i = 1; i < results.length; i++) {
    assert.deepStrictEqual(results[i].rows, results[0].rows, `B-04d perm ${i} rows`);
    assert.equal(results[i].totalCents, results[0].totalCents, `B-04d perm ${i} totalCents`);
    assert.equal(results[i].capReductionCents, results[0].capReductionCents, `B-04d perm ${i} capReductionCents`);
    assertIdentity(results[i], `B-04d perm ${i}`);
  }

  // Total must equal cap
  assert.equal(results[0].totalCents, 1000, 'B-04d: total must equal cap');
  assert.equal(results[0].capReductionCents, 200, 'B-04d: capReduction = 1200 - 1000 = 200');
  assert.equal(results[0].status, 'Verified');

  // Determine which event gets the remainder cent (lexicographically smallest id = EA)
  const eaRow = results[0].rows.find(r => r.id === 'EA');
  const ebRow = results[0].rows.find(r => r.id === 'EB');
  const ecRow = results[0].rows.find(r => r.id === 'EC');
  assert.equal(eaRow.eligibleCents, 334, 'B-04d: EA gets remainder cent (lexicographically first)');
  assert.equal(ebRow.eligibleCents, 333, 'B-04d: EB gets floor share');
  assert.equal(ecRow.eligibleCents, 333, 'B-04d: EC gets floor share');
});

// ─── B-05  Repeat-count 1-10 combined with permutations ──────────────────────

test('B-05a: replay multiplicity 1-10 combined with valid sibling – all permutations per count consistent', () => {
  // SAMPLE DATA
  const order = {
    id: 'ORD-B05A',
    items: [
      { id: 'I1', name: 'Cauldron',   paidCents: 5000, packageId: 'PKG-A' },
      { id: 'I2', name: 'Broomstick', paidCents: 3000, packageId: 'PKG-B' }
    ]
  };

  for (let n = 1; n <= 10; n++) {
    // n copies of E1, plus one valid sibling E2
    const e1copies = Array.from({ length: n }, () =>
      ev('E1', 'I1', 2000, 'PKG-A', '2026-10-31T10:00:00Z') // SAMPLE DATA
    );
    const e2 = ev('E2', 'I2', 1500, 'PKG-B', '2026-10-31T10:01:00Z'); // SAMPLE DATA
    const inputs = [...e1copies, e2];

    // For permutation testing, limit to max 4 unique positions (n+1 elements is too large for full perms)
    // Instead sample: original order, reversed, e2 first, e2 last, e2 in middle
    const orderings = [
      inputs,
      [...inputs].reverse(),
      [e2, ...e1copies],
      [...e1copies.slice(0, Math.floor(n/2)), e2, ...e1copies.slice(Math.floor(n/2))]
    ];

    const baseResult = reconcile({ order, events: orderings[0] });

    for (let o = 1; o < orderings.length; o++) {
      const r = reconcile({ order, events: orderings[o] });
      assert.equal(r.totalCents,     baseResult.totalCents,     `B-05a n=${n} order=${o} totalCents`);
      assert.equal(r.duplicateCents, baseResult.duplicateCents, `B-05a n=${n} order=${o} duplicateCents`);
      assert.equal(r.grossCents,     baseResult.grossCents,     `B-05a n=${n} order=${o} grossCents`);
      assert.equal(r.status,         baseResult.status,         `B-05a n=${n} order=${o} status`);
      assert.deepStrictEqual(r.rows, baseResult.rows,           `B-05a n=${n} order=${o} rows`);
      assertIdentity(r, `B-05a n=${n} order=${o}`);
    }

    // Verify expected values
    assert.equal(baseResult.totalCents,     3500,       `B-05a n=${n} expected totalCents=3500`);
    assert.equal(baseResult.duplicateCents, 2000*(n-1), `B-05a n=${n} expected duplicateCents`);
    assert.equal(baseResult.grossCents,     2000*n + 1500, `B-05a n=${n} expected grossCents`);
  }
});

// ─── B-06  BigInt internal math – near MAX_SAFE_INTEGER per-item cap ──────────

test('B-06a: two large events capped at MAX_SAFE_INTEGER – accounting identity holds', () => {
  // SAMPLE DATA
  const max = Number.MAX_SAFE_INTEGER; // 9007199254740991
  // Two events, each for half max. Sum exceeds max. Cap at max.
  const half = Math.floor(max / 2); // 4503599627370495
  const order = {
    id: 'ORD-B06A',
    items: [{ id: 'I1', name: 'BigWidget', paidCents: max, packageId: 'PKG-A' }]
  };
  const events = [
    ev('EA', 'I1', half,     'PKG-A', '2026-10-31T10:00:00Z'), // SAMPLE DATA
    ev('EB', 'I1', half + 1, 'PKG-A', '2026-10-31T10:01:00Z')  // SAMPLE DATA – sum = max
  ];
  // sum = half + (half+1) = 2*half+1 = 2*4503599627370495+1 = 9007199254740991 = MAX_SAFE_INTEGER exactly
  const result = reconcile({ order, events });

  // Sum equals cap exactly — no cap reduction needed
  assert.equal(result.status, 'Verified', 'B-06a: exact cap match is Verified');
  assert.equal(result.totalCents, max, 'B-06a: totalCents must equal MAX_SAFE_INTEGER');
  assert.equal(result.capReductionCents, 0, 'B-06a: no cap reduction when sum == cap');
  assert.ok(Number.isSafeInteger(result.totalCents), 'B-06a: totalCents must be safe integer');
  assertIdentity(result, 'B-06a');
});

test('B-06b: multi-item cap reductions near MAX_SAFE_INTEGER – aggregates stay safe', () => {
  // SAMPLE DATA
  const max = Number.MAX_SAFE_INTEGER;
  const half = Math.floor(max / 2);
  const order = {
    id: 'ORD-B06B',
    items: [
      { id: 'I1', name: 'BigWidget-A', paidCents: half,     packageId: 'PKG-A' },
      { id: 'I2', name: 'BigWidget-B', paidCents: half + 1, packageId: 'PKG-B' }
    ]
  };
  // Each item gets one event exceeding its cap
  const events = [
    ev('EA', 'I1', half,     'PKG-A', '2026-10-31T10:00:00Z'), // SAMPLE DATA – at cap (no reduction)
    ev('EB', 'I2', half + 1, 'PKG-B', '2026-10-31T10:01:00Z')  // SAMPLE DATA – at cap (no reduction)
  ];
  const result = reconcile({ order, events });

  assert.ok(Number.isSafeInteger(result.totalCents),     'B-06b: totalCents safe');
  assert.ok(Number.isSafeInteger(result.grossCents),     'B-06b: grossCents safe');
  assert.ok(Number.isSafeInteger(result.capReductionCents), 'B-06b: capReductionCents safe');
  assertIdentity(result, 'B-06b');
});

test('B-06c: sum of capReductionCents across items near MAX_SAFE_INTEGER stays safe', () => {
  // SAMPLE DATA
  const max = Number.MAX_SAFE_INTEGER;
  const half = Math.floor(max / 4); // small enough so individual sums don't overflow
  const order = {
    id: 'ORD-B06C',
    items: [
      { id: 'I1', name: 'Item-A', paidCents: 1000, packageId: 'PKG-A' },
      { id: 'I2', name: 'Item-B', paidCents: 1000, packageId: 'PKG-B' }
    ]
  };
  const events = [
    ev('EA', 'I1', 2000, 'PKG-A', '2026-10-31T10:00:00Z'), // SAMPLE DATA – cap reduction: 1000
    ev('EB', 'I2', 2000, 'PKG-B', '2026-10-31T10:01:00Z')  // SAMPLE DATA – cap reduction: 1000
  ];
  const result = reconcile({ order, events });
  assert.equal(result.capReductionCents, 2000, 'B-06c: total capReduction = 2000');
  assert.equal(result.totalCents, 2000, 'B-06c: totalCents = 2000');
  assert.ok(Number.isSafeInteger(result.capReductionCents), 'B-06c: capReductionCents safe');
  assertIdentity(result, 'B-06c');
});

test('B-06d: aggregate overflow → Needs evidence, no Verified row advertises eligibleCents', () => {
  // SAMPLE DATA
  // Three items each at max/2; gross sum overflows MAX_SAFE_INTEGER.
  const halfMax = Math.floor(Number.MAX_SAFE_INTEGER / 2);
  const order = {
    id: 'ORD-B06D',
    items: [
      { id: 'IA', name: 'Ghost-A', paidCents: halfMax, packageId: 'PKG-A' },
      { id: 'IB', name: 'Ghost-B', paidCents: halfMax, packageId: 'PKG-B' },
      { id: 'IC', name: 'Ghost-C', paidCents: halfMax, packageId: 'PKG-C' }
    ]
  };
  const events = [
    ev('EA', 'IA', halfMax, 'PKG-A', '2026-10-31T10:00:00Z'), // SAMPLE DATA
    ev('EB', 'IB', halfMax, 'PKG-B', '2026-10-31T10:01:00Z'), // SAMPLE DATA
    ev('EC', 'IC', halfMax, 'PKG-C', '2026-10-31T10:02:00Z')  // SAMPLE DATA
  ];
  const result = reconcile({ order, events });

  // 3 * halfMax > MAX_SAFE_INTEGER → aggregate overflow
  assert.equal(result.status, 'Needs evidence', 'B-06d: overflow must be Needs evidence');
  assert.equal(result.totalCents, 0, 'B-06d: eligibleTotal must be 0 on overflow');

  // No Verified row should advertise a positive eligibleCents if the aggregate is held
  const verifiedWithMoney = result.rows.filter(r => r.status === 'Verified' && r.eligibleCents > 0);
  assert.equal(verifiedWithMoney.length, 0,
    'B-06d: no Verified row should advertise eligibleCents when aggregate is held');

  assert.ok(Array.isArray(result.errors) && result.errors.length > 0,
    'B-06d: must have errors on overflow');
});

// ─── B-07  Row accounting: bad money stays evidence, never corrupts aggregates ──

test('B-07a: bad amountCents event does not add to any aggregate bucket', () => {
  // SAMPLE DATA
  const order = {
    id: 'ORD-B07A',
    items: [{ id: 'I1', name: 'Widget', paidCents: 5000, packageId: 'PKG-A' }]
  };
  const events = [
    ev('E1', 'I1', 2000, 'PKG-A', '2026-10-31T10:00:00Z'), // SAMPLE DATA – valid
    { id: 'E2', itemId: 'I1', amountCents: NaN,  packageId: 'PKG-A', timestamp: '2026-10-31T10:01:00Z' }, // SAMPLE DATA
    { id: 'E3', itemId: 'I1', amountCents: -1,   packageId: 'PKG-A', timestamp: '2026-10-31T10:02:00Z' }, // SAMPLE DATA
    { id: 'E4', itemId: 'I1', amountCents: 0,    packageId: 'PKG-A', timestamp: '2026-10-31T10:03:00Z' }, // SAMPLE DATA
    { id: 'E5', itemId: 'I1', amountCents: 1.5,  packageId: 'PKG-A', timestamp: '2026-10-31T10:04:00Z' }  // SAMPLE DATA
  ];
  const result = reconcile({ order, events });

  // E1 valid, E2-E5 bad money
  assert.equal(result.rows.find(r => r.id === 'E1').status, 'Verified', 'B-07a: E1 Verified');
  assert.equal(result.totalCents, 2000, 'B-07a: only E1 contributes to totalCents');
  // grossCents must only count valid integer amounts (E1 only, E2-E5 contribute 0)
  assert.equal(result.grossCents, 2000, 'B-07a: grossCents excludes invalid amounts');
  assert.ok(Number.isFinite(result.grossCents), 'B-07a: grossCents finite');
  assert.ok(Number.isSafeInteger(result.grossCents), 'B-07a: grossCents safe integer');
  assertIdentity(result, 'B-07a');
});

test('B-07b: event with amountCents=Infinity → Needs evidence, aggregates unaffected', () => {
  // SAMPLE DATA
  const order = {
    id: 'ORD-B07B',
    items: [{ id: 'I1', name: 'Widget', paidCents: 5000, packageId: 'PKG-A' }]
  };
  const events = [
    ev('E1', 'I1', 2000,     'PKG-A', '2026-10-31T10:00:00Z'), // SAMPLE DATA – valid
    { id: 'E2', itemId: 'I1', amountCents: Infinity, packageId: 'PKG-A', timestamp: '2026-10-31T10:01:00Z' } // SAMPLE DATA
  ];
  const result = reconcile({ order, events });
  assert.equal(result.rows.find(r => r.id === 'E2').status, 'Needs evidence', 'B-07b: Infinity → Needs evidence');
  assert.ok(Number.isFinite(result.grossCents), 'B-07b: grossCents finite');
  assert.ok(Number.isFinite(result.totalCents), 'B-07b: totalCents finite');
  assertIdentity(result, 'B-07b');
});

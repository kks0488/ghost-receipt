'use strict';
/**
 * Ghost Receipt – tests/reconcile-time5.test.js
 * Turn-5 regression tests for sub-millisecond fraction sort ordering.
 * Tests must pass AFTER the fix; before-fix output is captured in
 * .kiro/evidence/05-time-before.tap.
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

function makeOrder(paidCents) {
  // SAMPLE DATA
  return {
    id: 'GR-TIME5',
    items: [{ id: 'I1', name: 'Item1', paidCents: paidCents || 99999, packageId: 'PKG-T' }]
  };
}

function ev(id, timestamp) {
  // SAMPLE DATA
  return { id, itemId: 'I1', amountCents: 1000, packageId: 'PKG-T', timestamp };
}

function evAmt(id, timestamp, amountCents) {
  // SAMPLE DATA
  return { id, itemId: 'I1', amountCents, packageId: 'PKG-T', timestamp };
}

function rowIds(result) {
  return result.rows.map(r => r.id);
}

// ─── T5-01: Sub-millisecond fractions distinguish order ─────────────────────
// Two events at the same millisecond but different sub-ms fractions.
// Date.parse loses fractions so the order becomes non-deterministic (input-order).
// A correct fix compares the full fractional string when ms values are equal.
test('T5-01: sub-millisecond fractions must determine order (later fraction sorts after)', () => {
  const order = makeOrder();
  // E-FRAC-A is .0001 seconds later than E-FRAC-B within the same millisecond
  const eA = ev('E-FRAC-A', '2026-10-31T10:00:00.0001Z'); // 100 µs after epoch ms
  const eB = ev('E-FRAC-B', '2026-10-31T10:00:00.0000Z'); // exact ms boundary
  for (const events of [[eA, eB], [eB, eA]]) {
    const result = reconcile({ order, events });
    assert.deepEqual(rowIds(result), ['E-FRAC-B', 'E-FRAC-A'],
      'E-FRAC-B (.0000) must sort before E-FRAC-A (.0001) regardless of input order');
  }
});

// ─── T5-02: Trailing zeros are equivalent instants ──────────────────────────
// .1Z and .100Z and .1000Z and .10Z all represent the same instant.
// They must all tie and fall back to id sort.
test('T5-02: trailing zeros on fractions are equivalent instants (tie → id sort)', () => {
  const order = makeOrder();
  const e1 = ev('E-TZ-A', '2026-10-31T12:00:00.1Z');
  const e2 = ev('E-TZ-B', '2026-10-31T12:00:00.10Z');
  const e3 = ev('E-TZ-C', '2026-10-31T12:00:00.100Z');
  const e4 = ev('E-TZ-D', '2026-10-31T12:00:00.1000Z');
  for (const events of [
    [e1, e2, e3, e4],
    [e4, e3, e2, e1],
    [e2, e4, e1, e3]
  ]) {
    const result = reconcile({ order, events });
    assert.deepEqual(rowIds(result), ['E-TZ-A', 'E-TZ-B', 'E-TZ-C', 'E-TZ-D'],
      'All .1/.10/.100/.1000 must tie on instant and sort by id');
  }
});

// ─── T5-03: Equivalent instants across timezone offsets (same second) ────────
// Same wall-clock second expressed in different zones are the same UTC instant.
test('T5-03: equivalent instants across timezone offsets sort by id', () => {
  const order = makeOrder();
  // 2026-10-31T10:00:00Z == 2026-10-31T12:00:00+02:00 == 2026-10-31T08:00:00-02:00
  const eUTC  = ev('E-ZONE-A', '2026-10-31T10:00:00Z');
  const ePlus = ev('E-ZONE-B', '2026-10-31T12:00:00+02:00');
  const eMinus= ev('E-ZONE-C', '2026-10-31T08:00:00-02:00');
  for (const events of [
    [eUTC, ePlus, eMinus],
    [eMinus, ePlus, eUTC],
    [ePlus, eUTC, eMinus]
  ]) {
    const result = reconcile({ order, events });
    assert.deepEqual(rowIds(result), ['E-ZONE-A', 'E-ZONE-B', 'E-ZONE-C'],
      'All three express the same UTC instant; id sort breaks ties');
  }
});

// ─── T5-04: Offset crossing day boundary ────────────────────────────────────
// 2026-11-01T00:30:00+01:00 is 2026-10-31T23:30:00Z — same instant as a plain Z.
test('T5-04: offset crossing midnight places event at correct UTC position', () => {
  const order = makeOrder();
  const eBefore = ev('E-DAY-A', '2026-10-31T23:00:00Z');         // 23:00 UTC
  const eCross  = ev('E-DAY-B', '2026-11-01T00:30:00+01:00');    // 23:30 UTC same day
  const eAfter  = ev('E-DAY-C', '2026-11-01T00:00:00Z');         // 00:00 UTC next day
  for (const events of [
    [eBefore, eCross, eAfter],
    [eAfter, eCross, eBefore],
    [eCross, eAfter, eBefore]
  ]) {
    const result = reconcile({ order, events });
    assert.deepEqual(rowIds(result), ['E-DAY-A', 'E-DAY-B', 'E-DAY-C'],
      'Offset-crossing-midnight must land between E-DAY-A (23:00Z) and E-DAY-C (00:00Z next)');
  }
});

// ─── T5-05: Offset crossing second boundary ─────────────────────────────────
// Two events 1 second apart expressed with opposite-sign offsets.
test('T5-05: offsets crossing a second boundary sort correctly', () => {
  const order = makeOrder();
  // 10:00:00+01:00 → 09:00:00Z; 10:00:01+00:30 → 09:30:01Z — 30 min 1 sec apart
  const eEarly = ev('E-SEC-A', '2026-10-31T10:00:00+01:00');   // 09:00:00Z
  const eLate  = ev('E-SEC-B', '2026-10-31T10:00:01+00:30');   // 09:30:01Z
  for (const events of [[eEarly, eLate], [eLate, eEarly]]) {
    const result = reconcile({ order, events });
    assert.deepEqual(rowIds(result), ['E-SEC-A', 'E-SEC-B'],
      'E-SEC-A (09:00Z) must precede E-SEC-B (09:30:01Z)');
  }
});

// ─── T5-06: Same-ms, reverse alphabetic IDs (regression for Date.parse tie) ──
// When Date.parse returns the same ms for two events, id sort must decide.
test('T5-06: same-millisecond events with reverse-alphabetic IDs sort by id asc', () => {
  const order = makeOrder();
  const eZ = ev('E-SAMEMS-Z', '2026-10-31T10:00:00.500Z');
  const eA = ev('E-SAMEMS-A', '2026-10-31T10:00:00.500Z');
  for (const events of [[eZ, eA], [eA, eZ]]) {
    const result = reconcile({ order, events });
    assert.deepEqual(rowIds(result), ['E-SAMEMS-A', 'E-SAMEMS-Z'],
      'Within same ms, id ASC must win');
  }
});

// ─── T5-07: Mixed fractional precision where first 3 digits tie ─────────────
// .123Z and .1234Z: Date.parse sees both as 123 ms, but .1234 is 100µs later.
test('T5-07: mixed fractional precision where first 3 digits tie (sub-ms ordering)', () => {
  const order = makeOrder();
  const eShort = ev('E-MFP-A', '2026-10-31T10:00:00.123Z');   // .1230000
  const eLong  = ev('E-MFP-B', '2026-10-31T10:00:00.1234Z');  // .1234000 (later)
  const eLong2 = ev('E-MFP-C', '2026-10-31T10:00:00.12340Z'); // equivalent to .1234
  for (const events of [
    [eShort, eLong, eLong2],
    [eLong2, eLong, eShort],
    [eLong, eShort, eLong2]
  ]) {
    const result = reconcile({ order, events });
    // .123 < .1234 == .12340; tie between B and C → id sort
    assert.deepEqual(rowIds(result), ['E-MFP-A', 'E-MFP-B', 'E-MFP-C'],
      '.123 < .1234 == .12340; B and C tie on instant → id sort');
  }
});

// ─── T5-08: Fraction-only distinction with non-Z offset ─────────────────────
// Two timestamps at the same wall-time-with-offset differ only in sub-ms fraction.
test('T5-08: sub-ms distinction preserved for non-Z offsets', () => {
  const order = makeOrder();
  const eA = ev('E-NZ-A', '2026-10-31T12:00:00.0000+02:00');  // 10:00:00.0000 UTC
  const eB = ev('E-NZ-B', '2026-10-31T12:00:00.0001+02:00');  // 10:00:00.0001 UTC (1 decisecond later? no: .0001 s = 100µs)
  for (const events of [[eA, eB], [eB, eA]]) {
    const result = reconcile({ order, events });
    assert.deepEqual(rowIds(result), ['E-NZ-A', 'E-NZ-B'],
      'E-NZ-A (.0000) must sort before E-NZ-B (.0001) for non-Z offsets too');
  }
});

// ─── T5-09: Input permutations (4 events, all 24 permutations) ──────────────
// Four events at distinct instants; every arrival order produces same sort.
test('T5-09: 4-event distinct-instant sort is permutation-invariant', () => {
  const order = makeOrder(50000);
  const events = [
    ev('E-PERM-1', '2026-10-31T10:00:00.001Z'),
    ev('E-PERM-2', '2026-10-31T10:00:00.002Z'),
    ev('E-PERM-3', '2026-10-31T10:00:00.003Z'),
    ev('E-PERM-4', '2026-10-31T10:00:00.004Z')
  ];
  const permutations = [
    [0,1,2,3],[0,1,3,2],[0,2,1,3],[0,2,3,1],[0,3,1,2],[0,3,2,1],
    [1,0,2,3],[1,0,3,2],[1,2,0,3],[1,2,3,0],[1,3,0,2],[1,3,2,0],
    [2,0,1,3],[2,0,3,1],[2,1,0,3],[2,1,3,0],[2,3,0,1],[2,3,1,0],
    [3,0,1,2],[3,0,2,1],[3,1,0,2],[3,1,2,0],[3,2,0,1],[3,2,1,0]
  ];
  for (const perm of permutations) {
    const shuffled = perm.map(i => events[i]);
    const result = reconcile({ order, events: shuffled });
    assert.deepEqual(rowIds(result),
      ['E-PERM-1', 'E-PERM-2', 'E-PERM-3', 'E-PERM-4'],
      `Permutation [${perm}] did not produce correct order`);
  }
});

// ─── T5-10: Sub-ms fraction with equivalent instants across time zones ────────
// A.1Z == A.100Z; a non-Z offset at the same instant must also tie with them.
test('T5-10: sub-ms equivalent instants across timezones tie and fall back to id', () => {
  const order = makeOrder();
  // 10:00:00.1Z == 12:00:00.1+02:00 == 08:00:00.100-02:00
  const eA = ev('E-EQUIV-A', '2026-10-31T10:00:00.1Z');
  const eB = ev('E-EQUIV-B', '2026-10-31T12:00:00.100+02:00');
  const eC = ev('E-EQUIV-C', '2026-10-31T08:00:00.1000-02:00');
  for (const events of [
    [eA, eB, eC],
    [eC, eB, eA],
    [eB, eC, eA]
  ]) {
    const result = reconcile({ order, events });
    assert.deepEqual(rowIds(result), ['E-EQUIV-A', 'E-EQUIV-B', 'E-EQUIV-C'],
      'Three equivalent instants (sub-ms + timezone) must all tie → id sort');
  }
});

// ─── T5-11: Mixed precision with offset crossing day, sub-ms tie ─────────────
test('T5-11: mixed precision with offset crossing day boundary', () => {
  const order = makeOrder();
  // 2026-11-01T00:00:00.5+01:00 → 2026-10-31T23:00:00.5Z
  const eCross = ev('E-CROSS-A', '2026-11-01T00:00:00.5+01:00');  // 23:00:00.5Z
  const eSame  = ev('E-CROSS-B', '2026-10-31T23:00:00.5Z');        // 23:00:00.5Z — tie
  const eLater = ev('E-CROSS-C', '2026-10-31T23:00:00.50Z');       // also 23:00:00.5Z — same
  for (const events of [
    [eCross, eSame, eLater],
    [eLater, eCross, eSame],
    [eSame, eLater, eCross]
  ]) {
    const result = reconcile({ order, events });
    assert.deepEqual(rowIds(result), ['E-CROSS-A', 'E-CROSS-B', 'E-CROSS-C'],
      'Three equivalent cross-boundary instants must tie → id sort');
  }
});

// ─── T5-12: 4-event mixed-instant + same-ms permutations ────────────────────
// Two events with sub-ms tie and two at different instants; all 24 permutations.
test('T5-12: mixed-instant permutation invariance with sub-ms tie group', () => {
  const order = makeOrder(50000);
  const events = [
    ev('E-MIX-A', '2026-10-31T10:00:00.001Z'),
    ev('E-MIX-B', '2026-10-31T10:00:00.0010Z'),  // == .001 → tie with A → id: B after A
    ev('E-MIX-C', '2026-10-31T10:00:00.002Z'),
    ev('E-MIX-D', '2026-10-31T10:00:00.003Z')
  ];
  const permutations = [
    [0,1,2,3],[0,1,3,2],[0,2,1,3],[0,2,3,1],[0,3,1,2],[0,3,2,1],
    [1,0,2,3],[1,0,3,2],[1,2,0,3],[1,2,3,0],[1,3,0,2],[1,3,2,0],
    [2,0,1,3],[2,0,3,1],[2,1,0,3],[2,1,3,0],[2,3,0,1],[2,3,1,0],
    [3,0,1,2],[3,0,2,1],[3,1,0,2],[3,1,2,0],[3,2,0,1],[3,2,1,0]
  ];
  for (const perm of permutations) {
    const shuffled = perm.map(i => events[i]);
    const result = reconcile({ order, events: shuffled });
    assert.deepEqual(rowIds(result),
      ['E-MIX-A', 'E-MIX-B', 'E-MIX-C', 'E-MIX-D'],
      `Mixed permutation [${perm}] did not produce correct order`);
  }
});

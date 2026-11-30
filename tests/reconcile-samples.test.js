'use strict';
/**
 * Ghost Receipt – tests/reconcile-samples.test.js
 * Tests that import the actual browser samples via Node vm and assert
 * per-case invariants, isolation / nonmutation, and input permutations.
 *
 * Run with: npm test
 *
 * SAMPLE DATA – All order IDs, event IDs, item names and monetary amounts
 * in this file are fictional.  No real transactions are represented.
 */

const { test } = require('node:test');
const assert   = require('node:assert/strict');
const vm       = require('node:vm');
const fs       = require('node:fs');
const path     = require('node:path');
const { reconcile } = require('../src/reconcile');

// ─── Load GhostSamples via vm (browser-script style) ────────────────────────
// samples.js uses `globalThis` as root; we provide a vm context that exposes
// globalThis so the IIFE registers GhostSamples correctly.

const samplesSource = fs.readFileSync(
  path.resolve(__dirname, '../src/samples.js'),
  'utf8'
);

const ctx = vm.createContext({ globalThis: {} });
vm.runInContext(samplesSource, ctx);
const GhostSamples = ctx.globalThis.GhostSamples;

// ─── Helpers ─────────────────────────────────────────────────────────────────

function deepClone(obj) {
  return JSON.parse(JSON.stringify(obj));
}

function assertIdentity(result, label) {
  const lhs = result.totalCents + result.duplicateCents +
              result.heldCents  + result.capReductionCents;
  assert.equal(lhs, result.grossCents,
    `Accounting identity failed (${label}): ${lhs} !== grossCents ${result.grossCents}`);
}

function assertSafeNonNeg(v, label) {
  assert.ok(Number.isSafeInteger(v) && v >= 0, `${label} must be a safe non-negative integer (got ${v})`);
}

// ─── Verify all four sample keys are present ──────────────────────────────
test('S-00: GhostSamples has exactly 4 keys: duplicate, legitimate, mismatch, conflict', () => {
  const keys = Object.keys(GhostSamples).sort();
  assert.deepEqual(keys, ['conflict', 'duplicate', 'legitimate', 'mismatch']);
});

// ─── Case 01 · duplicate ────────────────────────────────────────────────────

test('S-01a: case duplicate – gross $84, eligible $42, totalCents 4200', () => {
  // SAMPLE DATA
  const result = reconcile(GhostSamples.duplicate);
  assert.equal(result.grossCents,     8400);
  assert.equal(result.totalCents,     4200);
  assert.equal(result.duplicateCents, 4200);
  assert.equal(result.heldCents,      0);
  assert.equal(result.status,         'Verified');
  assertIdentity(result, 'duplicate');
});

test('S-01b: case duplicate – exactly one Duplicate row and one Verified row', () => {
  // SAMPLE DATA
  const result = reconcile(GhostSamples.duplicate);
  const dupRows = result.rows.filter(r => r.status === 'Duplicate');
  const verRows = result.rows.filter(r => r.status === 'Verified');
  assert.equal(dupRows.length, 1, 'exactly one Duplicate row');
  assert.equal(verRows.length, 1, 'exactly one Verified row');
  assert.equal(verRows[0].eligibleCents, 4200);
  assert.equal(dupRows[0].eligibleCents, 0);
});

test('S-01c: case duplicate – event id E17 on both rows', () => {
  // SAMPLE DATA
  const result = reconcile(GhostSamples.duplicate);
  assert.ok(result.rows.every(r => r.id === 'E17'), 'both rows must have id E17');
});

test('S-01d: case duplicate – nonmutation (input unchanged after reconcile)', () => {
  // SAMPLE DATA
  const before = JSON.stringify(GhostSamples.duplicate);
  reconcile(GhostSamples.duplicate);
  assert.equal(JSON.stringify(GhostSamples.duplicate), before, 'reconcile must not mutate input');
});

test('S-01e: case duplicate – deterministic output (two calls identical)', () => {
  // SAMPLE DATA
  const r1 = reconcile(GhostSamples.duplicate);
  const r2 = reconcile(GhostSamples.duplicate);
  assert.deepEqual(r1, r2, 'two calls with same input must produce identical output');
});

// ─── Case 02 · legitimate ───────────────────────────────────────────────────

test('S-02a: case legitimate – gross $60, eligible $60, both Verified', () => {
  // SAMPLE DATA
  const result = reconcile(GhostSamples.legitimate);
  assert.equal(result.grossCents,     6000);
  assert.equal(result.totalCents,     6000);
  assert.equal(result.duplicateCents, 0);
  assert.equal(result.heldCents,      0);
  assert.equal(result.status,         'Verified');
  assertIdentity(result, 'legitimate');
});

test('S-02b: case legitimate – two distinct event IDs (E21, E22)', () => {
  // SAMPLE DATA
  const result = reconcile(GhostSamples.legitimate);
  const ids = result.rows.map(r => r.id).sort();
  assert.deepEqual(ids, ['E21', 'E22']);
});

test('S-02c: case legitimate – nonmutation', () => {
  // SAMPLE DATA
  const before = JSON.stringify(GhostSamples.legitimate);
  reconcile(GhostSamples.legitimate);
  assert.equal(JSON.stringify(GhostSamples.legitimate), before);
});

test('S-02d: case legitimate – event order permutation invariant', () => {
  // SAMPLE DATA
  const data = GhostSamples.legitimate;
  const [e1, e2] = data.events;
  const r1 = reconcile({ order: data.order, events: [e1, e2] });
  const r2 = reconcile({ order: data.order, events: [e2, e1] });
  assert.equal(r1.totalCents,  r2.totalCents,  'totalCents invariant over event permutation');
  assert.equal(r1.grossCents,  r2.grossCents,  'grossCents invariant');
  assert.deepEqual(r1.rows.map(r=>r.id), r2.rows.map(r=>r.id), 'row order must be stable');
});

// ─── Case 03 · mismatch ─────────────────────────────────────────────────────

test('S-03a: case mismatch – gross $42, eligible $0, heldCents 4200', () => {
  // SAMPLE DATA
  const result = reconcile(GhostSamples.mismatch);
  assert.equal(result.grossCents,  4200);
  assert.equal(result.totalCents,  0);
  assert.equal(result.heldCents,   4200);
  assert.equal(result.status,      'Needs evidence');
  assertIdentity(result, 'mismatch');
});

test('S-03b: case mismatch – single Needs evidence row', () => {
  // SAMPLE DATA
  const result = reconcile(GhostSamples.mismatch);
  assert.equal(result.rows.length, 1);
  assert.equal(result.rows[0].status, 'Needs evidence');
  assert.equal(result.rows[0].eligibleCents, 0);
});

test('S-03c: case mismatch – nonmutation', () => {
  // SAMPLE DATA
  const before = JSON.stringify(GhostSamples.mismatch);
  reconcile(GhostSamples.mismatch);
  assert.equal(JSON.stringify(GhostSamples.mismatch), before);
});

// ─── Case 04 · conflict (A-01 fixture) ──────────────────────────────────────

test('S-04a: case conflict – gross $40, eligible $0, held $40 (A-01 invariant)', () => {
  // SAMPLE DATA — matches A-01 fixture: order GR-A01, item I1 paidCents 5000, pkg PKG-A;
  // events EX×2 with amountCents 2000, packages PKG-A and PKG-WRONG, same timestamp.
  const result = reconcile(GhostSamples.conflict);
  assert.equal(result.grossCents,  4000, 'gross must be $40 (2×$20)');
  assert.equal(result.totalCents,  0,    'eligible must be $0 — entire group held');
  assert.equal(result.heldCents,   4000, 'held must be $40');
  assert.equal(result.status,      'Needs evidence');
  assertIdentity(result, 'conflict');
});

test('S-04b: case conflict – both rows Needs evidence', () => {
  // SAMPLE DATA
  const result = reconcile(GhostSamples.conflict);
  assert.equal(result.rows.length, 2, 'two rows expected');
  assert.ok(result.rows.every(r => r.status === 'Needs evidence'),
    'every row must be Needs evidence');
  assert.ok(result.rows.every(r => r.eligibleCents === 0),
    'every row eligibleCents must be 0');
});

test('S-04c: case conflict – both rows share event id EX', () => {
  // SAMPLE DATA
  const result = reconcile(GhostSamples.conflict);
  assert.ok(result.rows.every(r => r.id === 'EX'), 'both rows must have id EX');
});

test('S-04d: case conflict – both actual packages shown correctly (not duplicated)', () => {
  // SAMPLE DATA
  // The fixture has events[0].packageId = 'PKG-A' and events[1].packageId = 'PKG-WRONG'.
  // A buggy .find(e=>e.id===row.id) would return events[0] for both rows (both EX),
  // showing PKG-A twice.  The correct output has one row with PKG-A and one with PKG-WRONG.
  const result = reconcile(GhostSamples.conflict);
  const pkgs = result.rows.map(r => r.packageId).sort();
  assert.deepEqual(pkgs, ['PKG-A', 'PKG-WRONG'],
    'both actual package IDs must appear in rows — not duplicated by .find()');
});

test('S-04e: case conflict – order id GR-A01, item I1 paidCents 5000, pkg PKG-A (corrected: original payment $50, arrivals $20 each)', () => {
  // SAMPLE DATA — verify fixture identity against A-01 (corrected: paidCents=5000, amountCents=2000 each)
  assert.equal(GhostSamples.conflict.order.id, 'GR-A01');
  assert.equal(GhostSamples.conflict.order.items[0].id, 'I1');
  assert.equal(GhostSamples.conflict.order.items[0].paidCents, 5000);
  assert.equal(GhostSamples.conflict.order.items[0].packageId, 'PKG-A');
  assert.equal(GhostSamples.conflict.events[0].id, 'EX');
  assert.equal(GhostSamples.conflict.events[1].id, 'EX');
  assert.equal(GhostSamples.conflict.events[0].amountCents, 2000);
  assert.equal(GhostSamples.conflict.events[1].amountCents, 2000);
  assert.equal(GhostSamples.conflict.events[0].packageId, 'PKG-A');
  assert.equal(GhostSamples.conflict.events[1].packageId, 'PKG-WRONG');
  assert.equal(GhostSamples.conflict.events[0].timestamp,
               GhostSamples.conflict.events[1].timestamp,
               'both events must share the same timestamp (A-01)');
});

test('S-04f: case conflict – nonmutation', () => {
  // SAMPLE DATA
  const before = JSON.stringify(GhostSamples.conflict);
  reconcile(GhostSamples.conflict);
  assert.equal(JSON.stringify(GhostSamples.conflict), before);
});

test('S-04g: case conflict – deterministic output', () => {
  // SAMPLE DATA
  const r1 = reconcile(GhostSamples.conflict);
  const r2 = reconcile(GhostSamples.conflict);
  assert.deepEqual(r1, r2);
});

test('S-04h: case conflict – event order permutation invariant', () => {
  // SAMPLE DATA
  const data = GhostSamples.conflict;
  const [e1, e2] = data.events;
  const r1 = reconcile({ order: data.order, events: [e1, e2] });
  const r2 = reconcile({ order: data.order, events: [e2, e1] });
  assert.equal(r1.totalCents,  r2.totalCents);
  assert.equal(r1.grossCents,  r2.grossCents);
  assert.equal(r1.heldCents,   r2.heldCents);
  assert.equal(r1.status,      r2.status);
  // Both rows Needs evidence in both permutations
  assert.ok(r1.rows.every(r => r.status === 'Needs evidence'));
  assert.ok(r2.rows.every(r => r.status === 'Needs evidence'));
});

test('S-04i: case conflict – all monetary aggregates safe non-negative integers', () => {
  // SAMPLE DATA
  const result = reconcile(GhostSamples.conflict);
  assertSafeNonNeg(result.grossCents,          'grossCents');
  assertSafeNonNeg(result.totalCents,          'totalCents');
  assertSafeNonNeg(result.duplicateCents,      'duplicateCents');
  assertSafeNonNeg(result.heldCents,           'heldCents');
  assertSafeNonNeg(result.capReductionCents,   'capReductionCents');
});

// ─── Cross-case isolation ─────────────────────────────────────────────────────

test('S-ISO-01: calling reconcile on case conflict does not affect case duplicate result', () => {
  // SAMPLE DATA
  reconcile(GhostSamples.conflict);
  const result = reconcile(GhostSamples.duplicate);
  assert.equal(result.totalCents, 4200, 'case duplicate result must be unaffected');
  assert.equal(result.status, 'Verified');
});

test('S-ISO-02: calling reconcile on case duplicate does not affect case conflict result', () => {
  // SAMPLE DATA
  reconcile(GhostSamples.duplicate);
  const result = reconcile(GhostSamples.conflict);
  assert.equal(result.totalCents, 0, 'case conflict result must be unaffected');
  assert.equal(result.status, 'Needs evidence');
});

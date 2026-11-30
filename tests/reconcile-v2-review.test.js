'use strict';
// Coordinator review regressions. Kiro must implement the fix.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {reconcile}=require('../src/reconcile');
const order={id:'REVIEW-PRECISION',items:[{id:'I',paidCents:100,packageId:'P'}]};
const event=(id,timestamp)=>({id,itemId:'I',amountCents:20,packageId:'P',timestamp});
for(const [name,earlier,later] of [
 ['full 16-place fraction','2026-10-31T10:00:00.0000000000000001Z','2026-10-31T10:00:00.0000000000000002Z'],
 ['pre-epoch full fraction','1969-12-31T23:59:59.9999999999999991Z','1969-12-31T23:59:59.9999999999999992Z'],
 ['equivalent offset with 24-place fraction','2026-10-31T12:00:00.000000000000000000000001+02:00','2026-10-31T10:00:00.000000000000000000000002Z']
])test('V2 review: '+name+' keeps chronological order in both permutations',()=>{
 const a=event('A-LATER',later),b=event('B-EARLIER',earlier);
 for(const events of [[a,b],[b,a]]){
  const result=reconcile({order,events});
  assert.deepEqual(result.rows.map(r=>r.id),['B-EARLIER','A-LATER']);
  assert.equal(result.totalCents,40);assert.equal(result.status,'Verified');
 }
});
test('V2 review: equivalent UTC instants with same ID use deterministic timestamp-text tie break',()=>{
 const a=event('EX','2026-10-31T10:00:00.1Z');
 const b=event('EX','2026-10-31T12:00:00.100+02:00');
 // Full precision comparison must preserve equal-instant ties deterministically.
 // Only after instant/id/status/package/amount/item ties, compare timestamp text.
 const one=reconcile({order,events:[a,b]}),two=reconcile({order,events:[b,a]});
 assert.equal(one.status,'Needs evidence');assert.equal(one.totalCents,0);
 assert.deepEqual(one,two,'Equal instants with different raw timestamp strings must not retain input-order dependent rows; add a final timestamp-text tie break.');
});

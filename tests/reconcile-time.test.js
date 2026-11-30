'use strict';
// Coordinator review regressions; these two tests were not authored by Kiro.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {reconcile}=require('../src/reconcile.js');
// SAMPLE DATA — fictional monetary fixtures only.
const order={id:'SAMPLE-TIME',items:[{id:'COAT',name:'Sample coat',paidCents:10000,packageId:'P-TIME'}]};
const event=(id,timestamp)=>({id,itemId:'COAT',amountCents:4200,packageId:'P-TIME',timestamp});
test('Review: ambiguous, unzoned and impossible dates need evidence',()=>{
 for(const timestamp of ['2026-10-31','10/31/2026','2026-10-31T10:00:00','2026-02-30T10:00:00Z','2026-10-31T24:01:00Z','2026-10-31T10:00:00+25:00']){
  const result=reconcile({order,events:[event('E-TIME',timestamp)]});
  assert.equal(result.status,'Needs evidence',timestamp);
  assert.equal(result.totalCents,0,timestamp);
 }
 for(const timestamp of ['2026-10-31T10:00:00Z','2026-10-31T10:00:00.123Z','2026-10-31T10:00:00+02:00','2028-02-29T10:00:00Z']){
  assert.equal(reconcile({order,events:[event('E-TIME',timestamp)]}).totalCents,4200,timestamp);
 }
});
test('Review: chronological record order compares actual instants across time zones',()=>{
 const early=event('E-EARLY','2026-10-31T10:00:00+02:00'); // 08:00 UTC
 const late=event('E-LATE','2026-10-31T09:00:00Z');
 for(const events of [[early,late],[late,early]]){
  const result=reconcile({order,events});
  assert.equal(result.totalCents,8400);
  assert.deepEqual(result.rows.map(row=>row.id),['E-EARLY','E-LATE']);
 }
});

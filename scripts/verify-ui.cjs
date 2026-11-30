/* Optional visual checks: npm install --no-save --package-lock=false playwright */
'use strict';
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
(async()=>{
 const browser=await chromium.launch({headless:true,...(process.env.GHOST_CHROMIUM?{executablePath:process.env.GHOST_CHROMIUM}:{})});
 const failures=[],requests=[];let checks=0;
 try{
  // ── 1440×1024 viewport (four cards must fit without page scroll) ──────────
  const context=await browser.newContext({viewport:{width:1440,height:1024},deviceScaleFactor:1,reducedMotion:'reduce'});
  await context.setOffline(true);
  const page=await context.newPage();
  page.on('pageerror',e=>failures.push(e.message));
  page.on('request',r=>{if(!r.url().startsWith('file:'))requests.push(r.url());});
  await page.goto(pathToFileURL(path.resolve(__dirname,'../index.html')).href);
  await page.waitForSelector('#timeline .record');

  // Basic identity checks
  assert.equal(await page.title(),'Ghost Receipt — The refund evidence room');checks++;
  assert.equal(await page.locator('.sample-label').innerText(),'sample data');checks++;
  assert.equal(await page.locator('.sealed svg').evaluate(e=>getComputedStyle(e).animationName),'none');checks++;
  // Preview only note
  assert.ok((await page.locator('.preview-note').innerText()).includes('Preview only'));checks++;
  assert.ok((await page.locator('.preview-note').innerText()).includes('No refund is issued'));checks++;
  assert.ok((await page.locator('.preview-note').innerText()).includes('Original records stay intact'));checks++;

  // ── 00-sealed.png: case 01 before any interaction ───────────────────────
  // Case 01 starts sealed — casebook tag is "Review pending", not Duplicate/Verified
  await page.locator('[data-case="duplicate"]').click();
  assert.equal(await page.locator('#case-state').innerText(),'Review pending');checks++;
  // Ghost row is present and clickable as a clue (no verdict label visible yet)
  assert.ok(await page.locator('.ghost-record').isVisible());checks++;
  assert.equal(await page.locator('[data-case=duplicate] .case-tag').innerText(),'Review pending');checks++;
  assert.ok(!/Duplicate|Verified|REPLAY/.test(await page.locator('[data-case=duplicate]').innerText()));checks++;
  assert.equal(await page.locator('.ghost-record .record-icon svg').count(),1);checks++;
  assert.deepEqual(await page.locator('#timeline button .record-status').allTextContents(),['Arrival recorded','Arrival recorded']);checks++;
  assert.equal(await page.locator('#recalculate').isDisabled(),true);checks++;
  await page.evaluate(()=>document.activeElement.blur());
  await page.screenshot({path:path.resolve(__dirname,'../shots/00-sealed.png'),fullPage:true,animations:'disabled'});

  // ── 01-paired.png: case 01 after ghost-row click ─────────────────────────
  // Click the ghost row — evidence should open with paired source/replay labels
  await page.locator('.ghost-record').click();
  assert.equal(await page.locator('#inspect').getAttribute('aria-pressed'),'true');checks++;
  assert.equal(await page.locator('#eligible').innerText(),'—');checks++;
  assert.equal(await page.locator('[data-case=duplicate] .case-tag').innerText(),'Evidence inspected');checks++;
  assert.equal(await page.locator('.paired-source').count(),1);checks++;
  assert.equal(await page.locator('.paired-replay').count(),1);checks++;
  // Recalculate becomes available after ghost-row click
  assert.equal(await page.locator('#recalculate').isDisabled(),false);checks++;
  // Paired labels appear: SOURCE and REPLAY
  const rowTitles=await page.locator('#timeline button .record-title').allInnerTexts();
  assert.ok(rowTitles.some(t=>t.includes('SOURCE')),'SOURCE label must appear');checks++;
  assert.ok(rowTitles.some(t=>t.includes('REPLAY')),'REPLAY label must appear');checks++;
  // State chip shows inspected but not verdict
  assert.notEqual(await page.locator('#case-state').innerText(),'Duplicate');checks++;
  assert.notEqual(await page.locator('#case-state').innerText(),'Verified');checks++;
  // Evidence panel open with proof-title 'Source / replay'
  assert.ok((await page.locator('#evidence-body').innerText()).toLowerCase().includes('source / replay'));checks++;
  await page.evaluate(()=>document.activeElement.blur());
  await page.screenshot({path:path.resolve(__dirname,'../shots/01-paired.png'),fullPage:true,animations:'disabled'});

  // ── Recalculate case 01 and check excluded/preserved linkage ──────────────
  await page.keyboard.press('r');
  assert.equal(await page.locator('#gross').innerText(),'$84.00');checks++;
  assert.equal(await page.locator('#eligible').innerText(),'$42.00');checks++;
  assert.equal(await page.locator('#case-state').innerText(),'Verified');checks++;
  assert.equal(await page.locator('[data-case=duplicate] .case-tag').innerText(),'Replay excluded');checks++;
  // Source row says "preserved" and replay says "excluded" in row text
  const rowTextsCalc=await page.locator('#timeline button').allInnerTexts();
  assert.ok(rowTextsCalc.some(t=>t.includes('preserved')),'source must say preserved');checks++;
  assert.ok(rowTextsCalc.some(t=>t.includes('excluded')),'replay must say excluded');checks++;
  // Evidence panel references both source and replay
  const evidenceText=await page.locator('#evidence-body').innerText();
  assert.ok(evidenceText.includes('Source (E17)'),'evidence must name Source (E17)');checks++;
  assert.ok(evidenceText.includes('Replay (E17)'),'evidence must name Replay (E17)');checks++;
  assert.ok(evidenceText.includes('preserved'),'evidence must reference preserved');checks++;
  assert.ok(evidenceText.includes('excluded'),'evidence must reference excluded');checks++;
  // Status rows: source Verified, replay Duplicate
  const statusTexts=await page.locator('#timeline button .record-status').allTextContents();
  assert.ok(statusTexts.includes('Verified'),'source row must show Verified after calc');checks++;
  assert.ok(statusTexts.includes('Duplicate'),'replay row must show Duplicate after calc');checks++;
  // Existing 01-duplicate.png (post-calculate state for case duplicate)
  await page.evaluate(()=>document.activeElement.blur());
  await page.screenshot({path:path.resolve(__dirname,'../shots/01-duplicate.png'),fullPage:true,animations:'disabled'});

  // ── Reset seals case 01 ───────────────────────────────────────────────────
  await page.keyboard.press('x');
  assert.equal(await page.locator('#eligible').innerText(),'—');checks++;
  assert.equal(await page.locator('#case-state').innerText(),'Review pending');checks++;
  assert.equal(await page.locator('#recalculate').isDisabled(),true);checks++;
  // Sealed again: no SOURCE/REPLAY labels visible
  const sealedTitles=await page.locator('#timeline button .record-title').allInnerTexts();
  assert.ok(!sealedTitles.some(t=>t.includes('SOURCE')),'SOURCE must be hidden after reset');checks++;
  assert.ok(!sealedTitles.some(t=>t.includes('REPLAY')),'REPLAY must be hidden after reset');checks++;

  // ── Case switching seals case 01 ─────────────────────────────────────────
  // Open case 01, inspect, then switch to case 02 and back
  await page.locator('.ghost-record').click();
  assert.equal(await page.locator('#inspect').getAttribute('aria-pressed'),'true');checks++;
  await page.locator('[data-case="legitimate"]').click();
  await page.locator('[data-case="duplicate"]').click();
  assert.equal(await page.locator('#case-state').innerText(),'Review pending');checks++;
  assert.equal(await page.locator('#recalculate').isDisabled(),true);checks++;

  // ── Cases 02, 03, 04 — standard I/R/X flow ───────────────────────────────
  const cases=[
    ['legitimate','$60.00','$60.00','Verified','02-verified.png'],
    ['mismatch',  '$42.00','$0.00', 'Needs evidence','03-needs-evidence.png'],
    ['conflict',  '$40.00','$0.00', 'Needs evidence','04-conflict-hold.png']
  ];
  for(const [caseKey,gross,total,status,file] of cases){
   await page.locator(`[data-case="${caseKey}"]`).click();
   assert.equal(await page.locator('#eligible').innerText(),'—');checks++;
   assert.equal(await page.locator('#recalculate').isDisabled(),true);checks++;
   // R before I must not calculate
   await page.keyboard.press('r');
   assert.equal(await page.locator('#eligible').innerText(),'—');checks++;
   await page.keyboard.press('i');
   assert.equal(await page.locator('#recalculate').isEnabled(),true);checks++;
   await page.keyboard.press('r');
   assert.equal(await page.locator('#gross').innerText(),gross);checks++;
   assert.equal(await page.locator('#eligible').innerText(),total);checks++;
   assert.equal(await page.locator('#case-state').innerText(),status);checks++;
   // Conflict case: both rows Needs evidence; both packages shown
   if(caseKey==='conflict'){
     const conflictStatuses=await page.locator('#timeline button .record-status').allTextContents();
     assert.ok(conflictStatuses.filter(s=>s==='Needs evidence').length===2,'both conflict rows must be Needs evidence');checks++;
     // Both packages must appear
     const metaTexts=await page.locator('#timeline button .record-meta').allTextContents();
     assert.ok(metaTexts.some(t=>t.includes('PKG-A')),'PKG-A must appear');checks++;
     assert.ok(metaTexts.some(t=>t.includes('PKG-WRONG')),'PKG-WRONG must appear');checks++;
     assert.ok(metaTexts.every(t=>t.startsWith('10:00:00')),'A-01 timeline uses actual arrival time');checks++;
     assert.ok((await page.locator('#order-info').innerText()).includes('$50.00'),'A-01 uses original $50 payment limit');checks++;
     assert.deepEqual(await page.locator('#timeline button .record-meta').evaluateAll(rows=>rows.map(e=>e.textContent.split(' · ').at(-1))),['PKG-A','PKG-WRONG']);checks++;
     // Evidence panel references both packages and A-01
     const conflictEvidence=await page.locator('#evidence-body').innerText();
     assert.ok(conflictEvidence.includes('PKG-A'),'evidence must name PKG-A');checks++;
     assert.ok(conflictEvidence.includes('PKG-WRONG'),'evidence must name PKG-WRONG');checks++;
     assert.ok(conflictEvidence.includes('A-01'),'evidence must reference A-01');checks++;
   }
   // Browser-side reconcile result check
   const data=await page.evaluate(caseKey=>({result:GhostReceipt.reconcile(GhostSamples[caseKey])}),caseKey);
   assert.equal(data.result.totalCents,Math.round(Number(total.replace(/[$,]/g,''))*100));checks++;
   // No horizontal overflow
   const overflowing=await page.evaluate(()=>[...document.querySelectorAll('main,button,.record,.evidence')].filter(e=>e.scrollWidth>e.clientWidth+2).map(e=>e.className));
   assert.deepEqual(overflowing,[]);checks++;
   // No page scroll needed at 1440×1024
   assert.equal(await page.evaluate(()=>document.documentElement.scrollHeight<=innerHeight),true);checks++;
   await page.evaluate(()=>document.activeElement.blur());
   await page.screenshot({path:path.resolve(__dirname,'../shots',file),fullPage:true,animations:'disabled'});
   // Quiet view
   await page.locator('#quiet').click();
   assert.equal(await page.locator('#case-state').innerText(),status);checks++;
   const qText=await page.locator('#evidence-body').innerText();
   assert.ok(qText.includes(caseKey==='legitimate'?'VERIFIED':'NEEDS EVIDENCE'));checks++;
   assert.equal(await page.locator('.sealed svg').count(),0);checks++;
   await page.locator('#quiet').click();
   await page.keyboard.press('x');
   assert.equal(await page.locator('#eligible').innerText(),'—');checks++;
   assert.equal(await page.locator('#case-state').innerText(),'Review pending');checks++;
   assert.equal(await page.locator('#recalculate').isDisabled(),true);checks++;
  }

  // ── 1920×1080 viewport: four cards without scroll ─────────────────────────
  await page.setViewportSize({width:1920,height:1080});
  for(const key of ['duplicate','legitimate','mismatch','conflict']){
   await page.locator(`[data-case="${key}"]`).click();await page.keyboard.press('i');await page.keyboard.press('r');
   assert.equal(await page.evaluate(()=>document.documentElement.scrollHeight<=innerHeight),true,key);checks++;
  }
  await page.keyboard.press('x');

  // ── 375px mobile: no horizontal overflow ─────────────────────────────────
  await page.setViewportSize({width:375,height:900});
  await page.locator('[data-case="duplicate"]').click();await page.keyboard.press('i');await page.keyboard.press('r');
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);checks++;
  // Quiet view on mobile shows status as text
  await page.locator('#quiet').click();
  assert.equal(await page.locator('#case-state').innerText(),'Verified');checks++;
  // Source/replay status visible
  assert.ok((await page.locator('#timeline button').allInnerTexts()).some(t=>t.includes('Duplicate')));checks++;
  await page.locator('#quiet').click();

  // ── Offline / no external requests ───────────────────────────────────────
  assert.deepEqual(failures,[]);checks++;
  assert.deepEqual(requests,[]);checks++;

  await context.close();

  // ── 1440px screenshot of four case cards for reference ───────────────────
  const ctx2=await browser.newContext({viewport:{width:1440,height:1024},deviceScaleFactor:1,reducedMotion:'reduce'});
  await ctx2.setOffline(true);
  const page2=await ctx2.newPage();
  await page2.goto(pathToFileURL(path.resolve(__dirname,'../index.html')).href);
  await page2.waitForSelector('#timeline .record');
  await page2.evaluate(()=>document.activeElement&&document.activeElement.blur());
  await ctx2.close();

  console.log(`PASS: ${checks} UI assertions; file:// offline; sealed case 01 neutral; ghost-row click paired reveal; excluded/preserved linkage; conflict both packages + A-01; 4-case layout fits 1440×1024 and 1920×1080 without scroll; mobile no horizontal overflow; keyboard I/R/X; reset/case-switch reseal; reduced motion; Quiet view; zero page errors; zero external requests.`);
  console.log(`Screenshots: 00-sealed.png 01-paired.png 01-duplicate.png 02-verified.png 03-needs-evidence.png 04-conflict-hold.png`);
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});

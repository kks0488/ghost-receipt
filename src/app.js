(function(){
'use strict';

// ── Utilities ──────────────────────────────────────────────────────────────
const $=id=>document.getElementById(id);
const money=c=>new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(c/100);
const ghost='<svg aria-hidden="true"><use href="#ghost"/></svg>';

// Extract UTC HH:MM:SS from an ISO timestamp for display in the timeline.
function timeDisplay(ts) {
  if (!ts || typeof ts !== 'string') return '??:??:??';
  var d = new Date(ts);
  if (isNaN(d)) return '??:??:??';
  var h = d.getUTCHours(), m = d.getUTCMinutes(), s = d.getUTCSeconds();
  return (h<10?'0':'')+h+':'+(m<10?'0':'')+m+':'+(s<10?'0':'')+s;
}

// ── State ──────────────────────────────────────────────────────────────────
let key='duplicate';
let inspected=false;   // Inspect evidence clicked
let calculated=false;  // Recalculate clicked
// For case 01 "duplicate": which row was clicked in the timeline (null | 'source' | 'replay')
let clickedRow=null;

// ── Sealed-case logic ──────────────────────────────────────────────────────
// Case 01 uses a "reveal on click" model: the ghost row is a clue.
// Before the row is clicked: timeline shows neutral labels; evidence is sealed.
// After row click: paired source+replay shown with explicit labels and highlights.
// Inspect button also opens the evidence (same as row click for non-01 cases).
// For cases 02/03/04: Inspect button is the only gate.
function isSealedCase(){return key==='duplicate';}

// ── Render ─────────────────────────────────────────────────────────────────
function render(){
  const data=GhostSamples[key];
  const result=GhostReceipt.reconcile(data);
  const paid=data.order.items.reduce((n,i)=>n+i.paidCents,0);
  const held=result.status==='Needs evidence';
  const duplicate=result.rows.some(r=>r.status==='Duplicate');
  const conflict=result.rows.every(r=>r.status==='Needs evidence') && result.rows.length>1 &&
                 result.rows.every(r=>r.id===result.rows[0].id);

  // For case 01 seal: "inspected" means the ghost row was clicked OR inspect button pressed.
  // For other cases: "inspected" means inspect button pressed.
  const evidenceOpen = isSealedCase() ? (inspected || clickedRow!==null) : inspected;

  // Sort rows: source before replay for display (Verified/null sorts before Duplicate).
  const displayRows=result.rows.slice().sort((a,b)=>{
    if(a.id===b.id&&a.timestamp===b.timestamp){
      const rank={Verified:0,Duplicate:1,'Needs evidence':2};
      return (rank[a.status]||0)-(rank[b.status]||0);
    }
    return 0;
  });

  // ── Casebook active state ──
  document.querySelectorAll('[data-case]').forEach(b=>{
    const on=b.dataset.case===key;
    b.classList.toggle('active',on);
    b.setAttribute('aria-pressed',String(on));
    if(b.dataset.case==='duplicate') b.querySelector('.case-tag').textContent=on&&evidenceOpen?(calculated?'Replay excluded':'Evidence inspected'):'Review pending';
  });

  // ── Case heading ──
  $('case-ref').textContent=`CASE ${data.number} · ORDER ${data.order.id}`;
  $('case-title').textContent=data.title;

  // State chip: for sealed case, don't reveal verdict label until calculated.
  let chipText, chipClass='state-chip';
  if(calculated){
    chipText=result.status;
    chipClass+=(held?' held':' verified');
  } else if(isSealedCase() && !evidenceOpen){
    chipText='Review pending';
  } else if(!calculated && evidenceOpen){
    chipText=isSealedCase()?'Evidence inspected':'Evidence inspected';
  } else {
    chipText='Review pending';
  }
  $('case-state').textContent=chipText;
  $('case-state').className=chipClass;

  // ── Amounts ──
  $('gross').textContent=money(result.grossCents);
  $('eligible').textContent=calculated?money(result.totalCents):'—';
  if(calculated){
    if(held) $('amount-caption').textContent=`${money(result.heldCents)} held for evidence`;
    else if(duplicate) $('amount-caption').textContent=`${money(result.duplicateCents)} replay excluded`;
    else $('amount-caption').textContent='Both returns count in full';
  } else {
    $('amount-caption').textContent='Inspect before recalculating';
  }
  $('order-info').textContent=`Original payment · ${money(paid)}`;
  $('record-count').textContent=`${data.events.length+1} records`;

  // ── Timeline ──
  // Identify source vs replay indices for case 01 highlight.
  // source = displayRows[0] (the first copy, status Verified post-calc or pending),
  // replay = displayRows[1] (second copy, status Duplicate post-calc or pending).
  let sourceIdx=0, replayIdx=1; // indices into displayRows for case 01

  const orderHtml=`<div class="record order"><div class="record-icon" aria-hidden="true">▤</div><div><div class="record-title">Original order recorded</div><div class="record-meta">09:00:00 · ${data.order.items.map(i=>i.name).join(' + ')}</div></div><div class="record-right"><span class="record-money">${money(paid)}</span><span class="record-status">Paid · item limits set</span></div></div>`;

  const rowsHtml=displayRows.map((row,i)=>{
    const isDup=row.status==='Duplicate';
    const isHeld=row.status==='Needs evidence';
    // Find the matching event from input data by position (not .find by id, to avoid first-match bug for conflict case).
    const displayTime=typeof row.timestamp==='string'?row.timestamp.slice(11,19):'Time unavailable';
    const orderItem=data.order.items.find(x=>x.id===row.itemId);

    // For sealed case 01: label assignment
    let rowLabel=''; // 'SOURCE' | 'REPLAY' | ''
    let isSourceRow=false, isReplayRow=false;
    if(isSealedCase() && duplicate){
      if(i===sourceIdx){isSourceRow=true; rowLabel='SOURCE';}
      else if(i===replayIdx){isReplayRow=true; rowLabel='REPLAY';}
    }

    // Visual state classes
    let cls='record';
    if(isDup) cls+=' ghost-record';
    if(calculated && isDup) cls+=' resolved';
    if(evidenceOpen && isHeld) cls+=' held-record';

    // Paired highlight classes (applied only for case 01 when evidence open)
    if(isSealedCase() && evidenceOpen){
      if(isSourceRow) cls+=' paired-source';
      if(isReplayRow) cls+=' paired-replay';
    }
    // Extra highlight when that specific row was clicked
    if(isSealedCase() && clickedRow==='source' && isSourceRow) cls+=' pair-focused';
    if(isSealedCase() && clickedRow==='replay' && isReplayRow) cls+=' pair-focused';

    // Row title
    let rowTitle='';
    if(isSealedCase()){
      if(!evidenceOpen){
        rowTitle=isDup?'Return record arrived':'Return record arrived';
      } else {
        // After row click / inspect: reveal source vs replay labels
        rowTitle=isSourceRow?'Return record · source':'Return record · replay';
      }
    } else if(conflict){
      rowTitle=`Return record · ${orderItem?orderItem.name:row.itemId}`;
    } else {
      rowTitle=isDup?'Return record arrived again':`Return received · ${orderItem?orderItem.name:row.itemId}`;
    }

    // Package display: use the event's actual packageId (preserves conflict packages correctly)
    const displayPkg=row.packageId;

    // Status label
    let statusLabel='';
    if(!evidenceOpen && isSealedCase()){
      statusLabel=isDup?'Arrival recorded':'Arrival recorded';
    } else if(evidenceOpen && isSealedCase() && !calculated){
      statusLabel=isSourceRow?'Source':'Replay';
    } else if(calculated){
      statusLabel=row.status;
    } else {
      statusLabel=isHeld?'Unreviewed':'Unreviewed';
    }

    // Money decoration
    let moneyClass='record-money';
    if(calculated && isDup) moneyClass+=' strikethrough';

    // Amount label suffix for calculated case 01
    let amtSuffix='';
    if(calculated && isSealedCase() && isSourceRow) amtSuffix=' · preserved';
    if(calculated && isSealedCase() && isReplayRow) amtSuffix=' · excluded';

    // Data attributes for paired reveal
    const dataAttrs=isSealedCase()
      ? ` data-evidence data-row-role="${isSourceRow?'source':isReplayRow?'replay':'other'}"`
      : ' data-evidence';

    return `<button type="button"${dataAttrs} class="${cls}"><div class="record-icon">${isDup?ghost:'↳'}</div><div><div class="record-title">${rowTitle}${rowLabel&&evidenceOpen?` <span class="row-role-label row-role-${rowLabel.toLowerCase()}">${rowLabel}</span>`:''}</div><div class="record-meta">${displayTime} · ${row.id} · ${displayPkg}</div></div><div class="record-right"><span class="${moneyClass}">${money(row.amountCents)}${amtSuffix}</span><span class="record-status">${statusLabel}</span></div></button>`;
  }).join('');

  $('timeline').innerHTML=orderHtml+rowsHtml;
  $('timeline').querySelectorAll('[data-evidence]').forEach(btn=>{
    btn.addEventListener('click',()=>inspectRow(btn.dataset.rowRole));
  });

  // ── Inspect / Recalculate button state ──
  $('recalculate').disabled=isSealedCase() ? !evidenceOpen : !inspected;
  $('inspect').setAttribute('aria-pressed',String(isSealedCase()?evidenceOpen:inspected));

  // ── Verdict box ──
  let vtitle=data.hint, vdesc=data.description, vsym='?';
  if(isSealedCase()){
    if(!evidenceOpen){
      vtitle=data.hint;
      vdesc=data.description;
      vsym='?';
    } else if(!calculated){
      // Ghost row clicked / inspect pressed — show paired clue
      vtitle='One identity. The exact same contents.';
      vdesc='E17 matches on item, amount, package and event time. The source is real. Its replay is a ghost. Recalculate to exclude the extra $42.00.';
      vsym='⌕';
    } else {
      vtitle='Ghost found. The extra $42.00 is gone.';
      vdesc=`Two arrivals, one return. The source (E17) is preserved at ${money(result.totalCents)}. Its replay is excluded. Eligible preview: ${money(result.totalCents)}.`;
      vsym='✓';
    }
  } else if(evidenceOpen && !calculated){
    if(conflict){
      vtitle='Same ID. Incompatible packages.';
      vdesc='Event EX arrived twice with the same ID but different packages. When a payload conflicts, neither copy can be trusted. Hold both.';
      vsym='⌕';
    } else if(held){
      vtitle='The package needs evidence.';
      vdesc='Expected PK-088. Received PK-089. Recalculate to see the held amount.';
      vsym='⌕';
    } else {
      vtitle='Two identities. Two valid returns.';
      vdesc='E21 and E22 share a time, but refer to different items. Recalculate to preserve both.';
      vsym='⌕';
    }
  } else if(calculated){
    if(conflict||held){
      vtitle='Hold the refund. Keep the evidence.';
      vdesc=`${money(result.heldCents)} needs matching package evidence. Eligible preview stays ${money(result.totalCents)}.`;
      vsym='!';
    } else {
      vtitle='No ghost here. The full $60.00 belongs.';
      vdesc='Same timestamp, distinct items. Neither return was discarded.';
      vsym='✓';
    }
  }
  $('verdict').className='verdict'+(calculated?(held||conflict?' hold':' done'):'');
  $('verdict').innerHTML=`<span class="verdict-symbol" aria-hidden="true">${vsym}</span><div><strong>${vtitle}</strong><p>${vdesc}</p></div>`;

  // ── Evidence panel ──
  $('evidence-title').textContent=evidenceOpen
    ?(conflict?'Two copies. One ID. Two packages.'
      :duplicate?'Meet the source and its replay.'
      :held?'A broken link.'
      :'Two returns, two identities.')
    :'Every ghost has a source.';
  $('evidence-intro').textContent=evidenceOpen
    ?'The original record stays intact. Only the eligible preview changes.'
    :'Inspect a return to see what the records actually agree on.';

  if(!evidenceOpen){
    $('evidence-body').innerHTML=`<div class="sealed">${ghost}<strong>Evidence is waiting.</strong><span>Start with Inspect evidence.</span></div>`;
    return;
  }

  // Build evidence rows based on case type
  let proofRows=[], proofTitle='', proofNote='', proofNoteClass='proof-note', stamp='';

  if(isSealedCase()&&duplicate){
    // Case 01: paired source / replay with explicit labels + reference IDs
    proofTitle='Source / replay';
    proofRows=[
      ['Return identity','E17 = E17'],
      ['Item','COAT = COAT'],
      ['Amount','$42.00 = $42.00'],
      ['Package','PK-042 = PK-042'],
      ['Event time','10:12:00 = 10:12:00']
    ];
    if(calculated){
      proofRows.push(['Source (E17)','$42.00 · preserved']);
      proofRows.push(['Replay (E17)','$42.00 · excluded']);
    }
    proofNote='Every business field matches. This is one return arriving twice, not a second refund. The source is kept; its replay is excluded.';
    stamp='DUPLICATE';
  } else if(conflict){
    // Case 04: conflict — show both actual packages
    const evA=data.events[0], evB=data.events[1];
    proofTitle='Conflict comparison · A-01';
    proofRows=[
      ['Return identity','EX = EX'],
      ['Item','I1 = I1'],
      ['Amount','$20.00 = $20.00'],
      ['Package (arrival 1)',evA.packageId],
      ['Package (arrival 2)',evB.packageId],
      ['Event time','10:00:00 = 10:00:00']
    ];
    if(calculated){
      proofRows.push(['Arrival 1','$20.00 · held']);
      proofRows.push(['Arrival 2','$20.00 · held']);
    }
    proofNote='Same ID, different packages. When payload fields conflict the entire group is held — neither arrival can be trusted.';
    proofNoteClass='proof-note hold';
    stamp='NEEDS EVIDENCE';
  } else if(held){
    proofTitle='Package comparison';
    proofRows=[['Return record','E31'],['Item','COAT'],['Expected package','PK-088'],['Received package','PK-089'],['Claimed amount','$42.00']];
    proofNote='A package mismatch is a missing link, not proof of fraud. Keep this return on hold.';
    proofNoteClass='proof-note hold';
    stamp='NEEDS EVIDENCE';
  } else {
    proofTitle='Return / return';
    proofRows=[['Return identities','E21 ≠ E22'],['Items','COAT ≠ SCARF'],['Amounts','$42.00 + $18.00'],['Package','PK-060 · both'],['Event time','10:12:00 · both']];
    proofNote='Shared time does not mean shared identity. These are separate, eligible returns.';
    stamp='VERIFIED';
  }

  $('evidence-body').innerHTML=
    `<div class="proof-title">${proofTitle}</div>`+
    proofRows.map(([label,value])=>`<div class="proof-row"><span>${label}</span><strong>${value}</strong></div>`).join('')+
    `<p class="${proofNoteClass}">${proofNote}</p><span class="proof-stamp">${stamp}</span>`;
}

// ── Actions ────────────────────────────────────────────────────────────────

// inspectRow: called when a timeline row is clicked.
// role = 'source' | 'replay' | 'other' | undefined
function inspectRow(role){
  if(isSealedCase()){
    // Any row click opens evidence panel; track which was clicked for highlights
    if(!inspected && clickedRow===null) clickedRow=role||'source';
    inspected=true;
  } else {
    inspected=true;
  }
  render();
}

function inspect(){
  inspected=true;
  if(isSealedCase() && clickedRow===null) clickedRow='source';
  render();
}

function recalculate(){
  const evidenceOpen=isSealedCase()?(inspected||clickedRow!==null):inspected;
  if(!evidenceOpen) return;
  calculated=true;
  render();
}

function reset(){
  inspected=false;
  calculated=false;
  clickedRow=null;
  render();
}

// ── Event listeners ────────────────────────────────────────────────────────
$('inspect').addEventListener('click',inspect);
$('recalculate').addEventListener('click',recalculate);
$('reset').addEventListener('click',reset);

document.querySelectorAll('[data-case]').forEach(b=>b.addEventListener('click',()=>{
  key=b.dataset.case;
  reset(); // also calls render()
}));

$('quiet').addEventListener('click',()=>{
  const on=document.body.classList.toggle('quiet');
  $('quiet').setAttribute('aria-pressed',String(on));
  $('quiet').textContent=on?'Quiet view on':'Quiet view';
});

document.addEventListener('keydown',e=>{
  if(e.ctrlKey||e.metaKey||e.altKey||e.repeat) return;
  if(/INPUT|TEXTAREA|SELECT/.test(e.target.tagName)||e.target.isContentEditable) return;
  const actions={i:inspect,r:recalculate,x:reset};
  if(actions[e.key.toLowerCase()]){e.preventDefault();actions[e.key.toLowerCase()]();}
});

render();
})();

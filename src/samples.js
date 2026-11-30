(function(root){
  'use strict';
  const item=(id,name,paidCents,packageId)=>({id,name,paidCents,packageId});
  const event=(id,itemId,amountCents,packageId,timestamp)=>({id,itemId,amountCents,packageId,timestamp});
  const first=event('E17','COAT',4200,'PK-042','2026-10-31T10:12:00Z');
  // Case 04 — matches A-01 fixture exactly: same event id EX, item I1 paidCents 5000
  // (original payment $50), order package PKG-A; one arrival PKG-A (amountCents 2000)
  // and one arrival PKG-WRONG (amountCents 2000), same timestamp 10:00:00Z.
  // Both rows Needs evidence; gross $40 (2×$20), held $40, eligible $0.
  root.GhostSamples={
    duplicate:{number:'01',title:'The returning ghost',order:{id:'GR-1042',items:[item('COAT','Midnight coat',4200,'PK-042')]},events:[{...first},{...first}], hint:'Something looks familiar.',description:'Inspect the matching records before changing the preview.'},
    legitimate:{number:'02',title:'A perfectly normal pair',order:{id:'GR-1060',items:[item('COAT','Midnight coat',4200,'PK-060'),item('SCARF','Moonlight scarf',1800,'PK-060')]},events:[event('E21','COAT',4200,'PK-060','2026-10-31T10:12:00Z'),event('E22','SCARF',1800,'PK-060','2026-10-31T10:12:00Z')],hint:'Same time. Different returns.',description:'Matching times alone do not make a duplicate. Check both item identities.'},
    mismatch:{number:'03',title:'The wrong parcel',order:{id:'GR-1088',items:[item('COAT','Midnight coat',4200,'PK-088')]},events:[event('E31','COAT',4200,'PK-089','2026-10-31T10:12:00Z')],hint:'The parcel does not line up.',description:'Check the expected package against the package on the return record.'},
    conflict:{number:'04',title:'One ID. Two stories.',order:{id:'GR-A01',items:[item('I1','Obsidian clasp',5000,'PKG-A')]},events:[event('EX','I1',2000,'PKG-A','2026-10-31T10:00:00Z'),event('EX','I1',2000,'PKG-WRONG','2026-10-31T10:00:00Z')],hint:'Same arrival ID. Different package each time.',description:'Both records share an ID but disagree on the package. When a payload conflicts, neither copy can be trusted. Inspect to see both packages side by side.'}
  };
})(globalThis);

/** QA independent: purely synthetic prefs, no model or cloud mutation. */
import assert from 'node:assert/strict';
import { pathToFileURL, fileURLToPath } from 'node:url';
const modulePath=process.argv[2]||fileURLToPath(new URL('../src/noticeStore.js',import.meta.url));
const { makeNotice, createNoticeStore }=await import(pathToFileURL(modulePath));
process.env.TZ='America/New_York';
const KEY='panel-financiero-notice-prefs-v1:';
const mem=()=>{const m=new Map();return {getItem:k=>m.has(k)?m.get(k):null,setItem:(k,v)=>m.set(k,String(v)),removeItem:k=>m.delete(k),key:i=>[...m.keys()][i]??null,get length(){return m.size;},entries:()=>[...m.entries()]};};
const local=mem(),tabA=mem(),tabB=mem();let now=new Date(2027,2,13,12).getTime();
const store=(scope='house-A',session=tabA,storage=local)=>createNoticeStore({local:storage,session,now:()=>now,scope});
const n=(id='same',evidence={id:10,cents:10001,date:'2027-03-13',status:'due'},policy='hide')=>makeNotice({id,title:'QA sensitive-household-label',detail:'QA sensitive-bank-note',href:'#/metas',level:'caution',policy,evidence});
const checks=[];let failures=0;const only=process.argv[3]?new RegExp(process.argv[3],'i'):null;
function test(name,fn){if(only&&!only.test(name))return;try{fn();checks.push('PASS '+name);}catch(e){failures++;checks.push('FAIL '+name+': '+e.message);}}
const hidden=(s,x)=>s.visibility(x).hidden===true;
const a=store(),b=store('house-A',tabB),other=store('house-B',mem());const first=n();
test('same id / same exact evidence hides and survives reload; sensitive content never persisted',()=>{assert.ok(first?.revision);a.hide(first,'day');assert.equal(hidden(store(),first),true);assert.equal(hidden(b,first),true);assert.equal(hidden(other,first),false);const raw=local.getItem(KEY+'house-A');assert.ok(raw);assert.doesNotMatch(raw,/QA sensitive|10001|2027-03-13|metas/);});
test('one cent, due date, replacement row, unknown→zero, new status invalidate old revision',()=>{a.hide(first,'day');for(const change of [{cents:10002},{date:'2027-03-14'},{id:11},{cents:null},{status:'late'}]) assert.equal(hidden(a,n('same',{id:10,cents:10001,date:'2027-03-13',status:'due',...change})),false);const unknown=n('nullzero',{amount:null});a.hide(unknown,'day');assert.equal(hidden(a,n('nullzero',{amount:0})),false);});
test('never-policy cannot be suppressed even when same ID/revision had been dismissed',()=>{a.hide(first,'day');const blocked=n('same',{id:10,cents:10001,date:'2027-03-13',status:'due'},'never');a.hide(blocked,'day');assert.equal(hidden(a,blocked),false);});
test('day expires exactly next local midnight, not arbitrary 24 hours',()=>{now=new Date(2027,2,14,0,30).getTime();const x=n('dst');a.hide(x,'day');const expires=new Date(2027,2,15,0,0).getTime();assert.equal(a.visibility(x).hiddenUntil,expires);now=expires-1;assert.equal(hidden(a,x),true);now=expires;assert.equal(hidden(a,x),false);});
test('24h exactly 86400000ms, includes DST transitions',()=>{now=new Date(2027,10,6,12).getTime();const x=n('hours-24'),started=now;a.hide(x,'24h');assert.equal(a.visibility(x).hiddenUntil,started+86400000);now=started+86400000-1;assert.equal(hidden(a,x),true);now++;assert.equal(hidden(a,x),false);});
test('session persists reload in same tab, not a separate tab or scope',()=>{const x=n('tab');a.hide(x,'session');assert.equal(hidden(store(),x),true);assert.equal(hidden(b,x),false);assert.equal(hidden(other,x),false);});
test('two stale store objects sequentially hide different IDs without losing old choice',()=>{const x=n('A'),y=n('B');a.hide(x,'day');b.hide(y,'day');assert.equal(hidden(a,x),true);assert.equal(hidden(a,y),true);assert.equal(hidden(b,x),true);assert.equal(hidden(b,y),true);});
test('restore by ID from another tab removes only that durable preference',()=>{const x=n('A'),y=n('B');b.restore('A');assert.equal(hidden(a,x),false);assert.equal(hidden(a,y),true);});
test('hideAll cannot hide critical, preserves already hidden session choice',()=>{const x=n('batch'),critical=n('critical',{risk:1},'never'),existing=n('existing');a.hide(existing,'session');a.hideAll([x,critical,existing],'24h');assert.equal(hidden(a,x),true);assert.equal(hidden(a,critical),false);assert.equal(a.visibility(existing).hiddenMode,'session');});
test('restoreAll does not erase another household preferences',()=>{const x=n('account-scope');other.hide(x,'day');a.hide(x,'day');a.restoreAll();assert.equal(hidden(a,x),false);assert.equal(hidden(other,x),true);});
test('mode replacement and restore clears both persistent and session preference',()=>{const x=n('mode');a.hide(x,'day');a.hide(x,'session');assert.equal(a.visibility(x).hiddenMode,'session');assert.equal(hidden(b,x),false);a.restore('mode');assert.equal(hidden(a,x),false);a.hide(x,'session');a.hide(x,'24h');assert.equal(a.visibility(x).hiddenMode,'24h');assert.equal(hidden(b,x),true);a.restore('mode');assert.equal(hidden(a,x),false);assert.equal(hidden(b,x),false);});
test('clock moved backward fails visible instead of extending a hide',()=>{const x=n('clock'),start=now;a.hide(x,'24h');now=start-1;assert.equal(hidden(a,x),false);now=start;});
test('corrupt data invalid JSON fail visible; new write can recover',()=>{const x=n('corrupt');local.setItem(KEY+'house-A','{ broken');assert.equal(hidden(a,x),false);a.hide(x,'day');assert.equal(hidden(a,x),true);});
test('malformed durable schema cannot hide; unknown mode rejected',()=>{const x=n('malform');local.setItem(KEY+'house-A',JSON.stringify({version:99,items:{malform:{revision:x.revision,mode:'day',hiddenUntil:now+10000000}}}));assert.equal(hidden(a,x),false);a.hide(x,'forever');assert.equal(hidden(a,x),false);});
test('storage exceptions do not falsely persist dismissals or leak through other scope',()=>{const bad={getItem(){throw new Error('unavailable');},setItem(){throw new Error('quota');},removeItem(){throw new Error('unavailable');}};const fault=store('broken',mem(),bad),x=n('quota');assert.equal(hidden(fault,x),false);try{fault.hide(x,'day');}catch{}assert.equal(hidden(fault,x),false);assert.equal(hidden(other,x),false);});
test('malformed notice evidence never grants arbitrary permanent suppression',()=>{for(const evidence of [undefined,NaN,Infinity,()=>{},Symbol('x')]){const x=makeNotice({id:'invalid',title:'QA',evidence});if(x){try{a.hide(x,'day');}catch{}assert.equal(hidden(a,x),false);}}});
// Opposite-store removal can fail after the first snooze was written. Fail
// visibly; never tell the user that a new mode/restore succeeded while old
// suppression survives. Reload cannot repair inaccessible browser storage.
function faultable(){const storage=mem();let failed=false;return {...storage,fail:()=>{failed=true;},setItem:(k,v)=>{if(failed)throw Error('quota');storage.setItem(k,v);},removeItem:k=>{if(failed)throw Error('quota');storage.removeItem(k);}};}
test('fault: session→24h cleanup failure returns false and avoids misleading new durable record',()=>{const l=mem(),s=faultable(),model=createNoticeStore({local:l,session:s,now:()=>now,scope:'mode-fault'}),x=n('mode-fault');assert.equal(model.hide(x,'session'),true);s.fail();assert.equal(model.hide(x,'24h'),false);assert.equal(l.getItem(KEY+'mode-fault'),null);});
test('fault: day→session cleanup failure returns false and does not silently persist two modes',()=>{const l=faultable(),s=mem(),model=createNoticeStore({local:l,session:s,now:()=>now,scope:'mode-fault-two'}),x=n('mode-fault-two');assert.equal(model.hide(x,'day'),true);l.fail();assert.equal(model.hide(x,'session'),false);assert.equal(s.getItem(KEY+'mode-fault-two'),null);});
test('fault: restoreAll partial cleanup cannot report success if any nonempty store remains',()=>{const l=faultable(),s=mem(),model=createNoticeStore({local:l,session:s,now:()=>now,scope:'restore-fault'}),x=n('restore-fault'),y=n('restore-fault-session');model.hide(x,'day');model.hide(y,'session');l.fail();assert.equal(model.restoreAll(),false);assert.equal(model.visibility(x).hidden,false,'current UI fails open while persisted removal failed');assert.equal(model.visibility(y).hidden,false);});
test('fault: restore ID failure cannot report success; current UI must be visible',()=>{const l=faultable(),s=mem(),model=createNoticeStore({local:l,session:s,now:()=>now,scope:'restore-id-fault'}),x=n('restore-id-fault');model.hide(x,'day');l.fail();assert.equal(model.restore(x.id),false);assert.equal(model.visibility(x).hidden,false);});
test('new evidence reconciled then original returns: old revision is not re-snoozed',()=>{const l=mem(),s=mem(),model=createNoticeStore({local:l,session:s,now:()=>now,scope:'reconcile'}),x=n('reconcile',{amount:100}),y=n('reconcile',{amount:101});model.hide(x,'day');assert.equal(hidden(model,y),false);model.reconcile([y]);assert.equal(hidden(model,x),false);});
test('an explicitly resolved condition invalidates the pause; a merely absent surface does not',()=>{
 const l=mem(),s=mem(),model=createNoticeStore({local:l,session:s,now:()=>now,scope:'resolved'}),x=n('resolved',{amount:100}),mounted=n('mounted',{amount:100});
 model.hide(x,'day');model.hide(mounted,'session');
 model.reconcile([],new Set([x.id]));
 assert.equal(hidden(model,x),false,'identical recurring warning must be visible');
 assert.equal(hidden(model,mounted),true,'navigation is not evidence of resolution');
});
test('a protected phase discards a prior pause even if evidence token was unchanged',()=>{
 const l=mem(),s=mem(),model=createNoticeStore({local:l,session:s,now:()=>now,scope:'protected'}),x=n('protected',{amount:100}),blocked=n('protected',{amount:100},'never');
 model.hide(x,'day');model.reconcile([blocked]);
 assert.equal(hidden(model,x),false,'returning to hideable must not resurrect prior pause');
});
// Storage implementations may return without throwing while rejecting a
// write/removal. Never report a pause or restore as persisted without readback.
test('silent storage write rejection does not report a saved pause',()=>{
 const l=mem(),s=mem(),model=createNoticeStore({local:l,session:s,now:()=>now,scope:'silent-set'}),x=n('silent-set');
 l.setItem=()=>{};
 assert.equal(model.hide(x,'day'),false);
 assert.equal(hidden(model,x),false);
 assert.equal(l.getItem(KEY+'silent-set'),null);
 assert.equal(model.hideAll([x],'day'),0);
});
test('silent storage removal failure does not report restored pause',()=>{
 const l=mem(),s=mem(),model=createNoticeStore({local:l,session:s,now:()=>now,scope:'silent-remove'}),x=n('silent-remove');
 assert.equal(model.hide(x,'day'),true);
 l.removeItem=()=>{};
 assert.equal(model.restore(x.id),false);
 assert.equal(hidden(model,x),false);
 assert.ok(l.getItem(KEY+'silent-remove'),'failed durable preference still exists');
 assert.equal(model.hide(x,'session'),false,'cannot switch modes when old one survives');
 assert.equal(s.getItem(KEY+'silent-remove'),null);
});
test('silent replacement failure cannot leave stale pause silently effective',()=>{
 const l=mem(),s=mem(),model=createNoticeStore({local:l,session:s,now:()=>now,scope:'silent-replace'}),x=n('silent-replace'),y=n('untouched');
 assert.equal(model.hide(x,'day'),true);assert.equal(model.hide(y,'day'),true);
 l.setItem=()=>{};
 assert.equal(model.restore(x.id),false);assert.equal(hidden(model,x),false);
 assert.equal(hidden(model,y),true,'unrelated preference still valid');
});
test("read marks and display settings are scoped, private, independently restored",()=>{
 const l=mem(),s=mem(),a=createNoticeStore({local:l,session:s,scope:"read-A",now:()=>now}),b=createNoticeStore({local:l,session:mem(),scope:"read-B",now:()=>now}),x=n("read-A");
 assert.equal(a.isRead(x),false);assert.equal(a.markRead(x),true);assert.equal(a.isRead(x),true);assert.equal(b.isRead(x),false);
 assert.equal(a.hide(x,"24h"),true);assert.equal(a.restore(x.id),true);assert.equal(a.isRead(x),true,"read is not hide");
 assert.equal(a.isRead(n("read-A",{new:1})),false,"changed evidence becomes unread");
 assert.equal(a.saveDisplayPrefs({showAmounts:true,draftRules:{"umbral-100":false}}),true);assert.deepEqual(a.displayPrefs(),{showAmounts:true,draftRules:{"umbral-100":false}});
 assert.deepEqual(b.displayPrefs(),{showAmounts:false,draftRules:null});
 assert.doesNotMatch(l.entries().map(v=>v[1]).join(" "),/QA sensitive|10001|2027-03-13|metas/);
 a.reconcile([],new Set([x.id]));assert.equal(a.isRead(x),false,"resolved notice returning with same evidence is unread");
 a.markRead(x);assert.equal(a.reset(),true);assert.equal(a.isRead(x),false);assert.deepEqual(a.displayPrefs(),{showAmounts:false,draftRules:null});
});
console.log(checks.join('\n'));console.log(`${checks.length-failures}/${checks.length} passed; ${failures} failed`);if(failures)process.exitCode=1;

/** All built-in palettes across core workflows and viewport sizes.
 * Automated computed-color screening (not a WCAG certification). */
import "./browserFailureAnnotation.mjs";
import {chromium} from "playwright";
import assert from "node:assert/strict";
import {initialData} from "./initial.js";
import {seedToModel} from "../src/clientStore.js";
import {COLOR_PALETTES,PATRIMONIAL_PALETTE_ID,resolvePaletteTokens} from "../src/colorPalettes.js";
import {UI_PREFS_KEY} from "../src/uiPrefs.js";
import {presentationKey} from "../src/master/presentationStorage.js";
const key="panel-financiero-model-v1",origin="http://127.0.0.1:4173/panel-financiero/",now=new Date("2026-12-22T12:00:00-05:00");
const model=seedToModel(initialData(now)),month=model.months[0];
model.household.name="QA paleta";
model.settings.paycheck={net:550,essentials:90,hourlyNet:0,weekly:150,floor:100};
model.accounts=[{id:1,name:"Banco QA",kind:"banco",openingBalance:1200,sortOrder:1}];
model.debts=[{id:1,name:"Deuda QA",currentBalance:650,minPayment:50,apr:.18,dueDay:18,sortOrder:1}];
model.budgetLines=[{id:1,group:"fijo",name:"Renta QA",monthlyAmount:250,dueDay:18,sortOrder:1}];
model.txns=[{id:1,monthId:month.id,week:3,section:"variable",name:"Gasto QA",amount:15,date:"2026-12-16",accountId:1,sortOrder:1}];
model.plans=[{id:1,name:"Previsto QA",amount:45,section:"variable",dueDate:"2026-12-28",accountId:1,sortOrder:1}];
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_BIN||undefined});
const modes=[
 {full:"actual",daily:"actual",routes:["/panorama","/cheque","/deudas","/mes","/ajustes","/proximos"]},
 {full:"patrimonial",daily:"v3",routes:["/panorama","/cheque","/deudas","/mes","/ajustes","/proximos"]},
 {full:"patrimonial",daily:"v3",routes:["/hoy","/plan/cheque","/plan/pasivos","/plan/mes","/herramientas/ajustes","/metas"]}
];
const palettes=[...COLOR_PALETTES.map(p=>p.id)];
const widths=[390,1440];
assert.equal(new Set(palettes).size,palettes.length,"built-in palette ids must be unique");
assert.ok(!palettes.includes(PATRIMONIAL_PALETTE_ID),"the special palette must not duplicate a built-in");
const expectedCases=new Set(modes.flatMap((mode,index)=>widths.flatMap(width=>
 (index===1?[PATRIMONIAL_PALETTE_ID,...palettes]:palettes).flatMap(palette=>
 mode.routes.map(route=>JSON.stringify([index,width,palette,route]))))));
const visited=new Set();
const findings=new Map();let cases=0,critical=0;
function inspect(){
 const parse=value=>{const m=value.match(/^rgba?\(\s*([\d.]+)[, ]+([\d.]+)[, ]+([\d.]+)(?:\s*[,/]\s*([\d.]+))?\s*\)$/);return m?[+m[1],+m[2],+m[3],m[4]===undefined?1:+m[4]]:null;};
 const mix=(top,back)=>[0,1,2].map(i=>top[i]*top[3]+back[i]*(1-top[3]));
 const lum=c=>c.slice(0,3).map(n=>n/255).map(n=>n<=.04045?n/12.92:((n+.055)/1.055)**2.4).reduce((s,n,i)=>s+n*[.2126,.7152,.0722][i],0);
 const bg=e=>{
  const colors=[];for(let n=e;n&&n.nodeType===1;n=n.parentElement){const s=getComputedStyle(n);if(s.backgroundImage!=="none"||Number(s.opacity)<.98)return null;const c=parse(s.backgroundColor);if(c&&c[3]>0){colors.push(c);if(c[3]===1)break;}}
  return colors.reverse().reduce((base,c)=>mix(c,base),[255,255,255]);
 };
 const visible=e=>{const r=e.getBoundingClientRect(),s=getComputedStyle(e);return r.width>0&&r.height>0&&s.visibility!=="hidden"&&s.display!=="none"&&!e.closest("[hidden],[inert],[aria-hidden=true],[disabled],[aria-disabled=true]");};
 const out=[];
 for(const e of document.querySelectorAll("a[href],button,label,th,summary,[role=button]")){
  const text=(e.innerText||e.getAttribute("aria-label")||"").trim().replace(/\s+/g," ").slice(0,60);
  if(!text||!visible(e))continue;
  // A gradient or complex nested text is not reliably attributable to
  // the parent background; skip and leave to manual review.
  if(e.children.length>1||e.querySelector("input,select,textarea"))continue;
  const s=getComputedStyle(e),foreground=parse(s.color),back=bg(e);
  if(!foreground||!back||foreground[3]<.98)continue;
  const a=lum(foreground),b=lum(back),ratio=(Math.max(a,b)+.05)/(Math.min(a,b)+.05);
  const required=parseFloat(s.fontSize)>=24||(parseFloat(s.fontSize)>=18.67&&Number(s.fontWeight)>=700)?3:4.5;
  if(ratio<required-.08)out.push({tag:e.tagName,cls:(e.className?.baseVal??e.className??"").toString().slice(0,100),text,ratio:+ratio.toFixed(2),required,fg:s.color,bg:back.map(Math.round)});
 }
 return {overflow:document.documentElement.scrollWidth-document.documentElement.clientWidth,issues:out};
}
try{
 for(const [index,mode] of modes.entries())for(const width of widths)for(const palette of index===1?[PATRIMONIAL_PALETTE_ID,...palettes]:palettes){
  const cx=await browser.newContext({viewport:{width,height:900},serviceWorkers:"block",reducedMotion:"reduce",timezoneId:"America/New_York"});
  await cx.route("**/*",r=>r.request().url().startsWith(origin)?r.continue():r.abort());
  const p=await cx.newPage();p.setDefaultTimeout(8000);await p.clock.setFixedTime(now);const errors=[];p.on("pageerror",e=>errors.push(e.message));
  await p.addInitScript(({key,model,mode,palette,actualKey,patKey})=>{if(!localStorage.getItem(key)){
   localStorage.setItem(key,JSON.stringify(model));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({full:mode.full,daily:mode.daily}));
   localStorage.setItem(actualKey,JSON.stringify({paletteId:palette}));localStorage.setItem(patKey,JSON.stringify({paletteId:palette}));
  }},{key,model,mode,palette,actualKey:UI_PREFS_KEY,patKey:presentationKey(UI_PREFS_KEY,"patrimonial")});
  for(const route of mode.routes){
   await p.goto(origin+"#"+route);await p.locator("h1").first().waitFor();await p.waitForTimeout(60);
   const applied=await p.evaluate(()=>getComputedStyle(document.documentElement).getPropertyValue("--primary").trim().toUpperCase());
   const expected=resolvePaletteTokens({paletteId:palette}).tokens.primary;
   if(applied!==expected){critical++;console.log("PALETTE_NOT_APPLIED",index,width,palette,route,applied,expected);}
   const d=await p.evaluate(inspect);cases++;
   const signature=JSON.stringify([index,width,palette,route]);
   assert.ok(expectedCases.has(signature)&&!visited.has(signature),"case must be expected and unique: "+signature);
   visited.add(signature);
   if(d.overflow>2||errors.length){critical++;console.log("CRITICAL",index,width,palette,route,d.overflow,errors);}
   for(const issue of d.issues){const sig=JSON.stringify([index,palette,issue.cls,issue.fg,issue.bg,issue.ratio]);if(!findings.has(sig))findings.set(sig,{index,width,palette,route,...issue});}
   errors.length=0;
  }
  console.log("CASE",index,width,palette,"navs",cases,"unique contrast",findings.size);
  await cx.close();
 }
 console.log("FINDINGS",JSON.stringify([...findings.values()]));
 console.log("SUMMARY",JSON.stringify({cases,critical,uniqueContrast:findings.size}));
 assert.equal(cases,expectedCases.size,"all palette/mode/width/route cases must run");
 assert.deepEqual([...expectedCases].filter(signature=>!visited.has(signature)),[],"no missing contrast cases");
 if(critical||findings.size)process.exitCode=1;
}finally{await browser.close();}

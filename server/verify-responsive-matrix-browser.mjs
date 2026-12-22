/** Risk-based local matrix of data states, surfaces, responsive sizes.
 * No external network or actual household. Only log distinct findings and case progress.
 */
import "./browserFailureAnnotation.mjs";
import { chromium } from "playwright";
import { initialData } from "./initial.js";
import { seedToModel } from "../src/clientStore.js";
import { allSimplePaths } from "../src/simple/routes.js";
import fs from "node:fs";
const base="http://127.0.0.1:4173/panel-financiero/#",key="panel-financiero-model-v1";
const timestamp=new Date("2026-12-22T12:00:00-05:00");
const fmt=n=>"2026-12-"+String(n).padStart(2,"0");
const classic=["/panorama","/deudas","/mes","/cheque","/presupuesto","/detalle","/proximos","/anual","/etapas","/cuentas","/mapa-financiero","/balance","/equity","/prop-firms","/simulador","/categorias","/ajustes","/ayuda"];
const daily=allSimplePaths();
const modes=[{name:"actual-full",daily:"actual",full:"actual",routes:classic},{name:"patrimonial",daily:"v3",full:"patrimonial",routes:classic},{name:"actual-daily",daily:"actual",full:"patrimonial",routes:daily},{name:"v3",daily:"v3",full:"patrimonial",routes:daily}];
function fixture(kind){
 const raw=initialData(timestamp);raw.settings.householdName="QA "+kind;
 if(kind==="empty")return seedToModel(raw);
 raw.settings.paycheck={net:620,hourlyNet:16.75,essentials:110,weekly:190,floor:200};
 raw.settings.emergencyFund=500;
 const months=raw.months[0];
 const debts=kind==="heavy"?24:kind==="unknown"?5:kind==="long"?8:12;
 for(let i=0;i<debts;i++)raw.debts.push({name:kind==="long"?"Acreedor prueba "+i+" — "+"CuentaConNombreExcesivamenteLargo".repeat(i%2+2):"Acreedor QA "+i,originalBalance:1000+i*154.25,currentBalance:kind==="unknown"&&i%3===0?null:kind==="long"?987654.32+i:375+i*95.75,apr:kind==="unknown"&&i%2===0?null:.09+(i%6)*.035,minPayment:kind==="unknown"&&i%2===0?null:35+(i%7)*17.5,dueDay:kind==="unknown"&&i%2===0?null:(i*3%31)+1,overdueMonths:i%5===0?2:0,sortOrder:i+1});
 for(let i=0;i<12;i++)raw.budget.push({group:i%5===0?"ingreso":i%3===0?"fijo":"variable",name:"Categoría presupuesto QA "+i,monthlyAmount:kind==="long"?99999.99:70+i*12.45,dueDay:i%3===0?(i*2%31)+1:null,sortOrder:i+1});
 const rows=kind==="heavy"?360:kind==="typical"?84:kind==="unknown"?15:36;
 for(let i=0;i<rows;i++){const d=(i%28)+1;raw.transactions.push({monthLabel:months.label,week:Math.min(4,Math.ceil(d/7)),section:i%11===0?"ingreso":i%7===0?"deuda":i%3===0?"fijo":"variable",name:i%7===0?raw.debts[i%debts].name:kind==="long"?"Descripción Larga ".repeat(6)+i:i%11===0?"Cheque QA "+i:"Movimiento QA "+i,date:fmt(d),amount:kind==="unknown"&&i%5===0?null:kind==="long"?987654.32+i:12.34+(i%45)*2.13,sortOrder:i+1});}
 const m=seedToModel(raw);
 for(let i=0;i<(kind==="heavy"?38:kind==="typical"?8:4);i++)m.accounts.push({id:9001+i,name:kind==="long"?"Cuenta de ejemplo "+i+" "+"NombreExtenso".repeat(6):"Cuenta QA "+i,kind:i%3===0?"efectivo":"banco",openingBalance:kind==="unknown"&&i===0?null:kind==="long"?1234567.89:(i===0?-52.63:100+i*31.25),sortOrder:i+1});
 m.txns.forEach((t,i)=>{t.accountId=kind==="unknown"&&i%3===0?null:m.accounts[i%m.accounts.length].id;});
 return m;
}
function inspect(){
 const clean=s=>(s||"").trim().replace(/\s+/g," ").slice(0,100),visible=e=>{const r=e.getBoundingClientRect(),s=getComputedStyle(e);return r.width>0&&r.height>0&&s.visibility!=="hidden"&&s.display!=="none"&&!e.closest("[hidden],[aria-hidden=true]")};
 const root=document.documentElement,out={width:root.clientWidth,scroll:root.scrollWidth,unknown:!!document.querySelector(".route-unknown"),boundary:!!document.querySelector(".app-error-boundary,.error-boundary"),h1:document.querySelector("h1")?.textContent??"",both:!!document.querySelector(".wrap.patrimonial")&&!!document.querySelector(".simple.s-v3-layout"),noNames:[],contrast:[],dupes:[],overflow:[]};
 const names=new Map();for(const e of document.querySelectorAll("[id]")){if(e.id)names.set(e.id,(names.get(e.id)||0)+1)};out.dupes=[...names].filter(([,n])=>n>1).map(([id,n])=>({id,n})).slice(0,20);
 function color(s){const m=s.match(/^rgba?\(\s*([\d.]+)[, ]+([\d.]+)[, ]+([\d.]+)(?:\s*[,/]\s*([\d.]+))?\s*\)$/);return m?[+m[1],+m[2],+m[3],m[4]===undefined?1:+m[4]]:null;}
 const lum=c=>{const l=c.slice(0,3).map(x=>x/255).map(x=>x<=.04045?x/12.92:((x+.055)/1.055)**2.4);return .2126*l[0]+.7152*l[1]+.0722*l[2]};
 function effectiveBg(e){for(let n=e;n;n=n.parentElement){const s=getComputedStyle(n);if(s.backgroundImage!=="none")return null;const c=color(s.backgroundColor);if(c&&c[3]>.98)return c;if(c&&c[3]>.01)return null;}return [255,255,255,1];}
 for(const el of document.querySelectorAll("button,a,input:not([type=hidden]),select,textarea,[role=button]")){
  if(!visible(el)||el.disabled)continue;
  const text=clean(el.textContent),label=el.getAttribute("aria-label")||Array.from(el.labels||[]).map(x=>clean(x.textContent)).join(" ")||el.getAttribute("aria-labelledby")?.split(/\s+/).map(id=>clean(document.getElementById(id)?.textContent)).join(" ")||el.getAttribute("title")||text;
  if(!label&&!el.getAttribute("placeholder"))out.noNames.push({tag:el.tagName,cls:clean(el.className.baseVal??el.className),type:el.getAttribute("type")||""});
  if(el.matches("a,button")&&text&&out.contrast.length<15){const s=getComputedStyle(el),fg=color(s.color),bg=effectiveBg(el);if(fg&&bg&&fg[3]>.98&&Number(s.opacity)>.98){const a=lum(fg),b=lum(bg),ratio=(Math.max(a,b)+.05)/(Math.min(a,b)+.05),threshold=parseFloat(s.fontSize)>=24||(parseFloat(s.fontSize)>=18.67&&Number(s.fontWeight)>=700)?3:4.5;if(ratio<threshold-.08)out.contrast.push({text,ratio:+ratio.toFixed(2),fg:s.color,bg:bg.slice(0,3).join(",")})}}
 }
 if(out.scroll>out.width+2){for(const el of document.querySelectorAll("*")){if(!visible(el))continue;const r=el.getBoundingClientRect();if(r.right>out.width+3&&!el.closest(".tw-scroll,.table-wrap,[role=region]"))out.overflow.push({tag:el.tagName,cls:clean(el.className.baseVal??el.className),right:Math.round(r.right),text:clean(el.textContent)});if(out.overflow.length>=12)break;}}
 out.noNames=out.noNames.slice(0,20);return out;
}
// Set QA_MATRIX_OUTPUT to retain individual findings in an NDJSON file.
const output=process.env.QA_MATRIX_OUTPUT;
if(output)fs.writeFileSync(output,"");
function logFinding(row){if(output)fs.appendFileSync(output,JSON.stringify(row)+"\n");}
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_BIN||undefined});
let cases=0,navs=0,critical=0,heuristic=0;const findings=new Map();
const types=["empty","typical","unknown","long","heavy"],widths=[320,390,768,1024,1440];
const selected=process.env.QA_FIXTURE?types.filter(t=>t===process.env.QA_FIXTURE):types;
if(!selected.length){await browser.close();throw Error("QA_FIXTURE desconocido");}
try{
for(const kind of selected)for(const mode of modes)for(const width of widths){
 // Heavy state focuses on the places that actually render the ledger/account/debt data.
 const heavyRoutes=new Set(["/panorama","/deudas","/mes","/detalle","/cheque","/presupuesto","/cuentas","/proximos","/mapa-financiero","/anual","/hoy","/hoy/anotar","/plan","/plan/mes","/plan/movimientos","/plan/pendientes","/plan/cheque","/plan/presupuesto","/plan/pasivos","/patrimonio","/patrimonio/panorama","/metas","/metas/proximos"]);
 let routes=kind==="heavy"?mode.routes.filter(r=>heavyRoutes.has(r)):mode.routes;
 if(!routes.length)continue;
 const cx=await browser.newContext({viewport:{width,height:width<500?844:900},reducedMotion:"reduce",serviceWorkers:"block"});
 await cx.route("**/*",r=>r.request().url().startsWith("http://127.0.0.1:4173/")?r.continue():r.abort());
 const p=await cx.newPage();p.setDefaultTimeout(10000);await p.clock.setFixedTime(timestamp);
 let errors=[];p.on("pageerror",e=>errors.push(e.message));
 const m=fixture(kind);
 await p.addInitScript(({key,model,mode})=>{if(!localStorage.getItem(key)){localStorage.setItem(key,JSON.stringify(model));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily:mode.daily,full:mode.full}));}},{key,model:m,mode});
 let caseCritical=0;
 for(const route of routes){
  try{await p.goto(base+route);await p.locator("h1").first().waitFor({timeout:10000});await p.waitForTimeout(60);const d=await p.evaluate(inspect);
   const issue=d.scroll>d.width+2||d.unknown||d.both||d.boundary||!d.h1||errors.length;
   if(issue){critical++;caseCritical++;const row={fixture:kind,mode:mode.name,width,route,type:"critical",d,errors};logFinding(row);console.log("ISSUE",kind,mode.name,width,route,JSON.stringify({width:d.width,scroll:d.scroll,unknown:d.unknown,boundary:d.boundary,both:d.both,h1:d.h1,errors}).slice(0,600));}
   for(const [type,values] of [["name",d.noNames],["contrast",d.contrast],["duplicate-id",d.dupes]])for(const v of values){const signature=type+"|"+mode.name+"|"+route+"|"+JSON.stringify(v);if(!findings.has(signature)){findings.set(signature,1);heuristic++;logFinding({fixture:kind,mode:mode.name,width,route,type,value:v});}else findings.set(signature,findings.get(signature)+1);}
  }catch(e){critical++;caseCritical++;logFinding({fixture:kind,mode:mode.name,width,route,type:"exception",error:String(e).slice(0,1200)});console.log("EXCEPTION",kind,mode.name,width,route,String(e).slice(0,220));}
  errors=[];navs++;
 }
 cases++;console.log("CASE",cases,kind,mode.name,width,routes.length,"critical",caseCritical,"total",navs,"at",new Date().toISOString());await cx.close();
}
}finally{await browser.close();}
console.log("SUMMARY",JSON.stringify({cases,navs,critical,uniqueHeuristics:heuristic,at:new Date().toISOString()}));
if(critical||heuristic||cases!==selected.length*modes.length*widths.length||navs===0)process.exitCode=1;

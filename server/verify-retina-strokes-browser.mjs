import "./browserFailureAnnotation.mjs";
import assert from "node:assert/strict";
import {chromium} from "playwright";
import {initialData} from "./initial.js";
import {seedToModel} from "../src/clientStore.js";
const root="http://127.0.0.1:4173/panel-financiero/",now=new Date(2026,11,24,12),m=seedToModel(initialData(now));
m.accounts=[{id:1,name:"Banco QA",kind:"banco",openingBalance:1200,sortOrder:1}];
const b=await chromium.launch({headless:true,executablePath:process.env.CHROME_BIN||undefined});
try{for(const [w,h,dpr] of [[320,568,2],[390,844,3],[430,932,3],[1280,900,2]]){
 const cx=await b.newContext({viewport:{width:w,height:h},deviceScaleFactor:dpr,hasTouch:w<760,isMobile:w<760,serviceWorkers:"block",reducedMotion:"reduce"});await cx.route("**/*",r=>r.request().url().startsWith(root)?r.continue():r.abort());const p=await cx.newPage();await p.clock.setFixedTime(now);await p.addInitScript(m=>{localStorage.setItem("panel-financiero-model-v1",JSON.stringify(m));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily:"v3",full:"patrimonial"}));},m);
 await p.goto(root+"#/mapa-financiero");const lt=p.locator(".lt-chart");await lt.waitFor();await p.evaluate(()=>document.fonts.ready);
 const d=await lt.locator(".lt-minimum-line").evaluate(n=>{let s=getComputedStyle(n);return{dpr:devicePixelRatio,scale:n.getScreenCTM().a,stroke:parseFloat(s.strokeWidth),vector:s.vectorEffect,overflow:document.documentElement.scrollWidth-innerWidth}});
 assert.equal(d.dpr,dpr);assert.ok(d.overflow<=2);if(w<760){assert.equal(d.vector,"non-scaling-stroke");assert.equal(d.stroke,2);}else assert.equal(d.vector,"none");
 const hits=lt.locator(".lt-hit");assert.ok(await hits.count()>1);const before=await p.locator(".lt-selected-bar").getAttribute("x");await hits.nth(1).click();assert.notEqual(await p.locator(".lt-selected-bar").getAttribute("x"),before);
 console.log("PASS Retina strokes",w,dpr,JSON.stringify(d));await cx.close();
}}finally{await b.close();}

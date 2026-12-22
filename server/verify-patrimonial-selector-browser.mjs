import "./browserFailureAnnotation.mjs";
import {chromium} from "playwright";
import assert from "node:assert/strict";
import {initialData} from "./initial.js";
import {seedToModel} from "../src/clientStore.js";
const root="http://127.0.0.1:4173/panel-financiero/",key="panel-financiero-model-v1",model=seedToModel(initialData());
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_BIN||undefined});
try{
 for(const width of [390,1440]){
  const cx=await browser.newContext({viewport:{width,height:900},serviceWorkers:"block"});await cx.route("**/*",r=>r.request().url().startsWith(root)?r.continue():r.abort());
  const p=await cx.newPage();await p.addInitScript(({key,model})=>{if(!localStorage.getItem(key)){localStorage.setItem(key,JSON.stringify(model));localStorage.setItem("panel-financiero-layout-prefs-v1",'{"full":"patrimonial","daily":"actual"}');}},{model,key});
  await p.goto(root+"#/cheque");await p.locator(".wrap.patrimonial .pay-box").first().waitFor();
  assert.equal(await p.locator(".wrap.patrimonial .pay-box").first().evaluate(e=>getComputedStyle(e).borderRadius),"5px");
  await p.goto(root+"#/mes");await p.locator(".wrap.patrimonial").waitFor();
  const header=p.locator(".app-main table th").first();
  if(await header.count()){const color=await header.evaluate(e=>getComputedStyle(e).backgroundColor);assert.equal(color,"rgb(244, 247, 243)");}
  await p.goto(root+"#/ajustes");await p.getByRole("group",{name:"Diseño del Panel completo"}).getByRole("button",{name:"Actual",exact:true}).click();
  assert.equal(await p.locator(".wrap.patrimonial").count(),0);
  console.log("PASS descendant CSS scoped to Patrimonial",width);await cx.close();
 }
}finally{await browser.close();}

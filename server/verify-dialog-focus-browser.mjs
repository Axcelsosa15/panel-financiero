import "./browserFailureAnnotation.mjs";
import {chromium} from "playwright";
import assert from "node:assert/strict";
import {initialData} from "./initial.js";
import {seedToModel} from "../src/clientStore.js";
const key="panel-financiero-model-v1",base="http://127.0.0.1:4173/panel-financiero/#";
const raw=initialData();raw.settings.householdName="QA focus";raw.debts.push({name:"Deuda QA",currentBalance:500,originalBalance:1000,apr:.12,minPayment:50,dueDay:15,sortOrder:1});
const model=seedToModel(raw);
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_BIN||undefined});
try{
for(const full of ["actual","patrimonial"]){
 const cx=await browser.newContext({viewport:{width:1280,height:900},serviceWorkers:"block"});await cx.route("**/*",r=>r.request().url().startsWith("http://127.0.0.1:4173/")?r.continue():r.abort());
 const p=await cx.newPage();p.setDefaultTimeout(10000);const errors=[];p.on("pageerror",e=>errors.push(e.message));
 await p.addInitScript(({model,key,full})=>{if(!localStorage.getItem(key)){localStorage.setItem(key,JSON.stringify(model));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily:"actual",full}));}},{model,key,full});
 const getModel=()=>p.evaluate(k=>localStorage.getItem(k),key);
 await p.goto(base+"/deudas");await p.locator(".deudas-tower").waitFor();const before=await getModel();
 async function trap(trigger,dialog,close){
  await trigger.focus();await trigger.press("Enter");await dialog.waitFor();
  for(const reverse of [false,true])for(let i=0;i<18;i++){
   await p.keyboard.press(reverse?"Shift+Tab":"Tab");
   assert.equal(await dialog.evaluate(el=>el.contains(document.activeElement)),true,`${full}: focus cannot escape modal`);
  }
  await close();await dialog.waitFor({state:"detached"});
  for(let i=0;i<20;i++){if(await trigger.evaluate(el=>el===document.activeElement))break;await p.waitForTimeout(30);}
  assert.equal(await trigger.evaluate(el=>el===document.activeElement),true,"restores initiating control");
 }
 const pay=p.getByRole("button",{name:"Registrar un pago de Deuda QA"}),payDialog=p.getByRole("dialog",{name:"Pago de Deuda QA"});
 await trap(pay,payDialog,()=>p.keyboard.press("Escape"));
 const add=p.getByRole("button",{name:"Agregar movimiento",exact:true}),capture=p.getByRole("dialog",{name:"Captura rápida"});
 await trap(add,capture,()=>p.keyboard.press("Escape"));
 assert.equal(await getModel(),before);assert.deepEqual(errors,[]);console.log("PASS",full,"keyboard-contained dialogs, Escape and focus restored without mutation");await cx.close();
}
}finally{await browser.close();}

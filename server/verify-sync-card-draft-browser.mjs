/** Configuration draft protection stops once the configured project is active.
 * All auth/session/household data is fictitious and intercepted in the browser. */
import "./browserFailureAnnotation.mjs";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { seedToModel } from "../src/clientStore.js";
import { initialData } from "./initial.js";
const root="http://127.0.0.1:4173/panel-financiero/", key="panel-financiero-model-v1";
const fake="https://qa-proyecto.supabase.co", anon="qa-clave-publishable-no-real-012345";
const user={id:"00000000-0000-0000-0000-0000000000aa",aud:"authenticated",role:"authenticated",email:"qa@example.invalid",app_metadata:{},user_metadata:{}};
const now=new Date("2026-12-26T12:00:00-05:00"),model=seedToModel(initialData(now));
const session={access_token:"token-falso",token_type:"bearer",expires_in:3600,expires_at:4102444800,refresh_token:"qa-refresh-falso",user};
const cors={"access-control-allow-origin":"*","access-control-allow-headers":"*","access-control-allow-methods":"GET,POST,PATCH,PUT,OPTIONS","content-type":"application/json"};
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_BIN||undefined});
try{
 for(const width of [320,390,430]){
  const cx=await browser.newContext({viewport:{width,height:844},hasTouch:true,isMobile:true,reducedMotion:"reduce",serviceWorkers:"block"});
  const p=await cx.newPage(); await p.clock.setFixedTime(now);
  let remote={user_id:user.id,model:structuredClone(model),rev:1,device:"QA",updated_at:now.toISOString()};
  await cx.route("**/*",async r=>{
   const req=r.request(),url=new URL(req.url());
   if(req.url().startsWith(root))return r.continue();
   if(url.origin!==fake)return r.abort();
   if(req.method()==="OPTIONS")return r.fulfill({status:200,headers:cors,body:""});
   const reply=(body,status=200)=>r.fulfill({status,headers:cors,body:JSON.stringify(body)});
   if(url.pathname==="/auth/v1/token")return reply(session);
   if(url.pathname==="/auth/v1/user")return reply(user);
   if(url.pathname==="/rest/v1/rpc/panel_commit"){
    const body=req.postDataJSON();remote={...remote,model:body.p_model,rev:remote.rev+1};
    return reply({applied:true,revision:remote.rev,updatedAt:remote.updated_at});
   }
   if(url.pathname==="/rest/v1/panel_state"){
    return reply(req.headers().accept?.includes("vnd.pgrst.object")?remote:[remote]);
   }
   return reply([]);
  });
  await p.addInitScript(({key,model,session})=>{
   if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify(model));
   // Pre-existing authorized *fake* session only. No project configuration
   // until the person explicitly submits this screen.
   localStorage.setItem("sb-qa-proyecto-auth-token",JSON.stringify(session));
  },{key,model,session});
  const errors=[],prompts=[];p.on("pageerror",e=>errors.push(e.message));p.on("dialog",async d=>{prompts.push(d.message());await d.dismiss()});
  try{
   await p.goto(root+"#/mas");
   const card=p.locator(".s-sync");
   const url=card.getByLabel("URL del proyecto"),apiKey=card.getByLabel("Clave anon (publishable)");
   await url.fill(fake);await apiKey.fill(anon);
   await p.goto(root+"#/hoy");
   await p.waitForURL(root+"#/mas");
   assert.equal(prompts.length,1,"unsaved connection draft must warn");
   assert.equal(await url.inputValue(),fake);
   assert.equal(await apiKey.inputValue(),anon);
   // A rejected config stays editable and keeps its draft guard.
   await apiKey.fill("qa-corta");
   await card.getByRole("button",{name:"Conectar proyecto",exact:true}).click();
   await card.getByRole("alert").waitFor();
   assert.equal(await apiKey.inputValue(),"qa-corta");
   await apiKey.fill(anon);
   await card.getByRole("button",{name:"Conectar proyecto",exact:true}).click();
   const login=p.getByRole("form",{name:"Entrar"});
   await login.waitFor();
   await login.getByLabel("Correo").fill(user.email);
   await login.getByLabel("Contraseña").fill("qa-password-no-real");
   await login.getByRole("button",{name:"Entrar",exact:true}).click();
   await card.getByText("Sincronizado",{exact:true}).first().waitFor({timeout:20000});
   const sync=card.getByRole("button",{name:"Sincronizar ahora",exact:true});
   assert.ok((await sync.boundingBox()).height>=44,"sync action meets mobile target");
   assert.equal(await p.evaluate(k=>JSON.parse(localStorage.getItem(k+".supabase")).url,key),fake);
   await p.goto(root+"#/hoy");
   await p.waitForURL(root+"#/hoy");
   await p.locator(".s-hoy-resumen").waitFor({timeout:8000});
   assert.equal(prompts.length,1,"successfully saved config is not a draft anymore");
   assert.deepEqual(errors,[]);
   console.log("PASS sync connection draft",width,"cancel preserves text; successful config frees navigation and sync target ≥44");
  }finally{await cx.close();}
 }
}finally{await browser.close();}

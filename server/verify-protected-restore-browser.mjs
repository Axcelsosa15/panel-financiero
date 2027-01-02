/** Real UI with fake Supabase; protected history is not rewritten or retried. */
import "./browserFailureAnnotation.mjs";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { initialData } from "./initial.js";
import { seedToModel } from "../src/clientStore.js";

const root="http://127.0.0.1:4173/panel-financiero/", key="panel-financiero-model-v1";
const host="https://restore-qa.supabase.co", uid="00000000-0000-0000-0000-0000000000ac";
const today=new Date("2026-12-30T12:00:00-05:00");
const model=seedToModel(initialData(today)), month=model.months[0];
model.txns=[{id:1,creationId:"c".repeat(32),monthId:month.id,week:3,section:"variable",name:"QA respaldo",amount:42.75,date:"2026-12-18",sortOrder:1,accountId:null,transferGroupId:null,transferLeg:null}];
const old=structuredClone(model);old.txns[0].amount=25.01;
const stamp=revision=>`2026-12-${20+revision}T14:00:00.000Z`;
const cors={"access-control-allow-origin":"*","access-control-allow-headers":"*","access-control-allow-methods":"GET,POST,PATCH,PUT,OPTIONS","access-control-expose-headers":"*","content-type":"application/json"};
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_BIN});
try{
 for(const width of [320,390,430]){
  let remote={user_id:uid,model:structuredClone(model),rev:5,device:"QA",updated_at:stamp(5)};
  let commits=0, restores=[], requests=[], setupComplete=false;
  const snapshots=[3,4].map(revision=>({revision,saved_at:stamp(revision)}));
  const c=await browser.newContext({viewport:{width,height:844},timezoneId:"America/New_York",reducedMotion:"reduce",serviceWorkers:"block"});
  try{
   await c.route("**/*",async route=>{
    const request=route.request(),url=new URL(request.url()),method=request.method(),path=url.pathname;
    if(request.url().startsWith(root))return route.continue();
    if(url.origin!==host)return route.abort();
    requests.push(method+" "+path);
    const json=(status,body)=>route.fulfill({status,headers:cors,body:body==null?"":JSON.stringify(body)});
    if(method==="OPTIONS")return json(200,null);
    if(path==="/auth/v1/token")return json(200,{access_token:"qa-token",token_type:"bearer",expires_in:86400,expires_at:4102444800,refresh_token:"qa-refresh",user:{id:uid,aud:"authenticated",role:"authenticated",email:"qa@example.invalid",app_metadata:{},user_metadata:{},created_at:stamp(5)}});
    if(path==="/rest/v1/panel_state"&&method==="GET")return json(200,request.headers().accept?.includes("vnd.pgrst.object")?remote:[remote]);
    if(path==="/rest/v1/panel_revisions"&&method==="GET")return json(200,[...snapshots,{revision:remote.rev,saved_at:remote.updated_at}]);
    if(["/rest/v1/panel_change_log","/rest/v1/panel_errors","/rest/v1/ritmo_tokens"].includes(path)&&method==="GET")return json(200,[]);
    if(path==="/rest/v1/rpc/panel_commit"){
      if(setupComplete){commits++;return json(400,{code:"QA_UNEXPECTED",message:"Unexpected commit after setup"});}
      const body=JSON.parse(request.postData());assert.equal(body.p_expected_rev,remote.rev);
      remote={...remote,model:body.p_model,rev:remote.rev+1,updated_at:stamp(remote.rev+1)};
      return json(200,{applied:true,revision:remote.rev,updatedAt:remote.updated_at});
    }
    if(path==="/rest/v1/rpc/panel_restore_revision"){
      const body=JSON.parse(request.postData());restores.push(body.p_source_rev);
      assert.equal(body.p_expected_rev,remote.rev);
      if(body.p_source_rev===3)return json(400,{code:"23514",message:"panel_subscription_book_update_required"});
      assert.equal(body.p_source_rev,4);
      remote={...remote,model:structuredClone(old),rev:remote.rev+1,updated_at:stamp(6)};
      return json(200,{applied:true,revision:remote.rev,updatedAt:remote.updated_at});
    }
    return json(404,{code:"QA_UNSUPPORTED",message:"fake route not used"});
   });
   const p=await c.newPage();p.setDefaultTimeout(20000);await p.clock.setFixedTime(today);
   const errors=[];p.on("pageerror",e=>errors.push(e.message));p.on("dialog",d=>d.accept());
   await c.addInitScript(({key,host})=>localStorage.setItem(key+".supabase",JSON.stringify({url:host,key:"clave-anon-de-prueba-0123456789"})),{key,host});
   await p.goto(root+"#/mas");
   const form=p.getByRole("form",{name:"Entrar"});await form.getByLabel("Correo").fill("qa@example.invalid");await form.getByLabel("Contraseña").fill("clave-de-prueba");await form.getByRole("button",{name:"Entrar"}).click();
   const card=p.locator(".s-sync");
   const choice=card.getByRole("button",{name:"Usar lo de la nube"});if(await choice.isVisible())await choice.click();
   try{await card.getByText("Sincronizado",{exact:true}).first().waitFor();}catch(error){
     console.log("QA restore start",await p.locator("body").innerText(),requests,errors);
     throw error;
   }
   setupComplete=true;const read=()=>p.evaluate(k=>JSON.parse(localStorage.getItem(k)),key), before=await read(), baseline=structuredClone(remote);
   assert.equal(before.txns[0].amount,42.75);
   await card.getByRole("button",{name:"Volver a una versión guardada"}).click();
   const list=card.locator(".s-cloud-version-list");await list.locator("li").nth(2).waitFor();
   await p.evaluate(()=>{document.documentElement.style.fontSize="200%";});
   await list.locator("li").nth(2).getByRole("button",{name:"Volver a esta"}).click();
   await card.getByRole("alert").filter({hasText:/Tus datos actuales se conservaron/}).waitFor();
   assert.equal(await list.locator("li").nth(2).getByText("No restaurable",{exact:true}).count(),1);
   assert.equal(await list.locator("li").nth(2).getByRole("button",{name:"Volver a esta"}).count(),0);
   assert.ok(await list.locator("li").nth(1).getByRole("button",{name:"Volver a esta"}).isEnabled());
   assert.deepEqual(await read(),before);assert.deepEqual(remote,baseline);assert.deepEqual(restores,[3]);assert.equal(commits,0);
   assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),"no horizontal overflow");
   if(width===390&&process.env.CAPTURAS)await card.locator(".s-cloud-versions").screenshot({path:process.env.CAPTURAS+"/restore-protected-390.png"});
   await list.locator("li").nth(1).getByRole("button",{name:"Volver a esta"}).click();
   await card.getByRole("status").filter({hasText:/Listo: volviste/}).waitFor();
   assert.equal((await read()).txns[0].amount,25.01);
   assert.equal(remote.rev,baseline.rev+1);assert.deepEqual(restores,[3,4]);assert.equal(commits,0);assert.deepEqual(errors,[]);
   console.log("PASS protected restore",width,"200%: refused rev preserved; another restores; no fallback commit");
  }finally{await c.close();}
 }
}finally{await browser.close();}

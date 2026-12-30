import assert from "node:assert/strict";
import {syntheticCards,day} from "./stability-card-fixture.mjs";

/** Undo's text and actions remain readable/hittable above the actual dock,
 * including when text size changes after the notice has appeared. */
export async function verifyUndoLayout(browser,base,key="panel-financiero-model-v1",captures=process.env.UNDO_LAYOUT_CAPTURES){
  for(const [width,height,scale,daily,full,route] of [[320,568,2,"actual","actual","/plan/presupuesto/completo"],[390,844,2,"v3","patrimonial","/plan/presupuesto/completo"],[430,900,1,"actual","actual","/plan/presupuesto/completo"],[1280,900,1,"actual","actual","/presupuesto"]]){
    const {m}=syntheticCards();
    const context=await browser.newContext({viewport:{width,height},isMobile:width<600,hasTouch:width<600,serviceWorkers:"block",reducedMotion:"reduce"});
    try{
      await context.route("**/*",r=>r.request().url().startsWith(base)?r.continue():r.abort());
      const p=await context.newPage();p.setDefaultTimeout(10000);await p.clock.setFixedTime(day);p.on("dialog",d=>d.accept());
      const errors=[];p.on("pageerror",e=>errors.push(e.message));
      await p.addInitScript(({m,key,scale,daily,full})=>{
        localStorage.setItem(key,JSON.stringify(m));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily,full}));
        if(scale===2)document.addEventListener("DOMContentLoaded",()=>document.documentElement.style.fontSize="200%");
      },{m,key,scale,daily,full});
      await p.goto(base+"#"+route);const row=p.locator("#budget-line-3");await row.waitFor();
      const before=await p.evaluate(k=>JSON.parse(localStorage.getItem(k)),key);
      await row.getByRole("button",{name:"Quitar Gasolina QA",exact:true}).click();await row.waitFor({state:"detached"});
      const toast=p.locator(".avisos-abajo .aviso").filter({hasText:"Se quitó"});await toast.waitFor();
      const geometry=()=>toast.evaluate(el=>{
        const t=el.getBoundingClientRect(),m=el.querySelector(".undo-bar-text"),r=m.getBoundingClientRect();
        const docks=[...document.querySelectorAll(".s-flows-bottom,.im-mobile-dock")].map(x=>x.getBoundingClientRect()).filter(x=>x.height&&x.top<innerHeight);
        return {toast:{top:t.top,bottom:t.bottom,left:t.left,right:t.right,width:t.width},message:{width:r.width,height:r.height},dock:docks.length?Math.min(...docks.map(x=>x.top)):null,viewport:{width:innerWidth,height:innerHeight},actions:[...el.querySelectorAll("button")].map(x=>{const r=x.getBoundingClientRect(),hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return {w:r.width,h:r.height,hit:hit===x||x.contains(hit)};})};
      });
      const verifyGeometry=async(label)=>{
        const g=await geometry();console.log("undo geometry",width,label,JSON.stringify(g));
        assert.ok(g.message.width>=Math.min(180,g.toast.width*.6),"message has room to read");
        assert.ok(g.dock==null||g.toast.bottom<=g.dock-4,"toast clears real dock");
        assert.ok(g.toast.top>=0&&g.toast.left>=0&&g.toast.right<=g.viewport.width+1&&g.toast.bottom<=g.viewport.height,"notice stays in viewport");
        assert.ok(g.actions.length===2&&g.actions.every(x=>x.hit&&x.w>=44&&x.h>=44),"both controls actionable");
      };
      await verifyGeometry(`${scale*100}% initial`);
      if(captures)await p.screenshot({path:`${captures}/undo-${width}.png`});
      if(width===430){
        await p.evaluate(()=>document.documentElement.style.fontSize="200%");
        // Wait for the actual ResizeObserver/layout instead of a guessed timer.
        for(let attempt=0;attempt<20;attempt++){
          const updated=await geometry();
          if(updated.dock!=null&&updated.toast.bottom<=updated.dock-4)break;
          await p.waitForTimeout(20);
        }
        await verifyGeometry("200% live resize");
        if(captures)await p.screenshot({path:`${captures}/undo-${width}-resized.png`});
      }
      await toast.getByRole("button",{name:"Deshacer",exact:true}).click();await row.waitFor();
      assert.deepEqual((await p.evaluate(k=>JSON.parse(localStorage.getItem(k)),key)).budgetLines,before.budgetLines);
      assert.deepEqual(errors,[]);console.log("PASS undo layout",width,scale);
    }finally{await context.close();}
  }
}

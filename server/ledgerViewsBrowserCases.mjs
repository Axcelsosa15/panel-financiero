/** Saved filters: synthetic household, real navigation/queue and persistence. */
import assert from "node:assert/strict";
import { initialData } from "./initial.js";
import { seedToModel } from "../src/clientStore.js";
import { emptyLedgerFilter } from "../src/ledgerFilter.js";

export async function verifyLedgerViewsBrowser(browser, base) {
  const key = "panel-financiero-model-v1";
  const model = seedToModel(initialData());
  const month = model.months[0];
  const today = `${month.year}-${String(month.month).padStart(2,"0")}-15`;
  model.txns = [{ id:1,monthId:month.id,week:3,section:"variable",name:"Pendiente QA",date:today,amount:null,method:null,sortOrder:1 }];
  model.settings.ledgerViews = [
    {id:1,name:"Vista A",filter:{...emptyLedgerFilter(),query:"Pendiente"}},
    {id:2,name:"Vista B",filter:{...emptyLedgerFilter(),query:"otro"}},
  ];
  for (const [width,daily] of [[320,"actual"],[390,"v3"],[430,"actual"]]) {
    const context=await browser.newContext({viewport:{width,height:844},isMobile:true,hasTouch:true,serviceWorkers:"block",reducedMotion:"reduce"});
    try {
      const page=await context.newPage();
      const errors=[];page.on("pageerror",e=>errors.push(e.message));
      await page.clock.setFixedTime(new Date(`${today}T12:00:00`));
      await page.addInitScript(({key,model,daily})=>{
        if(!localStorage.getItem(key)) localStorage.setItem(key,JSON.stringify(model));
        localStorage.setItem("panel-financiero-layout-version",daily);
        localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily,full:"actual"}));
        window.confirm=()=>true;
      },{key,model,daily});
      await page.goto(`${base}/plan/movimientos#vista-1`);
      const panel=page.getByRole("region",{name:"Filtros de movimientos"});
      await panel.waitFor();
      const search=panel.getByRole("searchbox",{name:"Buscar movimientos"});
      await page.waitForFunction(()=>document.querySelector('[aria-label="Buscar movimientos"]').value==="Pendiente");
      assert.match(await panel.innerText(),/1 sin monto confirmado/);
      assert.match(await panel.innerText(),/Sin monto confirmado/);
      // An unrelated saved-view write refreshes settings; it must not restore
      // the initial anchored filter after the reader edits it.
      await search.fill("otro");
      await panel.getByRole("textbox",{name:"Nombre de la vista de movimientos"}).fill("Nueva");
      await panel.getByRole("button",{name:"Guardar vista",exact:true}).click();
      await panel.getByRole("button",{name:"Nueva",exact:true}).waitFor();
      assert.equal(await search.inputValue(),"otro");
      const persisted=()=>page.evaluate(k=>JSON.parse(localStorage.getItem(k)).settings.ledgerViews,key);
      assert.equal((await persisted()).find(v=>v.name==="Nueva").filter.query,"otro");
      // Two remove attempts before the first persistence finishes cannot
      // resurrect A from the old rendered array. The second control locks
      // for the first write; once it is available, B can be removed.
      await page.evaluate(()=>{
        document.querySelector('[aria-label="Quitar vista Vista A"]').click();
        document.querySelector('[aria-label="Quitar vista Vista B"]').click();
      });
      await panel.getByRole("button",{name:"Quitar vista Vista A"}).waitFor({state:"detached"});
      const removeB=panel.getByRole("button",{name:"Quitar vista Vista B"});
      await removeB.click();
      await removeB.waitFor({state:"detached"});
      assert.deepEqual((await persisted()).map(v=>v.name),["Nueva"]);
      assert.equal(await search.inputValue(),"otro");
      // A bad range is never treated as all amounts, nor saved.
      await panel.getByRole("spinbutton",{name:"Monto mínimo"}).fill("20");
      await panel.getByRole("spinbutton",{name:"Monto máximo"}).fill("10");
      await panel.getByText("Revisa los filtros: algún valor o rango no es válido.").waitFor();
      await panel.getByRole("textbox",{name:"Nombre de la vista de movimientos"}).fill("No guardar");
      assert.equal(await panel.getByRole("button",{name:"Guardar vista",exact:true}).isDisabled(),true);
      const before=await page.evaluate(k=>JSON.parse(localStorage.getItem(k)).txns,key);
      assert.equal(before.length,1);assert.equal(before[0].amount,null);
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));
      assert.deepEqual(errors,[]);
      console.log("PASS filtros guardados, importes provisionales y navegación",width,daily);
    } finally { await context.close(); }
  }
}

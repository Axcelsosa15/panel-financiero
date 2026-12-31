/** Navigation and Conexiones disclosure: complete browser actions with a fictitious household. */
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";

export async function verifyModeNavigation(browser, root, key, model, today) {
  await mkdir("qa-screenshots", { recursive: true });
  for (const [width,height,daily,full,fallback] of [
    [320,568,"actual","actual",true], [390,844,"v3","patrimonial",false],
    [430,932,"v3","actual",false], [1280,900,"v3","patrimonial",false],
    [1440,900,"v3","actual",false],
  ]) {
    const cx=await browser.newContext({viewport:{width,height},hasTouch:width<760,isMobile:width<760,
      serviceWorkers:"block",timezoneId:"America/New_York",reducedMotion:"reduce"});
    try {
      await cx.route("**/*", r=>r.request().url().startsWith(root)?r.continue():r.abort());
      const p=await cx.newPage();await p.clock.setFixedTime(today);p.setDefaultTimeout(10000);
      const errors=[],prompts=[];p.on("pageerror",e=>errors.push(e.message));p.on("dialog",d=>{prompts.push(d.message());return d.dismiss();});
      await p.addInitScript(({key,model,daily,full,fallback})=>{
        if(!localStorage.getItem(key)){
          localStorage.setItem(key,JSON.stringify(model));
          localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily,full}));
        }
        if(fallback)Object.defineProperty(window,"navigation",{value:undefined,configurable:true});
      },{key,model,daily,full,fallback});
      const nav=p.getByRole("navigation",{name:width<760?"Flujos (abajo)":"Flujos",exact:true});
      const tap=loc=>width<760?loc.tap():loc.click();
      const go=async(loc,path)=>{await tap(loc);await p.waitForURL("**/#"+path);};
      const heading=title=>p.getByRole("heading",{name:title,exact:true,level:1}).first();
      const financial=()=>p.evaluate(k=>{const s=JSON.parse(localStorage.getItem(k));return {txns:s.txns,accounts:s.accounts,budgetLines:s.budgetLines,debts:s.debts,settings:s.settings};},key);
      const overflow=()=>p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2);
      const screenshot=async suffix=>{if(width===390||width===1280)await p.screenshot({path:`qa-screenshots/nav19-after-${suffix}-${width}.png`});};
      await p.goto(root+"#/plan/cheque");await heading("Presupuesto").waitFor();
      const original=await financial();
      await screenshot("shell");
      const budget=nav.getByRole("link",{name:"Presupuesto",exact:true});
      assert.equal(await budget.getAttribute("href"),"#/plan/mes","entry resets current subtab");
      await go(budget,"/plan/mes");
      let tabs=p.getByRole("navigation",{name:"Pestañas de Presupuesto"});
      assert.equal(await tabs.locator("[aria-current=page]").innerText(),"Mes");
      await go(tabs.getByRole("link",{name:"Límites",exact:true}),"/plan/presupuesto");
      await go(nav.getByRole("link",{name:"Hoy",exact:true}),"/hoy");
      assert.equal(await budget.getAttribute("href"),"#/plan/mes","entry ignores remembered subtab");
      await go(budget,"/plan/mes");
      await go(tabs.getByRole("link",{name:"Varios gastos",exact:true}),"/plan");
      await p.goBack();await p.waitForURL("**/#/plan/mes");
      await p.goForward();await p.waitForURL("**/#/plan");
      await p.goto(root+"#/plan/pendientes");await heading("Presupuesto").waitFor();
      assert.equal(await tabs.locator("[aria-current=page]").getAttribute("href"),"#/plan/pendientes","direct and bookmarked paths still work");
      // The main menu does not repeat Herramientas; Más owns the active state.
      assert.equal(await p.locator(".s-flows-top").getByRole("link",{name:"Herramientas",exact:true,includeHidden:true}).count(),0);
      await go(nav.getByRole("link",{name:"Más",exact:true}),"/mas");
      const tools=p.getByRole("region",{name:"Herramientas",exact:true});
      assert.equal(await tools.locator('a[href="#/herramientas/todas"]').count(),1);
      await go(tools.getByRole("link",{name:"Herramientas",exact:true}),"/herramientas/todas");
      await heading("Herramientas").waitFor();
      assert.equal(await nav.getByRole("link",{name:"Más",exact:true}).getAttribute("aria-current"),"page");
      assert.equal(await nav.locator("[aria-current=page]").count(),1);
      // A direct settings route, or the Herramientas tabs, keeps the same frame.
      await go(p.getByRole("navigation",{name:"Pestañas de Herramientas"}).getByRole("link",{name:"Ajustes",exact:true}),"/herramientas/ajustes");
      const region=p.getByRole("region",{name:"Conexiones",exact:true});
      const toggle=region.getByRole("button",{name:"Conexiones",exact:true});
      await toggle.waitFor();
      assert.equal(await toggle.getAttribute("aria-expanded"),"false");
      assert.equal(await toggle.getAttribute("aria-controls"),"conexiones-contenido");
      assert.equal(await region.locator(".conexiones-board a:visible").count(),0);
      await toggle.scrollIntoViewIfNeeded();await screenshot("closed-conexiones");
      // Keyboard traversal never enters the hidden catalogue.
      await toggle.focus();await p.keyboard.press("Tab");
      assert.equal(await p.evaluate(()=>Boolean(document.activeElement?.closest("#conexiones-contenido"))),false);
      await toggle.focus();await p.keyboard.press("Enter");
      assert.equal(await toggle.getAttribute("aria-expanded"),"true");
      const links=region.locator(".conexiones-board a");
      assert.ok(await links.count()>=90,"whole catalogue remains mounted");
      assert.equal(await links.count(),await region.locator(".conexiones-board a:visible").count());
      assert.ok(await overflow(),`connections width ${width}`);
      const toggleSize=await toggle.boundingBox();assert.ok(toggleSize.height>=44);
      await screenshot("open-conexiones");
      const link=region.getByRole("link",{name:"Abrir Mes",exact:true});
      const destination=await link.getAttribute("href");assert.match(destination,/^#\/plan\/mes/);
      await go(link,destination.slice(1));await heading("Presupuesto").waitFor();
      await p.goBack();await p.waitForURL("**/#/herramientas/ajustes");
      await toggle.waitFor();assert.equal(await toggle.getAttribute("aria-expanded"),"true","Back remembers just that expanded entry");
      // El clic que genera un toque llega después de que tap() resuelve: se espera
      // el cambio en vez de leerlo al instante (falló así una vez en CI, PR #772).
      await tap(toggle);await p.waitForFunction(el=>el.getAttribute("aria-expanded")==="false",await toggle.elementHandle(),{timeout:5000}).catch(()=>{});
      assert.equal(await toggle.getAttribute("aria-expanded"),"false");
      assert.equal(await region.locator(".conexiones-board a:visible").count(),0);
      assert.ok(await overflow());
      // A fresh visit defaults to compact, even if an older entry was open.
      await p.goto(root+"#/hoy");await heading("Hoy").waitFor();
      await p.goto(root+"#/herramientas/ajustes");await toggle.waitFor();
      assert.equal(await toggle.getAttribute("aria-expanded"),"false");
      await p.evaluate(()=>document.documentElement.style.fontSize="200%");
      await toggle.scrollIntoViewIfNeeded();assert.ok((await toggle.boundingBox()).height>=44);
      await tap(toggle);assert.ok(await overflow(),"Conexiones open at 200% text");
      await tap(toggle);await p.evaluate(()=>document.documentElement.style.fontSize="100%");
      // A footer entry is still available at every size; in desktop V3 the
      // lateral mark offers the same view transition without a replacement.
      await p.goto(root+"#/plan/cheque");await heading("Presupuesto").waitFor();
      const footer=p.locator(".s-foot").getByRole("link",{name:"Panel completo →",exact:true});
      assert.equal(await footer.getAttribute("href"),"#/cheque");
      const dailyLogo=p.getByRole("link",{name:"P. Finance: abrir Panel completo",exact:true});
      const useLogo=width>=1200&&daily==="v3";
      if(useLogo){assert.equal(await dailyLogo.getAttribute("href"),"#/cheque");assert.ok((await dailyLogo.boundingBox()).height>=44);}
      await go(useLogo?dailyLogo:footer,"/cheque");
      await p.locator(".wrap").waitFor();
      const fullLogo=p.getByRole("link",{name:"P. Finance: abrir Modo diario",exact:true});
      if(width<760){await tap(p.locator(".nav-toggle"));await fullLogo.waitFor();}
      assert.equal(await fullLogo.getAttribute("href"),"#/plan/cheque");
      assert.ok((await fullLogo.boundingBox()).height>=44);
      await go(fullLogo,"/plan/cheque");await heading("Presupuesto").waitFor();
      await p.goBack();await p.waitForURL("**/#/cheque");await p.goForward();await p.waitForURL("**/#/plan/cheque");
      if(useLogo&&full==="patrimonial"){
        await p.goto(root+"#/hoy/retos");await heading("Hoy").waitFor();
        assert.equal(await dailyLogo.getAttribute("href"),"#/inmersiva/hoy/retos");
        await go(dailyLogo,"/inmersiva/hoy/retos");await fullLogo.waitFor();
        assert.equal(await fullLogo.getAttribute("href"),"#/hoy/retos");
        await go(fullLogo,"/hoy/retos");
      }
      assert.deepEqual(prompts,[]);
      if(useLogo){
        // A logo is a normal navigation link and must not bypass the
        // existing route draft guard. Declining leaves the fields intact.
        const month=model.months.find(m=>m.kind==="plan")||model.months[0];
        const draftPath=`/plan/mes/${month.id}/semana/3`;
        await p.goto(root+"#"+draftPath);
        const form=p.locator("form.s-week-add");await form.waitFor();
        const name=form.locator("input[list]"),amount=form.getByLabel("Monto");
        await name.fill("Borrador QA sin guardar");await amount.fill("12.34");
        await dailyLogo.click();
        await p.waitForURL("**/#"+draftPath);
        for(let turn=0;turn<20&&prompts.length===0;turn++)await p.waitForTimeout(50);
        assert.equal(prompts.length,1);assert.match(prompts[0],/sin guardar/);
        assert.equal(await name.inputValue(),"Borrador QA sin guardar");
        assert.equal(await amount.inputValue(),"12.34");
      }
      assert.deepEqual(await financial(),original);
      assert.deepEqual(errors,[]);
      console.log("PASS 3/5/6/13",width,daily,full,fallback?"Safari history fallback":"native history");
    }finally{await cx.close();}
  }
}

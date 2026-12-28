/**
 * Quitar y agregar paneles en las pestañas del panel completo (PanelWorkspace),
 * en navegador real, computadora y tableta:
 *  - «Quitar de la vista» esconde el panel; su lugar y tamaño se guardan.
 *  - El botón dice cuántos quitaste y el panel no vuelve solo al recargar.
 *  - «Agregar panel» lo trae de vuelta; «Restaurar layout» pone todos.
 *  - Ningún error de la página.
 */
import "./browserFailureAnnotation.mjs";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { initialData } from "./initial.js";
import { seedToModel } from "../src/clientStore.js";
import { PANEL_LAYOUT_PREFIX } from "../src/panelLayout.js";

const base = process.env.PANEL_LAYOUT_TEST_URL || "http://127.0.0.1:4173/panel-financiero/#";
const dataKey = "panel-financiero-model-v1";
const model = seedToModel(initialData());
const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_BIN || undefined });

async function order(root) {
  return root.locator(".pw-panel").evaluateAll((nodes) => nodes.map((node) => node.dataset.panel));
}

try {
  for (const [width, height] of [[320, 844], [390, 844], [430, 844], [1440, 900], [820, 1180]]) {
    const tag = `panorama-${width}`;
    const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1, reducedMotion: "reduce" });
    const page = await context.newPage();
    page.setDefaultTimeout(12000);
    const errors = [];
    page.on("pageerror", (error) => errors.push(String(error)));
    await page.addInitScript(({ dataKey, model }) => {
      if (!localStorage.getItem(dataKey)) localStorage.setItem(dataKey, JSON.stringify(model));
    }, { dataKey, model });
    await page.goto(`${base}/panorama`);
    let root = page.locator('[data-page-layout="panorama"]');
    await root.locator(".pw-panel").first().waitFor();
    const antes = await order(root);
    assert.ok(antes.includes("rooms"), `${tag}: Estado general sale de entrada`);

    await root.getByRole("button", { name: "Personalizar layout" }).click();
    if (width === 1440) {
      // One continuous pointer resize must be one undoable operation,
      // even if many intermediate pointermove events have been rendered.
      const region = root.locator('[data-panel="rooms"]');
      const spanControl = root.getByLabel("Ancho de Estado general");
      await spanControl.selectOption("6");
      const grip = root.getByRole("button",{name:"Redimensionar Estado general"});
      await grip.scrollIntoViewIfNeeded();
      const box = await grip.boundingBox();
      const step = await root.locator(".pw-grid").evaluate(el=>(el.getBoundingClientRect().width+parseFloat(getComputedStyle(el).columnGap))/12);
      const x=box.x+box.width/2,y=box.y+box.height/2;
      await page.mouse.move(x,y);
      await page.mouse.down();
      await page.mouse.move(x+step,y);
      await page.waitForFunction(()=>document.querySelector('[data-panel="rooms"]').dataset.span==="7");
      await page.mouse.move(x+step*2,y);
      await page.waitForFunction(()=>document.querySelector('[data-panel="rooms"]').dataset.span==="8");
      await page.mouse.up();
      await root.getByRole("button",{name:"Deshacer diseño"}).click();
      assert.equal(await region.getAttribute("data-span"),"6","undo restores original width from start of drag, not prior frame");
      assert.ok(await root.getByRole("button",{name:"Deshacer diseño"}).isDisabled());
      // A sub-step wiggle which changes no grid cells must not replace the
      // previous genuine edit in the undo slot.
      await spanControl.selectOption("7");
      await grip.scrollIntoViewIfNeeded();
      const after = await grip.boundingBox();
      const ax=after.x+after.width/2,ay=after.y+after.height/2;
      await page.mouse.move(ax,ay);
      await page.mouse.down();
      await page.mouse.move(ax+2,ay+2);
      await page.mouse.up();
      assert.equal(await region.getAttribute("data-span"),"7");
      await root.getByRole("button",{name:"Deshacer diseño"}).click();
      assert.equal(await region.getAttribute("data-span"),"6","sub-step pointer movement never replaces last meaningful undo");
    }
    await root.getByRole("button", { name: "Quitar Estado general de la vista" }).click();
    assert.equal(await root.locator('[data-panel="rooms"]').count(), 0, `${tag}: quitar lo esconde`);
    assert.deepEqual(await order(root), antes.filter((id) => id !== "rooms"), `${tag}: los demás no se mueven`);
    assert.ok(await root.getByRole("button", { name: "Agregar Estado general" }).isVisible(), `${tag}: se ofrece para agregar`);
    await root.getByRole("button", { name: "Listo", exact: true }).click();
    assert.ok(await root.getByRole("button", { name: "Personalizar layout · 1 quitado" }).isVisible(), `${tag}: el botón cuenta los quitados`);

    const saved = JSON.parse(await page.evaluate((k) => localStorage.getItem(k), `${PANEL_LAYOUT_PREFIX}panorama`));
    assert.equal(saved.find((row) => row.id === "rooms").hidden, true, `${tag}: se guarda en el navegador`);
    await page.reload();
    root = page.locator('[data-page-layout="panorama"]');
    await root.locator(".pw-panel").first().waitFor();
    assert.equal(await root.locator('[data-panel="rooms"]').count(), 0, `${tag}: sigue quitado al recargar`);

    await root.getByRole("button", { name: "Personalizar layout" }).click();
    await root.getByRole("button", { name: "Agregar Estado general" }).click();
    assert.deepEqual(await order(root), antes, `${tag}: vuelve a su lugar`);
    await root.getByRole("button", { name: "Quitar Indicadores de la vista" }).click();
    await root.getByRole("button", { name: "Restaurar layout" }).click();
    assert.equal(await root.getByRole("group", { name: "Agregar panel" }).count(), 0, `${tag}: restaurar pone todos`);
    await root.getByRole("button", { name: "Listo", exact: true }).click();

    // Hiding a panel is a presentation change, but can unmount a real editor.
    // Dismissing the draft confirmation must leave its value and panel intact.
    await page.goto(`${base}/presupuesto`);
    const budget=page.locator('[data-page-layout="presupuesto"]');
    await budget.locator(".pw-panel").first().waitFor();
    const draft=budget.getByLabel("Nueva línea de ingreso");
    await draft.fill("Borrador QA");
    await budget.getByRole("button",{name:"Personalizar layout"}).click();
    const income=budget.locator('[data-panel="ingreso"]');
    const guarded=page.waitForEvent("dialog",{timeout:5000}).then(async dialog=>{
      const message=dialog.message();await dialog.dismiss();return message;
    });
    await income.locator(".pw-hide").click();
    assert.match(await guarded,/Hay cambios sin guardar/);
    assert.equal(await draft.inputValue(),"Borrador QA");
    assert.equal(await income.count(),1);
    await draft.fill("");
    await income.locator(".pw-hide").click();
    assert.equal(await income.count(),0);
    await budget.getByRole("button",{name:"Restaurar layout"}).click();
    assert.equal(await income.count(),1);
    // Re-adding a panel is a layout change. Undoing the add hides it
    // again and must respect the same unsaved-form guard as Quitar.
    await income.locator(".pw-hide").click();
    await budget.getByRole("button",{name:"Agregar Ingresos",exact:true}).click();
    await draft.fill("Ingreso sin guardar QA");
    let confirmation = "";
    const answer = async dialog=>{confirmation=dialog.message();await dialog.dismiss();};
    page.on("dialog",answer);
    await budget.getByRole("button",{name:"Deshacer diseño"}).click();
    page.off("dialog",answer);
    assert.match(confirmation,/Hay cambios sin guardar/,"undo of an added panel must not discard its prepared entry");
    assert.equal(await income.count(),1);
    assert.equal(await draft.inputValue(),"Ingreso sin guardar QA");
    assert.ok(await budget.getByRole("button",{name:"Deshacer diseño"}).isEnabled(),"cancelled hide preserves undo");
    await draft.fill("");
    await budget.getByRole("button",{name:"Deshacer diseño"}).click();
    assert.equal(await income.count(),0,"undo succeeds when no draft remains");
    await budget.getByRole("button",{name:"Agregar Ingresos",exact:true}).click();

    assert.deepEqual(errors, [], `${tag}: errores de la página`);
    await context.close();
    console.log(`ok  quitar y agregar paneles (${tag})`);
  }
} finally {
  await browser.close();
}

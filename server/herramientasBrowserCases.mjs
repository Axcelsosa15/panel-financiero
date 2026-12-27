import assert from "node:assert/strict";

/** Same internal search vocabulary and canonical routes on a real phone layout. */
export async function verifyHerramientasSearch(page, base) {
  for (const width of [320, 390, 430]) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto(`${base}/herramientas/todas`);
    const root = page.locator(".s-herr");
    await root.waitFor();
    const search = root.getByRole("searchbox", { name: "Buscar herramienta" });
    await search.fill("avalancha");
    await root.getByRole("link", { name: /Simulador/ }).waitFor();
    assert.equal(await root.getByRole("link", { name: /Simulador/ }).count(), 1);
    assert.equal(await root.getByRole("heading", { name: "Por dentro" }).count(), 0, "no unrelated internal info");
    await search.fill("corte del dia");
    await root.getByRole("heading", { name: "Por dentro" }).waitFor();
    assert.equal(await root.locator(".s-herr-dentro-item").count(), 1);
    assert.match(await root.locator(".s-herr-dentro-item").innerText(), /Corte del día/);
    assert.match(await root.getByRole("status", { name: "Resultados de búsqueda" }).innerText(), /1 función interna/);
    const clear = root.getByRole("button", { name: "Limpiar búsqueda" });
    const targetBox = await clear.boundingBox();
    assert.ok(targetBox && targetBox.width >= 44 && targetBox.height >= 44);
    await clear.click();
    assert.equal(await search.inputValue(), "");
    assert.equal(await search.evaluate(node => document.activeElement === node), true);
    await search.fill("zzz ninguna coincidencia");
    await root.getByText("Sin coincidencias.", { exact: false }).waitFor();
    assert.equal(await root.locator(".s-herr-dentro-item").count(), 0);
    await search.fill("conciliacion");
    const target = root.getByRole("link", { name: /Movimientos/ });
    await target.waitFor();
    assert.equal(await target.getAttribute("href"), "#/plan/movimientos");
    assert.ok((await target.boundingBox()).height >= 44, "mobile link target");
    const geometry = await page.evaluate(() => ({ width: innerWidth, scroll: document.documentElement.scrollWidth }));
    assert.ok(geometry.scroll <= geometry.width + 2, `Herramientas ${width}px: ${JSON.stringify(geometry)}`);
    await target.click();
    await page.waitForURL((url) => url.hash === "#/plan/movimientos");
    await page.getByRole("heading", { name: "Presupuesto", level: 1, exact: true }).waitFor();
  }
  await page.setViewportSize({ width: 390, height: 844 });
  console.log("PASS Herramientas: shared search, internal results and canonical navigation 320/390/430");
}

/** Fijar una sola vez, recuperar foco, no prometer persistencia si se pierde. */
export async function verifyHerramientasPins(page, base) {
  await page.goto(`${base}/herramientas/todas`);
  const root = page.locator(".s-herr");
  await root.waitFor();
  const pinned = root.getByRole("region", { name: "Fijadas" });
  const first = root.getByRole("button", { name: "Fijar Simulador arriba" });
  await first.focus();
  await page.keyboard.press("Enter");
  await pinned.getByRole("link", { name: /Simulador/ }).waitFor();
  assert.equal(await root.getByRole("link", { name: /Simulador/ }).count(), 1);
  const unpin = pinned.getByRole("button", { name: "Soltar Simulador" });
  const buttonSize = await unpin.boundingBox();
  assert.ok(buttonSize && buttonSize.width >= 44 && buttonSize.height >= 44 && buttonSize.height <= 45);
  assert.equal(await root.getByRole("status", { name: "Estado de herramientas fijadas" }).evaluate(node => getComputedStyle(node).position), "absolute", "success announcement does not shift the layout");
  assert.equal(await unpin.evaluate(node => document.activeElement === node), true);
  await page.reload();
  await pinned.getByRole("link", { name: /Simulador/ }).waitFor();
  await unpin.click();
  await first.waitFor();
  assert.equal(await root.getByRole("link", { name: /Simulador/ }).count(), 1);
  // Storage failure must not look like a successful persistent favorite.
  await page.evaluate(() => {
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = function(key, value) {
      if (key === "panel-financiero-herramientas-fijadas-v1") throw new DOMException("Quota", "QuotaExceededError");
      return original.call(this, key, value);
    };
  });
  await first.click();
  assert.match(await root.getByRole("status", { name: "Estado de herramientas fijadas" }).innerText(), /No se pudo guardar/);
  await page.reload();
  await first.waitFor();
  console.log("PASS Herramientas: favoritos sin duplicación, foco, recarga y error de persistencia");
}

/** Local diagnostic reads evidence, refreshes on device changes, expands detail. */
export async function verifyHerramientasEvidence(page, base) {
  await page.goto(`${base}/herramientas/todas`);
  const root = page.locator(".s-herr");
  await root.waitFor();
  const search = root.getByRole("searchbox", { name: "Buscar herramienta" });
  const section = root.getByRole("region", { name: "Por dentro" });
  const disclosure = section.locator("details");
  await disclosure.waitFor();
  assert.equal(await disclosure.evaluate(node => node.open), false);
  await disclosure.locator("summary").click();
  assert.equal(await disclosure.evaluate(node => node.open), true);
  await section.getByText("Regla de montos", { exact: true }).waitFor();
  await search.fill("deshacer");
  await section.getByText("Deshacer", { exact: true }).waitFor();
  assert.equal(await section.locator("details").count(), 0);
  await search.fill("respaldo descargado");
  const row = section.locator(".s-herr-dentro-item").filter({ hasText: "Respaldo descargado" });
  await row.waitFor();
  const key = "panel-financiero-model-v1.ultima-descarga";
  await page.evaluate(key => {
    localStorage.setItem(key,"2026-02-30T00:00:00.000Z");
    dispatchEvent(new StorageEvent("storage",{key}));
  },key);
  await row.locator(".s-pill.is-warn").waitFor();
  assert.match(await row.locator(".s-pill.is-warn").innerText(), /Sin descarga confirmada/);
  await page.evaluate(key => {
    localStorage.setItem(key,new Date().toISOString());
    dispatchEvent(new StorageEvent("storage",{key}));
  },key);
  await row.locator(".s-pill.is-good").waitFor();
  assert.match(await row.locator(".s-pill.is-good").innerText(), /Último:/);
  await page.evaluate(key => {
    localStorage.removeItem(key);
    dispatchEvent(new StorageEvent("storage",{key}));
  },key);
  await row.locator(".s-pill.is-warn").waitFor();
  await search.fill("");
  console.log("PASS Por dentro: disclosure, matching detail, invalid evidence not confirmed");
}

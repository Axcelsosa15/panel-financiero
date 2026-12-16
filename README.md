# Panel financiero

App web del libro de Excel de Axcel. Los campos amarillos se editan en el navegador. Lo demás se calcula solo.

Web app for Axcel’s Excel workbook. Yellow fields are editable in the browser; everything else is calculated.

**Requisitos / Requirements:** Node.js 22+. Este repo no incluye `node_modules` ni la base de datos. Al arrancar por primera vez se crea `data/panel.db` y se llena con los datos del libro. / This repo does not ship `node_modules` or the database. On first start it creates `data/panel.db` and seeds it from the workbook.

---

## Abrir en GitHub Codespaces (recomendado / recommended)

1. En el repo de GitHub: **Code → Codespaces → Create codespace on `main`** (o en esta rama).  
   On GitHub: **Code → Codespaces → Create codespace on `main`** (or this branch).
2. Espera a que termine `postCreateCommand` (`npm ci`). El contenedor usa Node 22 y reenvía los puertos **5173** y **8787**.  
   Wait for `postCreateCommand` (`npm ci`) to finish. The container uses Node 22 and forwards ports **5173** and **8787**.
3. En la terminal del codespace:

```bash
npm run dev
```

4. Abre la URL del puerto **5173** (UI + proxy a la API). / Open the forwarded **5173** URL (UI + API proxy).

**Alternativa en Codespaces (build + un solo puerto):**

```bash
npm run build
npm start
```

Abre el puerto **8787**. / Open port **8787**.

> **Nota / Note:** GitHub Pages (u otro host estático) no sirve para esta app: necesita un proceso Node con SQLite (`data/panel.db`). Codespaces (o clonar y correr en local) es el camino práctico. / GitHub Pages (or any static host) will not work: this app needs a Node process with SQLite (`data/panel.db`). Codespaces (or clone + run locally) is the practical path.

---

## Clonar y correr en local / Clone and run locally

```bash
git clone https://github.com/Axcelsosa15/panel-financiero.git
cd panel-financiero
npm ci
```

### Desarrollo / Development

```bash
npm run dev
```

- UI: http://127.0.0.1:5173/ (Vite; en Windows a veces solo vía IPv6 `localhost`)
- API: http://127.0.0.1:8787/

### Producción local / Local production-like

```bash
npm run build
npm start
```

Abre http://127.0.0.1:8787

Si la carpeta `dist` ya está generada, puedes omitir `npm run build` y usar solo `npm ci` + `npm start`.

---

## Comprobar los datos del libro / Verify seed data

```bash
npm test
```

La prueba usa el 16 de diciembre de 2026 y tiene que dar:

- total pagado histórico: $845
- libre de deudas con avalancha: Jun-2029

Para volver a esa semilla, detén la app, borra `data/panel.db` y vuelve a arrancar. / To reset to the seed, stop the app, delete `data/panel.db`, and start again.

Desde Cómo usar se descarga Excel o JSON. También en `/api/export.xlsx` y `/api/export.json`.

---

## Privacidad / Privacy

El seed incluye un snapshot financiero de ejemplo. No publiques la app en internet sin auth: la API es de lectura/escritura abierta. / The seed includes a sample finance snapshot. Do not expose this app on the public internet without auth: the API is open read/write.

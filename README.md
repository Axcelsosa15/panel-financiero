# Panel financiero

App web del libro de Excel de Axcel. Los campos amarillos se editan en el navegador. Lo demás se calcula solo.

Web app for Axcel’s Excel workbook. Yellow fields are editable in the browser; everything else is calculated.

**Requisitos / Requirements:** Node.js 22+. Este repo no incluye `node_modules` ni la base de datos. Al arrancar por primera vez se crea `data/panel.db` y se llena con los datos del libro. / This repo does not ship `node_modules` or the database. On first start it creates `data/panel.db` and seeds it from the workbook.

[![Open in GitHub Codespaces](https://github.com/codespaces/badge.svg)](https://codespaces.new/Axcelsosa15/panel-financiero?quickstart=1)

---

## Página de GitHub Pages / GitHub Pages landing

Hay una **landing estática** en `docs/` (no es la app completa):

- Tras activar Pages (Actions): típ. `https://axcelsosa15.github.io/panel-financiero/`
- Incluye el botón **Abrir en Codespaces** y explica por qué `github.io` no puede correr el panel con CRUD.

**Activar una vez / Enable once:** repo → **Settings → Pages → Build and deployment → Source: GitHub Actions**. El workflow `.github/workflows/pages.yml` publica `docs/` al hacer push a `main` (o con *workflow_dispatch*).

> **Limitación / Limitation:** GitHub Pages solo sirve HTML estático. Esta app necesita **Node + SQLite** (`data/panel.db`) con API de lectura/escritura. Un demo estático de la UI contra JSON sería engañoso (los campos amarillos y el CRUD fallarían). Para **CRUD completo en una URL `*.github.io`** hace falta un backend hospedado aparte — dilo si quieres ese camino.

---

## Abrir en GitHub Codespaces (app completa / full app)

1. Usa el badge de arriba, la landing de Pages, o en el repo: **Code → Codespaces → Create codespace on `main`**.  
2. Espera a que termine `postCreateCommand` (`npm ci`). Node 22; puertos **5173** y **8787**.  
3. En la terminal del codespace:

```bash
npm run dev
```

4. Abre la URL del puerto **5173** (UI + proxy a la API). Vite permite el hostname `*-5173.app.github.dev` vía `CODESPACE_NAME`.

**Alternativa en Codespaces (build + un solo puerto):**

```bash
npm run build
npm start
```

Abre el puerto **8787**.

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

El seed incluye un snapshot financiero de ejemplo. No publiques la app (API abierta) en internet sin auth. / The seed includes a sample finance snapshot. Do not expose the open API on the public internet without auth.

# Panel financiero

App web del libro de Excel de Axcel. Los campos amarillos se editan en el navegador. Lo demás se calcula solo.

Web app for Axcel’s Excel workbook. Yellow fields are editable in the browser; everything else is calculated.

**Requisitos / Requirements:** Node.js 22+. Este repo no incluye `node_modules` ni la base de datos. Al arrancar por primera vez se crea `data/panel.db` y se llena con los datos del libro. / This repo does not ship `node_modules` or the database. On first start it creates `data/panel.db` and seeds it from the workbook.

[![Open in GitHub Codespaces](https://github.com/codespaces/badge.svg)](https://codespaces.new/Axcelsosa15/panel-financiero?quickstart=1)

---

## GitHub Pages (panel completo / full panel)

Tras activar Pages, la URL típica es:

**https://axcelsosa15.github.io/panel-financiero/**

Ahí se abre el **panel completo** (Resumen, Detalle, Mes, Deudas, Presupuesto, Categorías, Ajustes, Próximos, Simulador, Anual, Cómo usar):

- Primera visita: semilla del libro (`server/seed-data.json`) — total pagado **$845**, libre de deudas **Jun-2029**
- Campos amarillos editables; los cambios se guardan en **localStorage** de ese navegador
- Sin auth y sin servidor Node en Pages (la lógica de `finance.js` corre en el cliente)

**Activar una vez / Enable once:** repo → **Settings → Pages → Build and deployment → Source: GitHub Actions**. El workflow `.github/workflows/pages.yml` hace `npm run build:pages` (base `/panel-financiero/`) y publica `dist/` al hacer push a `main` (o *workflow_dispatch*). Si la URL sigue en 404, falta ese paso o la aprobación del environment `github-pages`.

---

## Abrir en GitHub Codespaces (Node + SQLite)

1. Usa el badge de arriba o en el repo: **Code → Codespaces → Create codespace on `main`**.  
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

### Build estático para Pages / Static Pages build

```bash
npm run build:pages
```

Genera `dist/` con `base` `/panel-financiero/` y almacén cliente (`VITE_CLIENT_STORE=1`).

---

## Comprobar los datos del libro / Verify seed data

```bash
npm test
npm run test:client
```

Las pruebas usan el 16 de diciembre de 2026 y tienen que dar:

- total pagado histórico: $845
- libre de deudas con avalancha: Jun-2029

`npm test` usa SQLite. `npm run test:client` usa la misma semilla en memoria (camino de GitHub Pages).

Para volver a esa semilla en local: detén la app, borra `data/panel.db` y vuelve a arrancar. En Pages: **Cómo usar → Restaurar semilla** (o borra el localStorage del sitio).

Desde Cómo usar se descarga Excel o JSON, y se puede **importar** un JSON del mismo formato (con «Reemplazar todo» + confirmación).

**Copia de `data/panel.db`:** en el runtime local (Node/SQLite), detén la app y copia el archivo `data/panel.db` a un sitio seguro. Eso respalda el hogar completo; el JSON exportado es la alternativa portable (también en Pages / localStorage).

---

## Privacidad / Privacy

El seed público en Pages es un snapshot de demostración del libro (no un hogar vacío). Los cambios quedan solo en el navegador del visitante. La API Node local no lleva auth: no la expongas en internet abierta.

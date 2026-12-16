# Panel financiero

App web del libro de Excel de Axcel. Los campos amarillos se editan en el navegador. Lo demás se calcula solo.

Hace falta Node.js 22 o más nuevo. Este paquete no trae `node_modules` ni la base de datos. Al arrancar por primera vez se crea `data/panel.db` y se llena con los datos del libro.

## Instalar y abrir

```bash
npm install
npm run build
npm start
```

Abre http://127.0.0.1:8787

Si la carpeta `dist` ya viene en el paquete, omite `npm run build` y usa solo `npm install` y `npm start`.

Para desarrollar, `npm run dev` deja la API en el puerto 8787 y la página en el 5173.

## Comprobar los datos del libro

```bash
npm test
```

La prueba usa el 16 de diciembre de 2026 y tiene que dar:

- total pagado histórico: $845
- libre de deudas con avalancha: Jun-2029

Para volver a esa semilla, detén la app, borra `data/panel.db` y vuelve a arrancar.

Desde Cómo usar se descarga Excel o JSON. También en `/api/export.xlsx` y `/api/export.json`.

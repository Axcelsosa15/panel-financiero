# Seguridad del panel financiero

- **Actualizado:** 25 dic 2026, sobre `main` `3fa3daa`.
- **Qué protege:** las finanzas de una persona por cuenta. Lo más delicado es que nadie más vea o cambie el hogar, y que un error no borre datos.
- **Hallazgos y su estado:** [`AUDITORIA.md`](AUDITORIA.md); lo abierto, en [`TECH_DEBT.md`](TECH_DEBT.md).

## 1. Cómo se protege

| Capa | Qué hay | Dónde se prueba |
|---|---|---|
| Acceso a la nube | RLS en todas las tablas: cada cuenta lee y escribe solo lo suyo. `anon` no tiene permisos. No hay política de borrado | `supabase/verify_backend_foundation.sql` (dos usuarios inventados, también escritura directa cruzada) en `backend` |
| Claves | El cliente usa solo la clave pública (`anon`/publishable): es pública por diseño y lo que protege es RLS. **Nunca** va una clave `service_role` en el cliente ni en el repo | Revisión de cada PR |
| Escrituras | `panel_commit` compara la versión antes de guardar; `validate_model` rechaza JSON roto, ids repetidos y, desde el 24 dic, montos y fechas nuevos inválidos | `supabase/verify_*.sql` |
| Navegador | CSP estricta (solo código propio y Supabase), en `<meta>` para Pages y como cabecera en Vercel, con `nosniff`, `Referrer-Policy`, `Permissions-Policy` y `X-Frame-Options: DENY` | `server/verify-security-headers.js` |
| Exportar CSV | Celdas que empiezan con `= + - @` llevan un apóstrofo para que la hoja no las ejecute | `server/verify-csv.js` |
| Fallos | `src/registroErrores.js` tapa montos con decimales o con «$», números de 3+ cifras del mensaje (también en la cabecera de la pila), correos, JWT, tokens «…_token=», claves hex de 32+ caracteres, los nombres del hogar (cuentas, deudas, categorías, renglones, ahorros y metas, como «[nombre]» en el mensaje) y lo que va tras «?» antes de guardar o subir un fallo. No tapa enteros cortos | `server/verify-registro-errores.js`, `server/verify-sprint1-redaccion-fallos.js`, `server/verify-bloque2-nombres-fallos.js` |
| Cerrar sesión | Saca el hogar del aparato; lo que no subió queda aparte a nombre de esa cuenta | `server/verify-retained-owner-browser.mjs` |
| Versión local | Escucha solo en `127.0.0.1` salvo que se pida `PANEL_HOST`; la API no tiene contraseña y no es un servidor para varias personas; valida Host, Origin y Fetch Metadata antes de procesar peticiones | `server/verify-local-api-guard.js` y `server/verify-http-finance-safety.js` |
| Cambios a la base | Unir una migración cambia el Supabase real: `migration-guard` exige la etiqueta `migracion-aprobada` con el sí de Axcel | `server/verify-migration-guard.js` |

Modo LAN explícito: se permiten IP privadas; para un nombre de host local propio, configura `PANEL_ALLOWED_HOSTS` con nombres exactos separados por comas. No expongas la API sin autenticación a una red pública. En Codespaces solo se aceptan los nombres de este Codespace.

## 2. Riesgos abiertos y aceptados

| Riesgo | Estado |
|---|---|
| Registro de cuentas nuevas abierto en Supabase (A13) | **Abierto**: lo cierra Axcel en Authentication › User Signups |
| `main` sin protección: se puede unir con `verify`, `backend` o `migration-guard` en rojo (TD2) | **Abierto**: lo activa Axcel en Settings › Branches |
| Historial público de git con la semilla vieja con datos personales (A14) | **Aceptado** el 17 dic 2026 |
| Protección contra contraseñas filtradas apagada (B11) | **Aceptado**: solo existe en el plan Pro |

## 3. Reglas para quien cambie el código

1. No aflojes RLS, la CSP ni las cabeceras para que algo funcione: busca la causa.
2. No pongas datos reales en pruebas, semillas, capturas ni issues. Las semillas son inventadas.
3. No subas secretos. Las variables de Supabase del build están en `.github/workflows/pages.yml` y son públicas por diseño; cualquier otra credencial va en los secretos de GitHub.
4. Un cambio de seguridad trae su prueba en `verify` o `backend`.

## 4. Reportar un problema

El repo es público. Si encuentras una forma de ver o cambiar el hogar de otra cuenta, **no abras un issue público**: avísale directo al dueño del repo, con los pasos y sin datos reales.

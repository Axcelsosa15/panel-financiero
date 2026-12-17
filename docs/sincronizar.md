# Sincronizar móvil y computadora (Supabase)

El panel sigue guardando en cada aparato (funciona sin internet) y además sube y
baja tu hogar de una fila privada en Supabase.

## Una sola vez

1. Crea una cuenta gratis en supabase.com y un proyecto nuevo (región: East US).
2. **SQL Editor → New query**: pega `supabase/schema.sql` y dale **Run**.
3. **Authentication → Sign In / Providers → Email**: apaga **Confirm email**
   (es un proyecto solo tuyo; así entras sin esperar correos).
4. **Settings → API**: copia la **Project URL** y la clave **anon / publishable**.
   Esa clave es pública por diseño; lo que protege tus datos es RLS.
5. En el panel: **Más → Sincronizar móvil y computadora** → pega la URL y la
   clave → **Crear cuenta** con tu correo y una contraseña.
6. Cuando ya tengas tu cuenta: **Authentication → Sign In / Providers** →
   apaga **Allow new users to sign up**, para que nadie más abra cuentas en tu proyecto.

## Correrlo en tu computadora

El panel publicado ya trae el proyecto puesto en `.github/workflows/pages.yml`.
Para que `npm run dev` y `npm run build:pages` también lo traigan, pon lo mismo
en un archivo `.env.local` en la raíz (ese archivo no se sube al repo):

```
VITE_SUPABASE_URL=https://TU-PROYECTO.supabase.co
VITE_SUPABASE_ANON_KEY=TU-CLAVE
```

Son los nombres que lee `src/sync/cloud.js`. Tienen que empezar con `VITE_`
porque esto es Vite: un `NEXT_PUBLIC_...` (lo que dicen las guías de Next.js de
Supabase) se queda en nada y el panel vuelve a pedir URL y clave a mano.

Sin `.env.local` no se rompe nada: el panel pide la URL y la clave una vez y las
guarda en ese aparato.

## En cada aparato

Más → Sincronizar → **Entrar** con tu correo y contraseña. La versión publicada ya trae
el proyecto `mdskrjjchejkifjvcdgr` puesto (en `.github/workflows/pages.yml`).

La primera vez, si este aparato y la nube tienen datos distintos, el panel
pregunta cuáles usar. Si eliges la nube, lo del aparato queda en un respaldo
que puedes restaurar en Guía.

## Cómo se comporta

- Sube unos segundos después de cada cambio; baja al abrir, al volver a la
  pestaña, al recuperar internet y cada minuto.
- Si cambiaste cosas en los dos aparatos sin internet, une las dos: lo nuevo
  de cada lado entra; si el mismo dato cambió en los dos, gana el aparato que
  sincroniza último.

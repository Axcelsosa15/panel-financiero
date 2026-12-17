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

## Dejarlo ya puesto en el panel publicado (opcional)

Para no pegar URL y clave en cada aparato, guárdalas en el repo:
**Settings → Secrets and variables → Actions → Variables → New repository variable**,
dos veces:

- `VITE_SUPABASE_URL` → la Project URL.
- `VITE_SUPABASE_ANON_KEY` → la clave anon / publishable.

El deploy de Pages las mete en el build, así el panel publicado ya sabe a qué
proyecto hablar y solo pide **Entrar**. Van en *Variables* y no en *Secrets* a
propósito: la clave publicable viaja dentro del bundle y cualquiera puede verla;
lo que protege tus datos es RLS. Si no las pones, no se rompe nada: el panel
sigue pidiendo URL y clave a mano.

Para correrlo en tu computadora, lo mismo va en un archivo `.env.local`
(no se sube al repo):

```
VITE_SUPABASE_URL=https://TU-PROYECTO.supabase.co
VITE_SUPABASE_ANON_KEY=TU-CLAVE
```

## En cada aparato

Más → Sincronizar → (URL y clave si no vienen ya en la app) → **Entrar**.

La primera vez, si este aparato y la nube tienen datos distintos, el panel
pregunta cuáles usar. Si eliges la nube, lo del aparato queda en un respaldo
que puedes restaurar en Guía.

## Cómo se comporta

- Sube unos segundos después de cada cambio; baja al abrir, al volver a la
  pestaña, al recuperar internet y cada minuto.
- Si cambiaste cosas en los dos aparatos sin internet, une las dos: lo nuevo
  de cada lado entra; si el mismo dato cambió en los dos, gana el aparato que
  sincroniza último.

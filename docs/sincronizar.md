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

## Varias personas

Cada persona tiene su propia cuenta y su propio panel: las reglas RLS solo
dejan que cada cuenta lea y cambie su fila de `panel_state`.

Dos maneras de crear las cuentas:

- **Tú las creas (recomendado):** deja apagado **Allow new users to sign up** y
  crea cada cuenta en **Authentication → Users → Add user → Create new user**
  (marca **Auto Confirm User**). Le das a cada persona su correo y contraseña.
- **Cada quien se registra:** deja prendido **Allow new users to sign up**. En la
  página de entrada aparece **¿Primera vez? Crear cuenta**. Cualquiera que tenga
  el link puede abrir una cuenta (vacía, sin ver la de nadie).

En un aparato compartido: **Más → Cerrar sesión**. El panel de esa persona sale
del aparato (ya está en la nube) y vuelve la página de entrada. Si algo no se
alcanzó a subir (sin internet), queda guardado aparte a su nombre y se sube la
próxima vez que entre.

## En cada aparato

La versión publicada abre en la página de entrada: **Entrar** con tu correo y contraseña. La versión publicada ya trae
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

## Si alguien olvida su contraseña

En la página de entrada toca **¿Olvidaste tu contraseña?**, escribe el correo y abre el enlace que llega **en el mismo navegador**. El panel pide la contraseña nueva y entra.

Para que el enlace vuelva al panel (y no a `localhost`), en Supabase ve a **Authentication → URL Configuration** y:

- pon la dirección del panel en **Site URL**;
- agrega esa misma dirección en **Redirect URLs** (una por cada lugar donde abras el panel, por ejemplo la de Vercel y la de GitHub Pages).

Si alguien toca **Crear cuenta** con un correo que ya existe, el panel avisa que ese correo ya tiene cuenta.

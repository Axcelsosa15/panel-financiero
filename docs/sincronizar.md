# Sincronizar móvil y computadora (Supabase)

El panel sigue guardando en cada aparato (funciona sin internet) y además sube y
baja tu hogar de una fila privada en Supabase.

## Una sola vez

1. Crea una cuenta gratis en supabase.com y un proyecto nuevo (región: East US).
2. Aplica las migraciones versionadas de [`supabase/migrations/`](../supabase/migrations/) en orden solo a un proyecto nuevo; consulta [`supabase/README.md`](../supabase/README.md). No vuelvas a ejecutar migraciones que ya estén registradas en producción.
3. Para registro público, mantén **Confirm email** encendido y configura un proveedor SMTP propio; el correo predeterminado de Supabase no está diseñado para usuarios externos.
4. **Settings → API**: copia la **Project URL** y la clave **anon / publishable**.
   Esa clave es pública por diseño; lo que protege tus datos es RLS.
5. En el panel: **Más → Sincronizar móvil y computadora** → pega la URL y la
   clave → **Crear cuenta** con tu correo y una contraseña.
6. En **Authentication → Sign In / Providers**, elige si permites registro público. Si está permitido, mantén la confirmación de correo y configura SMTP para entregar los mensajes.

## Varias personas

Cada persona tiene su propia cuenta y su propio panel: las reglas RLS solo
dejan que cada cuenta lea y cambie su fila de `panel_state`.

Dos maneras de crear las cuentas:

- **Tú las creas (recomendado):** deja apagado **Allow new users to sign up** y
  crea cada cuenta en **Authentication → Users → Add user → Create new user**
  (marca **Auto Confirm User**). Le das a cada persona su correo y contraseña.
- **Cada quien se registra:** deja prendido **Allow new users to sign up**. En la
  página de entrada aparece **¿Primera vez? Crear cuenta**. Cualquiera que tenga
  el link puede solicitar una cuenta (vacía, sin ver la de nadie) tras confirmar su email. Necesitas SMTP propio si los usuarios no pertenecen a tu organización.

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

## Correrlo en tu computadora

La versión publicada ya trae el proyecto puesto en `.github/workflows/pages.yml`.
Para que `npm run dev` y `npm run build:pages` en tu máquina también lo traigan,
pon lo mismo en un archivo `.env.local` en la raíz (ese archivo no se sube al
repo):

```
VITE_SUPABASE_URL=https://TU-PROYECTO.supabase.co
VITE_SUPABASE_ANON_KEY=TU-CLAVE
```

Son los nombres que lee `src/sync/cloud.js`, y tienen que empezar con `VITE_`
porque esto es Vite. Las guías de Supabase para Next.js dicen
`NEXT_PUBLIC_SUPABASE_URL` y `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`: con esos
nombres Vite no expone nada y el panel vuelve a pedir la URL y la clave a mano
sin decir por qué.

Sin `.env.local` no se rompe nada: el panel las pide una vez y las guarda en ese
aparato.

## Cómo se comporta

- Sube unos segundos después de cada cambio; baja al abrir, al volver a la
  pestaña, al recuperar internet y cada minuto. Primero pregunta solo el número
  de versión: si no cambió, no baja nada más.
- Si cambiaste cosas en los dos aparatos sin internet, une las dos: lo nuevo
  de cada lado entra; si el mismo dato cambió en los dos, gana el aparato que
  sincroniza último. El otro valor no se pierde: un aviso en los dos aparatos
  dice cuál quedó y cuál se descartó, y deja elegir (`src/sync/choques.js`).
- El servidor exige revisiones consecutivas y guarda la hora UTC real de cada guardado. Cada escritura exitosa tiene una copia del modelo completo en `panel_revisions` (hasta 10 por cuenta). El historial es privado y de solo lectura desde el cliente; no es una copia externa ni implica una pantalla de restauración.

## Si alguien olvida su contraseña

En la página de entrada toca **¿Olvidaste tu contraseña?**, escribe el correo y abre el enlace que llega **en el mismo navegador**. El panel pide la contraseña nueva y entra.

Para que el enlace vuelva al panel (y no a `localhost`), en Supabase ve a **Authentication → URL Configuration** y:

- pon la dirección del panel en **Site URL**;
- agrega esa misma dirección en **Redirect URLs** (una por cada lugar donde abras el panel, por ejemplo la de Vercel y la de GitHub Pages).

Si alguien toca **Crear cuenta** con un correo que ya existe, el panel avisa que ese correo ya tiene cuenta.

## Si no puedes entrar

### Antes que nada: ¿qué dirección estás abriendo?

La entrada con correo y contraseña **solo existe en la versión publicada en
GitHub Pages**, porque la URL y la clave de Supabase se meten en el build ahí
(`.github/workflows/pages.yml`):

    https://axcelsosa15.github.io/panel-financiero/

Si abres una dirección `*.vercel.app` del proyecto y te sale una pantalla de
entrada **de Vercel** (dice «Login – Vercel» y te manda a `vercel.com/login`),
eso no es el panel: es la **protección de despliegue** de Vercel. Solo entra
quien tenga cuenta en ese equipo de Vercel, así que tu familia nunca va a poder.
Se apaga en **Vercel → el proyecto → Settings → Deployment Protection →
Vercel Authentication**. Ojo: ese build tampoco lleva la configuración de
Supabase, así que aunque la apagues, ahí no habrá sincronización hasta poner
`VITE_CLIENT_STORE`, `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY` en los
ajustes del proyecto de Vercel.

### Y después: el ajuste de Supabase

Con el registro público, el correo de confirmación debe llegar correctamente. El servicio predeterminado solo envía a miembros de la organización y limita el envío a dos correos por hora. Configura [SMTP propio](https://supabase.com/docs/guides/auth/auth-smtp) para permitir usuarios externos.

| Lo que ves | Qué pasa | Cómo se arregla |
| --- | --- | --- |
| «Supabase no dejó mandar el correo de confirmación, así que la cuenta no se creó» | El servicio de correo predeterminado está limitado a 2 correos por hora y a los miembros de la organización. | Configura SMTP propio y vuelve a intentar. Para una cuenta administrada, existe **Authentication → Users → Add user**. |
| «Falta confirmar el correo» | La cuenta existe pero el correo nunca llegó. | Verifica la entrega SMTP y reenvía la confirmación. Para cuentas administradas, verifica su identidad antes de confirmar manualmente. |
| «Correo o contraseña no coinciden» | La cuenta no existe (puede que un registro se haya caído por lo de arriba) o la contraseña está mal. | Revisa en **Authentication → Users** si el correo está en la lista. |
| «Este panel no acepta cuentas nuevas ahora» | **Allow new users to sign up** está apagado. | Es lo esperado: quien administra el panel crea las cuentas a mano. |

Para comprobar cómo está el proyecto sin abrir el navegador, con tu Project URL
y tu clave publishable:

```bash
curl -s "https://TU-PROYECTO.supabase.co/auth/v1/settings" -H "apikey: TU-CLAVE-PUBLISHABLE"
```

En la respuesta, `"mailer_autoconfirm": true` significa que se puede entrar sin
esperar correos; `false` significa que **Confirm email** sigue encendido.

# 🦷 DentalCRM

CRM para clínica dental (1 sucursal, hasta 5 doctores y 5 sillones), inspirado en Oracle CX Sales pero a escala de consultorio.
Funciona en web (Cloudflare Pages), como PWA y como **app Android**.
100 % JavaScript: el frontend se publica en **Cloudflare Pages** y el backend es **Supabase** (PostgreSQL + Auth + API REST + Edge Functions).

## Módulos

| Módulo | Equivalente en CX Sales | Qué hace |
|---|---|---|
| Prospectos | Leads | Kanban por etapa, asignación round-robin, WhatsApp, conversión a paciente |
| Pacientes | Cuentas / Contactos | Ficha, alergias, antecedentes, campos personalizados, historial |
| Tratamientos | Oportunidades | Presupuestos con procedimientos por pieza, pipeline, avance y saldo, impresión |
| Agenda | Actividades | Vista por doctor o por sillón, validación de empalmes, recordatorio WhatsApp, .ics |
| Expediente | — | Notas SOAP con signos vitales (solo doctores y admin) |
| Odontograma | — | FDI adulto/infantil, condiciones por cara y por diente, notas por pieza |
| Pagos | — | Abonos por tratamiento, cancelación con motivo, métodos, CFDI, exportación CSV |
| Configuración | Setup | Clínica, doctores, sillones, catálogo de precios, usuarios y roles, respaldo, bitácora |

Roles: **Administrador** (todo), **Doctor** (sin pagos ni configuración) y **Recepción** (sin expediente clínico ni configuración).

## Probarlo (modo demo)

Abre `index.html` con cualquier servidor estático (`npx serve .`) o entra a la página publicada.
En el modo demo los datos se guardan **solo en el navegador** y trae datos de ejemplo.
PIN demo: `1234` administrador · `0000` recepción · `1111` doctor.

> ⚠️ No guardes datos reales de pacientes en modo demo. Para producción conecta Supabase.

## App Android

El repo tiene **la página web y la app** (igual que *ale-meses*):

- **Web:** la raíz del repo se publica en Cloudflare Pages con cada push a `main` → `https://dentalcrm-5ud.pages.dev/`.
  La dirección vieja de GitHub Pages solo redirige ahí (`js/mudanza.js`): la comparte con *ale-meses*, y no deben compartir origen.
  `cloudflare/` tiene los encabezados de seguridad y `armar.sh`, que elige qué archivos se publican. La dirección vieja de Vercel también redirige (`vercel.json`).
- **App:** `android/` es una app nativa ligera (Java + WebView) que abre esa misma web.
  - Los cambios a la web llegan a la app **sin reinstalar**.
  - Si no hay internet, usa la copia de la web incluida en el APK.
  - Compartir (CSV, respaldo, `.ics`), imprimir presupuestos (impresora o PDF), WhatsApp y el botón *atrás* son nativos.
  - Se actualiza desde la propia app: descarga el APK, comprueba que sea el publicado y con la misma firma, y pide confirmarlo. La primera vez Android pide el permiso de instalar.
  - Con ese permiso y Android 12 o posterior, se instala sola cuando la app lleva 20 minutos sin usarse.
  - Los respaldos de Android están desactivados para no copiar datos de salud a la nube de Google.

**Compilación automática** (`.github/workflows/apk.yml`): con cada push a `main`, GitHub compila y firma el APK, lo prueba en un emulador (también que se actualice)
y, solo si pasa, lo publica en **Releases → DentalCRM (Android)** y en `dl/dentalcrm.apk` (con `dl/version.json`). En la pantalla de inicio de la web
aparece el botón **📱 Descargar app Android**. El resultado de la prueba en emulador queda en la rama `apk-log`.

**Configuración inicial (una sola vez):**

1. *Settings → Pages* → **Deploy from a branch** → `main` / `/ (root)`.
2. *Settings → Secrets and variables → Actions → New repository secret* → nombre `DC_SIGN`, con el valor `contraseña:keystore-en-base64`.
   Es la llave de firma: guárdala en un lugar seguro, porque sin ella las actualizaciones no se instalan encima.
3. *Actions → APK → Run workflow* (o cualquier push a `main`).

> En modo demo los datos se guardan por origen: la app en línea y la copia sin conexión tienen datos separados.
> Con Supabase todos ven la misma información.

**PWA (opcional):** en Chrome para Android → menú ⋮ → *Agregar a la pantalla principal*.

## Conectar Supabase (producción)

1. Crea un proyecto en [supabase.com](https://supabase.com) (región más cercana: `us-east` o `us-west`).
2. **SQL Editor** → pega y ejecuta `supabase/schema.sql`. El mismo archivo sirve para actualizar una base existente.
3. **Authentication → Sign In / Providers**: apaga *Allow new users to sign up* y *Allow anonymous sign-ins*, y deja encendido *Confirm email*. Las cuentas las crea el administrador.
   Luego, en **Authentication → Users → Add user**, crea tu cuenta y ejecuta las líneas del final de `schema.sql` con ese correo: te dan de alta como administrador.
4. En **Authentication → URL Configuration** pon como *Site URL* la dirección de la página.
5. Pon la **Project URL** y la **anon key** (Settings → API) en `CONEXION_FIJA` dentro de `js/db.js`, y la misma URL en la CSP de `index.html`. Así la web y la app Android
   se conectan solas. La dirección no se puede cambiar desde la app.
   Desde la pantalla de inicio se puede pasar al modo demo y regresar.
6. Despliega `admin-usuarios` (abajo) y entra con tu correo. Administradores y doctores configuran un segundo paso con una app de autenticación. La primera vez se carga la configuración inicial y el catálogo de procedimientos.
7. Da de alta a cada persona en *Configuración → Usuarios*, con su correo, rol y contraseña: la cuenta se crea sola.
8. Haz un respaldo cada semana en *Configuración → Datos y conexión* y guárdalo fuera de la computadora, junto con su contraseña en otro lugar.

**Si alguien pierde su teléfono:** el administrador le quita el segundo paso en *Configuración → Usuarios*. Si fue el único administrador: Supabase → Authentication → Users → su cuenta → quitar el factor de MFA.

La seguridad vive en la base de datos (Row Level Security): aunque alguien tenga la anon key, sin un usuario válido no puede leer nada,
y recepción no puede leer expedientes ni odontogramas. También hay restricciones que impiden empalmar citas del mismo doctor o sillón.

## Personalización e integraciones

Los cambios se hacen en el código, no desde la app, para mantener el sistema limpio y versionado en Git:

- **Reglas de negocio** (equivalente a los triggers en Groovy): `js/reglas.js`, por objeto y evento (`beforeInsert`, `afterInsert`, `beforeUpdate`, `afterUpdate`, `beforeDelete`).
  Reglas actuales: horario de la clínica en citas, asignación round-robin de prospectos y tratamiento liquidado al completar pagos.
- **Campos nuevos:** se agregan al formulario (`js/vistas/comun.js`), a la ficha y como columna en `supabase/schema.sql`.
- **Integraciones:** como Edge Functions en `supabase/functions/` o como reglas `after*` en `js/reglas.js`.
- **API REST entrante:** cada tabla tiene su endpoint automático en `https://TU-PROYECTO.supabase.co/rest/v1/<tabla>` (protegido por RLS).

### Integraciones incluidas

- **`captura-prospecto`:** endpoint para formularios web (exige el secreto `CAPTURA_TOKEN` en el header `x-token`), Facebook Lead Ads (vía Zapier, Make o n8n), etc. Evita duplicados y asigna doctor.
- **`admin-usuarios`:** el administrador crea la cuenta de acceso de cada usuario o le cambia la contraseña o le quita el segundo paso desde Configuración → Usuarios, sin entrar al panel de Supabase. Ya está desplegada (con verificación de JWT).
- **`recordatorios-whatsapp`:** recordatorios automáticos un día antes con WhatsApp Cloud API (plantilla aprobada por Meta) y programación con `pg_cron`.
- **WhatsApp manual:** botón de recordatorio con un toque (wa.me).
- **Calendario:** exportación `.ics` desde cada cita.

```bash
# Desplegar Edge Functions (requiere Supabase CLI)
supabase login
supabase link --project-ref TU_REF
supabase functions deploy captura-prospecto --no-verify-jwt
supabase functions deploy recordatorios-whatsapp --no-verify-jwt   # solo responde a RECORDATORIOS_CLAVE
supabase functions deploy admin-usuarios
supabase secrets set WHATSAPP_TOKEN=... WHATSAPP_PHONE_ID=... WHATSAPP_TEMPLATE=recordatorio_cita CAPTURA_TOKEN=... RECORDATORIOS_CLAVE=...
```

## Actualizar supabase-js

La librería va incluida en `js/vendor/supabase.js` con versión fija. Para cambiarla, en una carpeta aparte:

```bash
npm i @supabase/supabase-js@VERSION esbuild
echo "export { createClient } from '@supabase/supabase-js'" > s.js
npx esbuild s.js --bundle --minify --format=esm --target=es2020 --outfile=supabase.js
```

## Estructura

```
index.html, manifest.webmanifest, sw.js   app web + PWA
icons/          íconos de la app
android/        app nativa Android (Java + WebView): MainActivity, Updater, UpdateJob, UpdateReceiver, ShareProvider
.github/        apk.yml: compila, prueba y publica el APK
dl/             APK publicado y version.json (lo genera GitHub Actions)
css/app.css
js/
  app.js          login, layout, router y roles
  nativo.js       puente con la app Android (compartir, imprimir, botón atrás)
  db.js           capa de datos (demo/localStorage y Supabase)
  vendor/         supabase-js incluido, con versión fija
  reglas.js       reglas de negocio (triggers) por objeto y evento
  cifrado.js      cifra y abre los respaldos
  inactividad.js  cierra la sesión sin uso
  iconos.js       íconos de línea (SVG)
  ui.js           formularios, modales y formatos
  catalogos.js    etapas, estados y piezas dentales
  seed.js         datos de ejemplo
  vistas/         mas (celular), dashboard, agenda, pacientes, paciente, odontograma, prospectos, tratamientos, pagos, config
supabase/
  schema.sql      tablas, RLS, restricciones y primer admin
  functions/      Edge Functions (Deno / TypeScript)
```

## Cumplimiento (México)

- **LFPDPPP:** los datos de salud son datos personales sensibles. Publica un aviso de privacidad y recaba el consentimiento expreso por escrito.
- **NOM-004-SSA3-2012 (expediente clínico):** conserva el expediente al menos 5 años. La bitácora registra quién cambió qué.
- **NOM-013-SSA2-2015 (salud bucal):** el odontograma y las notas cubren el registro clínico básico. Valida los formatos con tu responsable sanitario.

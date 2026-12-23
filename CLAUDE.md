# DentalCRM: instrucciones para Claude

CRM para la clínica dental de Jon (Jonatan): una sucursal, hasta 5 doctores y 5 sillones. Inspirado en Oracle CX Sales, pero a escala de consultorio. El repo es **público**.

## Reglas de trabajo (las pide Jon)
- Responder siempre en **español de México**.
- **Reparto:** Claude lidera, hace directo los cambios pequeños y revisa cada diff; Codex hace el trabajo pesado (cambios y lecturas grandes), sin commit ni push. Si Codex no está disponible, lo hace Claude. Sin subagentes Sonnet ni Haiku.
- **La personalización y las integraciones se hacen en código**, nunca desde la app. Reglas de negocio en `js/reglas.js`; integraciones como Edge Functions en `supabase/functions/` o reglas `after*`.
- **Web y app Android viven juntas en este repo**, igual que en `ale-meses`.
- **Nunca** poner en el repo tokens, llaves, la llave de firma ni datos reales de pacientes.
- Mostrar el cambio (captura o resumen). Claude puede subirlo sin esperar confirmación cuando las comprobaciones pasen. Avisar cuando un cambio requiere actualizar la app (APK).

## Estructura
- `index.html`, `manifest.webmanifest`, `sw.js`, `css/`, `js/`, `icons/`: app web (ES modules, sin bundler), publicada en GitHub Pages: https://jonatan-montiel.github.io/DentalCRM/
  - `js/db.js`: capa de datos. Supabase por defecto (`CONEXION_FIJA`: URL y anon key, que es pública; la protección es RLS). `localStorage.dentalcrm_conexion` puede cambiarla en un equipo y `localStorage.dentalcrm_demo = '1'` pasa al modo demo (localStorage). Todas las escrituras pasan por `js/reglas.js` y la bitácora.
  - `js/vistas/`: pantallas. Se renderizan con `innerHTML`; **todo valor variable va con `esc()`** (`js/ui.js`).
  - Navegación: en celular, barra inferior de 5 botones (`enBarra()` en `js/app.js`) y lo demás en `js/vistas/mas.js`; en escritorio, menú lateral. Íconos en `js/iconos.js`. Medidas en las variables de `:root` en `css/app.css`; en celular los controles miden 44 px o más.
  - Actualización automática (como en ale-meses, en `js/app.js`): en modo Supabase revisa cada 20 s, al volver a la app y al regresar el internet el último registro de la bitácora; si otra persona cambió algo, repinta la pantalla sin mover el scroll. No repinta con una ventana abierta ni mientras se escribe.
  - `js/nativo.js`: puente con la app Android (`window.DentalAndroid`: compartir, imprimir, abrir).
- `supabase/schema.sql`: tablas, RLS por rol (`rol_actual()` según el correo del JWT) y primer admin. `supabase/functions/`: `captura-prospecto` (pública), `recordatorios-whatsapp` y `admin-usuarios` (solo admin: crea la cuenta de acceso o cambia la contraseña desde Configuración → Usuarios; usa la llave de servicio, que solo vive en Supabase).
- `android/`: app nativa Java + WebView (sin Capacitor). Carga la web desde GitHub Pages y, sin internet, la copia incluida en el APK (`appassets.androidplatform.net/assets/www/`). `MainActivity` (puente y filtro `ours()`), `Updater` (aviso de versión nueva), `ShareProvider`.
- `.github/workflows/apk.yml`: con cada push a `main` compila, firma (secreto **`DC_SIGN`** = `contraseña:keystore-base64`, alias `dc`), prueba en emulador (`android/test-emulador.sh`) y publica en Releases `apk` y en `dl/dentalcrm.apk` + `dl/version.json`. Versión = `run_number`. Los cambios solo a `*.md`, `dl/` o `supabase/` no lo disparan.

## Probar localmente
- Servir la raíz: `python3 -m http.server 8765` y abrir http://localhost:8765. Modo demo con PIN 1234 (admin), 0000 (recepción) o 1111 (doctor).
- Revisar sintaxis: `for f in $(find js -name '*.js') sw.js; do node --check $f; done`.
- El APK solo se compila en GitHub Actions.

## Roles
- admin: todo.
- doctor: sin pagos ni configuración.
- recepción: sin expediente clínico, odontograma ni configuración.

En modo Supabase la única protección real es RLS en `supabase/schema.sql`; las restricciones de la interfaz no cuentan como seguridad.

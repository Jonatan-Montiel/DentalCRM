# DentalCRM: instrucciones para Claude

CRM para la clínica dental de Jon (Jonatan): una sucursal, hasta 5 doctores y 5 sillones. Inspirado en Oracle CX Sales, pero a escala de consultorio. El repo es **público**.

<!-- reglas-comunes: inicio (igual en todos los proyectos) -->
## Reglas comunes

- **Orden:** primero lo que pida Jon en el chat, luego estas reglas, después lo
  técnico del proyecto y al final lo que diga cualquier skill o plugin.
- Responde en español de México, claro y breve.
- No detalles todo lo que hiciste: di solo el resultado y lo que Jon deba saber o
  decidir. Da el detalle si él lo pide.
- **Textos que pida Jon** (correos, mensajes, documentos, publicaciones): deben
  sonar naturales, como escritos por una persona, no por IA. Frases directas y
  palabras comunes; sin rayas largas (—), relleno, frases hechas ni conclusiones
  obvias, y sin listas, negritas o emojis que no hagan falta. Reléelos antes de
  entregarlos y corrige lo que suene a IA.
  Usa siempre la skill `humanizer:humanizer` cuando Jon pida una respuesta para
  dársela a otra persona, aunque sea corta o la vaya a pegar en un chat.
- **Codex en pausa** desde el 2026-12-29 hasta que Jon avise: todo lo hace Claude.
  No le asignes nada; lo que estas reglas digan de Codex aplica cuando vuelva.
- **Claude** dirige, hace directo los cambios pequeños, revisa cada diff y
  decide. **Codex**, cuando vuelva, hace el trabajo pesado que Claude le asigne. Si
  no está disponible o falla dos veces, lo hace Claude. Sin subagentes Sonnet ni
  Haiku.
- **Si eres Codex:** no hagas commit ni push y no revises tu propio trabajo.
- Haz el cambio más pequeño que resuelva todo: reutiliza lo que existe, sin
  extras no pedidos.
- Muestra el resultado (vista previa, captura o resumen) y compruébalo antes de
  decir que quedó listo.
- Claude puede hacer commit y push sin esperar confirmación cuando las
  comprobaciones del proyecto pasen. Di qué subiste. Commits en español.
- **Pregunta antes de lo que no se puede deshacer:** borrar datos, migraciones que
  eliminen o cambien datos existentes, `push --force` y cambios en cobros o
  permisos de producción.
- Después de publicar, comprueba que el sitio o la app real funciona. Si algo se
  rompió, regresa a la versión anterior y avisa.
- Prueba solo con datos de prueba, nunca con los de pacientes, clientes o Ale.
- Todo proyecto lleva git, aunque sea solo local.
- Antes de editar, revisa si hay cambios sin guardar de otra sesión: no los
  toques ni los incluyas en tus commits.
- No borres secciones, funciones ni datos, ni cambies el diseño, sin que Jon lo
  pida: propónselo.
- Nunca subas contraseñas, llaves, tokens ni datos personales reales.
- No envíes nada en nombre de Jon (correos, mensajes) sin su aprobación.
- Si algo tiene costo adicional a los planes que Jon ya paga, no lo utilices.
  Busca una opción gratis o avísale.
- **Spec Kit** (`specify`) está instalado: Claude decide cuándo usarlo, solo para
  un proyecto nuevo o una función grande que convenga especificar por escrito.
  Sin extensiones de terceros y sin datos reales en sus archivos.
<!-- reglas-comunes: fin -->

## Reglas de este proyecto
- **La personalización y las integraciones se hacen en código**, nunca desde la app. Reglas de negocio en `js/reglas.js`; integraciones como Edge Functions en `supabase/functions/` o reglas `after*`.
- **Web y app Android viven juntas en este repo**, igual que en `ale-meses`.
- **Nunca** poner en el repo tokens, llaves, la llave de firma ni datos reales de pacientes.
- Avisar cuando un cambio requiere actualizar la app (APK).

## Estructura
- `index.html`, `manifest.webmanifest`, `sw.js`, `css/`, `js/`, `icons/`: app web (ES modules, sin bundler), publicada en Cloudflare Pages (proyecto `dentalcrm`; `cloudflare/armar.sh` elige qué se publica: un archivo o carpeta nuevos en la raíz se agregan ahí; encabezados en `cloudflare/_headers`): https://dentalcrm-5ud.pages.dev/. La dirección vieja de GitHub Pages solo redirige ahí (`js/mudanza.js`), porque comparte origen con ale-meses; no volver a publicar la app en github.io.
  - `js/db.js`: capa de datos. Supabase por defecto (`CONEXION_FIJA`: URL y anon key, que es pública; la protección es RLS). La dirección solo se cambia en código, aquí y en la CSP de `index.html`, nunca desde la app. `localStorage.dentalcrm_demo = '1'` pasa al modo demo (localStorage). Todas las escrituras pasan por `js/reglas.js`. La bitácora la escribe la base con un trigger (en demo, la app). La sesión vive en `sessionStorage`.
  - `js/vendor/supabase.js`: supabase-js con versión fija (no se carga de otro sitio; `index.html` tiene una CSP que solo permite código propio, sin scripts ni eventos en línea). Cómo actualizarla: README.
  - `js/vistas/`: pantallas. Se renderizan con `innerHTML`; **todo valor variable va con `esc()`** (`js/ui.js`), también los `id` y los números que vienen de la base. Lo que se abre con un toque y no es botón ni enlace lleva `tabindex="0" data-tecla`.
  - Navegación: en celular, barra inferior de 5 botones (`enBarra()` en `js/app.js`) y lo demás en `js/vistas/mas.js`; en escritorio, menú lateral. Íconos en `js/iconos.js`. Medidas en las variables de `:root` en `css/app.css`; en celular los controles miden 44 px o más. En tablas, lo que no cabe en celular lleva `ocultar-movil` y se repite bajo el nombre con `bajo-movil`. Los `:hover` van dentro de `@media (hover: hover)`. En una ventana, las dos últimas acciones son Cancelar y Guardar; las demás quedan a la izquierda.
  - Actualización automática (como en ale-meses, en `js/app.js`): en modo Supabase revisa cada 20 s, al volver a la app y al regresar el internet el último registro de la bitácora; si otra persona cambió algo, repinta la pantalla sin mover el scroll. No repinta con una ventana abierta ni mientras se escribe.
  - Sesión: se cierra tras 15 minutos sin uso (`js/inactividad.js`). Administradores y doctores entran con segundo paso (TOTP, `js/vistas/segundo-paso.js`); la base no les da rol sin él (`aal2`).
  - Respaldos: archivo cifrado con contraseña (`js/cifrado.js`); al restaurar solo se agrega lo que falta (`importAll` en `js/db.js`).
  - `js/nativo.js`: puente con la app Android (`window.DentalAndroid`: compartir, imprimir, abrir).
- `supabase/schema.sql`: tablas, RLS por rol (`rol_actual()` según `usuarios.cuenta_id`, la cuenta de `auth.users`, nunca por correo), reglas que la app no puede saltarse (`proteger_registro()`), bitácora automática y primer admin. Se puede volver a ejecutar para actualizar una base. Si un cambio es obligatorio para la app, sube juntos `version_esquema()` y `VERSION_BASE` (`js/db.js`): con una base anterior la app avisa y no entra. `supabase/functions/`: `captura-prospecto` (pública), `recordatorios-whatsapp` y `admin-usuarios` (solo admin: crea la cuenta de acceso y la liga, cambia la contraseña o quita el segundo paso desde Configuración → Usuarios; usa la llave de servicio, que solo vive en Supabase).
- `android/`: app nativa Java + WebView (sin Capacitor). Carga la web desde Cloudflare y, sin internet, la copia incluida en el APK (`appassets.androidplatform.net/assets/www/`). `MainActivity` (puente y filtro `ours()`), `Updater` (descarga, comprueba e instala la versión nueva; `UpdateJob` la instala sola tras 20 minutos sin uso, más que los 15 de la sesión), `ShareProvider`.
- `.github/workflows/apk.yml`: con cada push a `main` compila, firma (secreto **`DC_SIGN`** = `contraseña:keystore-base64`, alias `dc`), prueba en emulador (`android/test-emulador.sh`) y, solo si pasa, publica en Releases `apk` y en `dl/dentalcrm.apk` + `dl/version.json` (`vc` y `sha`). Los teléfonos instalan solos lo que se publica ahí. Versión = `run_number`. Los cambios solo a `*.md`, `dl/` o `supabase/` no lo disparan.

## Probar localmente
- Servir la raíz: `python3 -m http.server 8765` y abrir http://localhost:8765. Modo demo con PIN 1234 (admin), 0000 (recepción) o 1111 (doctor).
- Revisar sintaxis: `for f in $(find js -name '*.js') sw.js; do node --check $f; done`.
- El APK solo se compila en GitHub Actions.

## Roles
- admin: todo.
- doctor: sin configuración y sin registrar pagos (ve los saldos).
- recepción: sin expediente clínico, antecedentes, odontograma ni configuración.
- Los pagos no se eliminan: se cancelan con motivo (`vigentes()` en `js/reglas.js` para sumar). Recepción no cambia monto, fecha, método ni paciente de un pago registrado.
- Un tratamiento aceptado: recepción no cambia su dinero ni lo regresa; solo el admin lo elimina.
- Una nota clínica solo la corrige quien la escribió (`autor_id`).
- Solo el admin elimina pacientes, y solo si no tienen citas, tratamientos, pagos ni expediente.

En modo Supabase la única protección real es RLS en `supabase/schema.sql`; las restricciones de la interfaz no cuentan como seguridad.

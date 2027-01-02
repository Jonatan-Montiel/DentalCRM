import { db, usarModoDemo, usarClinica } from './db.js';
import { sembrarDemo } from './seed.js';
import { esc, toast, $, puede, mensajeError, cerrarModal } from './ui.js';
import { ROLES, etiqueta } from './catalogos.js';
import { iniciarNativo, enlaceApk } from './nativo.js';
import { icono } from './iconos.js';
import { segundoPaso } from './vistas/segundo-paso.js';
import { vigilarInactividad, vencida, marcarUso } from './inactividad.js';
import { avisarBorrador, olvidarBorradores } from './vistas/odontograma.js';

const RUTAS = [
  { ruta: 'inicio', titulo: 'Inicio', modulo: './vistas/dashboard.js', roles: ['admin', 'doctor', 'recepcion'] },
  { ruta: 'agenda', titulo: 'Agenda', modulo: './vistas/agenda.js', roles: ['admin', 'doctor', 'recepcion'] },
  { ruta: 'pacientes', titulo: 'Pacientes', modulo: './vistas/pacientes.js', roles: ['admin', 'doctor', 'recepcion'] },
  { ruta: 'paciente', titulo: 'Paciente', modulo: './vistas/paciente.js', roles: ['admin', 'doctor', 'recepcion'], oculta: true },
  { ruta: 'prospectos', titulo: 'Prospectos', modulo: './vistas/prospectos.js', roles: ['admin', 'doctor', 'recepcion'] },
  { ruta: 'tratamientos', titulo: 'Tratamientos', modulo: './vistas/tratamientos.js', roles: ['admin', 'doctor', 'recepcion'] },
  { ruta: 'pagos', titulo: 'Pagos', modulo: './vistas/pagos.js', roles: ['admin', 'recepcion'] },
  { ruta: 'config', titulo: 'Configuración', modulo: './vistas/config.js', roles: ['admin'] },
  { ruta: 'mas', titulo: 'Más', modulo: './vistas/mas.js', roles: ['admin', 'doctor', 'recepcion'], oculta: true }
];

// Barra inferior (celular): cuatro secciones y "Más". Quien no ve Pagos tiene Tratamientos en su lugar.
const visibles = () => RUTAS.filter(r => !r.oculta && r.roles.includes(db.usuario.rol));
export const puedeVer = (ruta) => visibles().some(r => r.ruta === ruta);
const enBarra = () => ['inicio', 'agenda', 'pacientes', puedeVer('pagos') ? 'pagos' : 'tratamientos'];
export const rutasFueraDeBarra = () => visibles().filter(r => !enBarra().includes(r.ruta));

function errorConexion(e) {
  document.getElementById('app').innerHTML = `<div class="cargando">Error al conectar: ${esc(mensajeError(e))}<br><button class="btn" id="irdemo">Usar el modo demo</button> <button class="btn" id="reset">Reintentar</button></div>`;
  document.getElementById('irdemo').onclick = () => { usarModoDemo(); location.reload(); };
  document.getElementById('reset').onclick = () => { usarClinica(); location.reload(); };
}

async function iniciar() {
  try { await arrancar(); } catch (e) { console.error(e); errorConexion(e); }
}

async function arrancar() {
  await db.init();
  if (db.modo === 'local' && db.adapter.isEmpty()) await sembrarDemo();
  // El perfil guardado solo vale para la misma fuente de datos (demo o la misma base)
  const origen = db.origen;
  const guardado = JSON.parse(sessionStorage.getItem('dentalcrm_usuario') || 'null');
  if (guardado?.perfil && guardado.origen === origen) db.usuario = guardado.perfil;
  else sessionStorage.removeItem('dentalcrm_usuario');
  if (db.modo === 'supabase') {
    const { data } = await db.sb.auth.getSession();
    if (!data.session) db.usuario = null;
    if (db.usuario && vencida()) return salir(SIN_USO);
    if (db.usuario) await db.revisarBase();
  }
  await (db.usuario ? montar() : login());
}

// ---------- Login ----------
async function login() {
  const app = document.getElementById('app');
  const aviso = sessionStorage.getItem('dentalcrm_aviso');
  if (aviso) { sessionStorage.removeItem('dentalcrm_aviso'); toast(aviso, 'error'); }
  // En Supabase la configuración solo se puede leer con sesión
  const clinica = db.modo === 'local' ? await db.getConfig('clinica', {}) : null;
  if (db.modo === 'local') {
    const usuarios = await db.list('usuarios');
    app.innerHTML = `<div class="login"><div class="login-caja">
      <div class="login-logo">🦷</div><h1>${esc(clinica?.nombre || 'DentalCRM')}</h1>
      <p class="sutil">Modo demo · los datos se guardan en este navegador</p>
      <form id="flogin" class="form-grid">
        <div class="campo completo"><label for="lu">Usuario</label><select id="lu" name="u">${usuarios.map(u => `<option value="${esc(u.id)}">${esc(u.nombre)} · ${esc(etiqueta(ROLES, u.rol))}</option>`).join('')}</select></div>
        <div class="campo completo"><label for="lpin">PIN</label><input id="lpin" name="pin" type="password" inputmode="numeric" autocomplete="current-password" aria-describedby="ayudapin"><small id="ayudapin">1234 administrador · 0000 recepción · 1111 doctor</small></div>
        <button class="btn primario completo">Entrar</button>
      </form><button class="btn completo" id="irclinica" style="margin-top:8px">Usar la base de la clínica</button>
      <div id="apk" class="form-grid" style="margin-top:12px"></div></div></div>`;
    enlaceApk().then(h => { const el = $('#apk'); if (el) el.innerHTML = h; });
    $('#irclinica').onclick = () => { usarClinica(); location.reload(); };
    $('#flogin').onsubmit = (e) => {
      e.preventDefault();
      const u = usuarios.find(x => x.id === e.target.u.value);
      if (!u || String(u.pin) !== e.target.pin.value) return toast('PIN incorrecto', 'error');
      entrar(u);
    };
  } else {
    app.innerHTML = `<div class="login"><div class="login-caja">
      <div class="login-logo">🦷</div><h1>${esc(clinica?.nombre || 'DentalCRM')}</h1>
      <form id="flogin" class="form-grid">
        <div class="campo completo"><label for="lmail">Correo</label><input id="lmail" name="email" type="email" required autocomplete="username"></div>
        <div class="campo completo"><label for="lpass">Contraseña</label><input id="lpass" name="pass" type="password" required autocomplete="current-password"></div>
        <button class="btn primario completo">Entrar</button>
      </form><button class="btn completo" id="irdemo" style="margin-top:8px">Probar el modo demo</button>
      <div id="apk" class="form-grid" style="margin-top:12px"></div></div></div>`;
    enlaceApk().then(h => { const el = $('#apk'); if (el) el.innerHTML = h; });
    $('#irdemo').onclick = () => { usarModoDemo(); location.reload(); };
    $('#flogin').onsubmit = async (e) => {
      e.preventDefault();
      const boton = e.target.querySelector('.primario'); boton.disabled = true;
      try {
        const { error } = await db.sb.auth.signInWithPassword({ email: e.target.email.value, password: e.target.pass.value });
        if (error) throw error;
        await db.revisarBase();
        // La base dice quién es según su cuenta, y si le falta el segundo paso
        const { data: acceso, error: errAcceso } = await db.sb.rpc('mi_acceso'); if (errAcceso) throw errAcceso;
        if (!acceso) throw new Error('Tu cuenta no está dada de alta en la clínica. Avisa al administrador.');
        if (acceso.falta_segundo_paso && !(await segundoPaso(app))) { await olvidarSesion(); return login(); }
        const { data: { session } } = await db.sb.auth.getSession();
        const [perfil] = await db.list('usuarios', { cuenta_id: session.user.id });
        if (!perfil) throw new Error('No se pudo leer tu perfil. Intenta entrar otra vez.');
        db.usuario = perfil;
        // Primera vez: carga configuración inicial (sin pacientes de ejemplo)
        if (perfil.rol === 'admin' && !(await db.getConfig('clinica'))) await sembrarDemo({ ejemplos: false });
        entrar(perfil);
      } catch (err) {
        db.usuario = null; await olvidarSesion(); toast(mensajeError(err), 'error');
        if (!document.getElementById('flogin')) login();
      }
      finally { boton.disabled = false; }
    };
  }
}

function entrar(u) {
  const { pin, ...seguro } = u;
  db.usuario = seguro;
  sessionStorage.setItem('dentalcrm_usuario', JSON.stringify({ origen: db.origen, perfil: seguro }));
  marcarUso();
  location.hash = '#/inicio';
  montar();
}

const SIN_USO = 'Cerramos la sesión porque no hubo actividad en 15 minutos';
// Cierra la sesión en la base y siempre borra la llave de este equipo, aunque no haya internet
async function olvidarSesion() {
  const limpiar = () => Object.keys(sessionStorage).filter(k => k.startsWith('sb-')).forEach(k => sessionStorage.removeItem(k));
  try { await Promise.race([db.sb.auth.signOut({ scope: 'local' }), new Promise(r => setTimeout(r, 3000))]); } catch { }
  limpiar();
}
export async function salir(aviso) {
  sessionStorage.removeItem('dentalcrm_usuario');
  db.usuario = null;
  window.onhashchange = null;
  olvidarBorradores();
  if (db.modo !== 'supabase') return login();
  // Quita de la vista los datos de inmediato y recarga para que tampoco queden en la memoria de la página
  cerrarModal();
  document.getElementById('app').innerHTML = '<div class="cargando">Cerrando sesión…</div>';
  await olvidarSesion();
  if (typeof aviso === 'string') sessionStorage.setItem('dentalcrm_aviso', aviso);
  history.replaceState(null, '', location.pathname);
  location.reload();
}

// ---------- Layout y router ----------
async function montar() {
  const clinica = await db.getConfig('clinica', {});
  const barra = enBarra();
  document.getElementById('app').innerHTML = `
    <aside class="lateral">
      <div class="marca"><span>🦷</span><div><b>${esc(clinica?.nombre || 'DentalCRM')}</b><small>${db.modo === 'local' ? 'Modo demo' : 'Conectado'}</small></div></div>
      <nav aria-label="Secciones">${visibles().map(r => `<a href="#/${r.ruta}" data-ruta="${r.ruta}" class="${barra.includes(r.ruta) ? '' : 'solo-escritorio'}"><span>${icono(r.ruta)}</span><em>${r.titulo}</em></a>`).join('')}<a href="#/mas" data-ruta="mas" class="solo-movil"><span>${icono('mas')}</span><em>Más</em></a></nav>
      <div class="usuario"><div><b>${esc(db.usuario.nombre)}</b><small>${esc(etiqueta(ROLES, db.usuario.rol))}</small></div><button class="btn-icono" id="bsalir" title="Cerrar sesión" aria-label="Cerrar sesión">${icono('salir')}</button></div>
    </aside>
    <main><div id="vista"></div></main>`;
  $('#bsalir').onclick = () => salir();
  window.onhashchange = navegar;
  navegar();
  actualizacionAutomatica();
  if (db.modo === 'supabase') vigilarInactividad(() => salir(SIN_USO));
}

let vistaActual = null;
async function navegar() {
  const [ruta = 'inicio', ...params] = location.hash.replace(/^#\/?/, '').split('/');
  const r = RUTAS.find(x => x.ruta === ruta) || RUTAS[0];
  if (!r.roles.includes(db.usuario.rol)) { location.hash = '#/inicio'; return; }
  const actual = r.ruta === 'paciente' ? 'pacientes' : r.ruta;
  document.querySelectorAll('.lateral nav a').forEach(a => {
    // En celular, las secciones que no están en la barra marcan "Más"
    const activo = a.dataset.ruta === actual || (a.dataset.ruta === 'mas' && !enBarra().includes(actual));
    a.classList.toggle('activo', activo);
    activo ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current');
  });
  const cont = document.getElementById('vista');
  cont.innerHTML = '<div class="cargando">Cargando…</div>';
  try {
    vistaActual?.destruir?.();
    avisarBorrador();
    const mod = await import(r.modulo);
    vistaActual = mod;
    await mod.render(cont, params.map(decodeURIComponent));
    document.title = `${r.titulo} · DentalCRM`;
    window.scrollTo(0, 0);
  } catch (e) {
    console.error(e);
    cont.innerHTML = `<div class="vacio"><p>Ocurrió un error: ${esc(mensajeError(e))}</p></div>`;
  }
}
export function recargarVista() { navegar(); }

// ---------- Actualización automática (como en ale-meses) ----------
// Con la app abierta, la pantalla se pone al día sola cuando otra persona cambia algo.
// Toda escritura pasa por la bitácora, así que basta revisar su último registro.
// No repinta mientras hay una ventana abierta o se está escribiendo: espera a que se pueda.
const CADA = 20000;
let firma = null, pendiente = false, revisando = false, temporizador = null;

async function leerFirma() {
  const { data, error } = await db.sb.from('bitacora').select('id, creado').order('creado', { ascending: false }).limit(1);
  if (error) throw error;
  return data[0] ? `${data[0].creado}|${data[0].id}` : '';
}

function ocupado() {
  if (document.getElementById('modal')) return true;
  const a = document.activeElement;
  if (a && a.closest?.('#vista') && (a.matches('input, textarea, select') || a.isContentEditable)) return true;
  return !!String(window.getSelection?.() || '').trim();
}

async function revisar() {
  if (revisando || document.hidden || !db.usuario || navigator.onLine === false) return;
  revisando = true;
  try {
    const nueva = await leerFirma();
    if (firma !== null && nueva !== firma) pendiente = true;
    firma = nueva;
    if (pendiente && !ocupado()) { pendiente = false; await repintar(); }
  } catch (e) { /* sin red o sesión vencida: se reintenta en la siguiente vuelta */ }
  finally { revisando = false; }
}

// Vuelve a pintar la pantalla actual sin "Cargando…" y sin mover lo que se está viendo
async function repintar() {
  const cont = document.getElementById('vista');
  if (!cont || !vistaActual) return;
  const y = window.scrollY;
  const desplazados = [...cont.querySelectorAll('*')].map((el, i) => [i, el.scrollLeft, el.scrollTop]).filter(([, l, t]) => l || t);
  const [, ...params] = location.hash.replace(/^#\/?/, '').split('/');
  try {
    vistaActual.destruir?.();
    await vistaActual.render(cont, params.map(decodeURIComponent));
  } catch (e) { console.error(e); return; }
  const todos = cont.querySelectorAll('*');
  for (const [i, l, t] of desplazados) if (todos[i]) { todos[i].scrollLeft = l; todos[i].scrollTop = t; }
  window.scrollTo(0, y);
}

export function actualizacionAutomatica() {
  if (db.modo !== 'supabase' || temporizador) return;
  // Lo que guarda esta persona ya se pinta solo: solo se toma la firma nueva
  db.onChange(() => { setTimeout(() => leerFirma().then(f => { firma = f; }).catch(() => {}), 1500); });
  temporizador = setInterval(revisar, CADA);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) revisar(); });
  window.addEventListener('online', revisar);
  // Si quedó algo pendiente por una ventana abierta, se pinta al cerrarla
  new MutationObserver(() => { if (pendiente && !ocupado()) { pendiente = false; repintar(); } })
    .observe(document.body, { childList: true });
  revisar();
}
export { puede };

iniciarNativo();
iniciar();

import { db, usarModoDemo, usarClinica } from '../db.js';
import { salir } from '../app.js';
import { cifrar, descifrar, estaCifrado } from '../cifrado.js';
import { mensajeError, esc, dinero, modal, formHtml, leerForm, toast, confirmar, fechaHora, fechaHoraHtml, chip, vacio, $ } from '../ui.js';
import { ROLES, OBJETOS, ACCIONES, etiqueta } from '../catalogos.js';
import { descargar } from '../nativo.js';
import { icono } from '../iconos.js';

// También las lista la pantalla "Más"; cada una abre en #/config/<id>
export const GRUPOS_CONFIG = [
  { titulo: 'Clínica', secciones: [['clinica', 'Datos de la clínica'], ['doctores', 'Doctores'], ['sillones', 'Sillones'], ['procedimientos', 'Procedimientos']] },
  { titulo: 'Equipo y datos', secciones: [['usuarios', 'Usuarios'], ['datos', 'Datos y conexión'], ['bitacora', 'Bitácora']] }
];
const SECCIONES = GRUPOS_CONFIG.flatMap(g => g.secciones);
let pestana = 'clinica';

// Definición de catálogos simples (CRUD genérico)
const CATALOGOS = {
  doctores: {
    titulo: 'Doctores', limite: 5,
    campos: [{ clave: 'nombre', etiqueta: 'Nombre', requerido: true, ancho: 'completo' }, { clave: 'especialidad', etiqueta: 'Especialidad' }, { clave: 'telefono', etiqueta: 'Teléfono', tipo: 'tel' }, { clave: 'cedula', etiqueta: 'Cédula profesional' }, { clave: 'color', etiqueta: 'Color en agenda', tipo: 'color', defecto: '#0d7377' }, { clave: 'activo', etiqueta: 'Activo', tipo: 'checkbox', defecto: true }],
    cols: (r) => [`<i class="punto" style="background:${esc(r.color)}"></i><b>${esc(r.nombre)}</b>`, esc(r.especialidad || ''), r.activo === false ? chip('Inactivo', 'rojo') : chip('Activo', 'verde')],
    enc: ['Nombre', 'Especialidad', 'Estado']
  },
  sillones: {
    titulo: 'Sillones', limite: 5,
    campos: [{ clave: 'nombre', etiqueta: 'Nombre', requerido: true }, { clave: 'activo', etiqueta: 'Activo', tipo: 'checkbox', defecto: true }],
    cols: (r) => [`<b>${esc(r.nombre)}</b>`, r.activo === false ? chip('Inactivo', 'rojo') : chip('Activo', 'verde')], enc: ['Nombre', 'Estado']
  },
  procedimientos: {
    titulo: 'Catálogo de procedimientos',
    campos: [{ clave: 'clave', etiqueta: 'Clave' }, { clave: 'nombre', etiqueta: 'Nombre', requerido: true }, { clave: 'precio', etiqueta: 'Precio (MXN)', tipo: 'number', requerido: true }, { clave: 'duracion_min', etiqueta: 'Duración (min)', tipo: 'number' }, { clave: 'categoria', etiqueta: 'Categoría' }, { clave: 'clave_sat', etiqueta: 'Clave SAT (CFDI)', placeholder: '85121800' }],
    cols: (r) => [esc(r.clave || ''), `<b>${esc(r.nombre)}</b>${r.categoria ? `<small class="bajo-movil">${esc(r.categoria)}</small>` : ''}`, esc(r.categoria || ''), dinero(r.precio)], clases: ['', '', 'ocultar-movil', 'num'], enc: ['Clave', 'Nombre', 'Categoría', 'Precio']
  },
  usuarios: {
    titulo: 'Usuarios',
    campos: [{ clave: 'nombre', etiqueta: 'Nombre', requerido: true }, { clave: 'rol', etiqueta: 'Rol', tipo: 'select', requerido: true, opciones: ROLES }, { clave: 'email', etiqueta: 'Correo (modo Supabase)', tipo: 'email' }, { clave: 'pin', etiqueta: 'PIN (modo demo)', tipo: 'password' }, { clave: 'doctor_id', etiqueta: 'Vincular a doctor', tipo: 'select', opciones: [] }],
    cols: (r) => [`<b>${esc(r.nombre)}</b>`, esc(etiqueta(ROLES, r.rol)), esc(r.email || '')], enc: ['Nombre', 'Rol', 'Correo']
  }
};

export async function render(el, [seccion] = []) {
  if (SECCIONES.some(([k]) => k === seccion)) pestana = seccion;
  el.innerHTML = `<div class="cabecera solo-escritorio"><h1>Configuración</h1></div>
    <div class="cabecera con-regreso solo-movil"><a class="btn-icono" href="#/mas" aria-label="Regresar a Más">${icono('regresa')}</a><h1>${SECCIONES.find(([k]) => k === pestana)[1]}</h1></div>
    <div class="pestanas solo-escritorio">${SECCIONES.map(([k, t]) => `<button data-tab="${k}" class="${k === pestana ? 'activo' : ''}">${t}</button>`).join('')}</div><div id="cfg"></div>`;
  el.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => { location.hash = `#/config/${b.dataset.tab}`; });
  const c = $('#cfg', el);
  const recargar = () => render(el);
  if (CATALOGOS[pestana]) return catalogo(c, pestana, recargar);
  await ({ clinica, datos, bitacora })[pestana](c, recargar);
}

async function catalogo(c, ent, recargar) {
  const def = CATALOGOS[ent];
  const regs = await db.list(ent);
  if (ent === 'usuarios') def.campos.find(f => f.clave === 'doctor_id').opciones = (await db.list('doctores')).map(d => ({ v: d.id, t: d.nombre }));
  c.innerHTML = `<div class="tarjeta"><div class="cabecera"><h2>${def.titulo}${def.limite ? ` <small>(${regs.length}/${def.limite})</small>` : ''}</h2><button class="btn primario" id="nuevo" ${def.limite && regs.length >= def.limite ? 'disabled title="Límite del plan alcanzado"' : ''}>+ Agregar</button></div>
    ${regs.length ? `<div class="tabla-wrap"><table><thead><tr>${def.enc.map((h, i) => `<th class="${def.clases?.[i] || ''}">${h}</th>`).join('')}</tr></thead><tbody>${regs.map(r => `<tr class="clic" tabindex="0" data-tecla data-id="${esc(r.id)}">${def.cols(r).map((v, i) => `<td class="${def.clases?.[i] || ''}">${v}</td>`).join('')}</tr>`).join('')}</tbody></table></div>` : vacio('Sin registros')}</div>`;
  // En modo Supabase, Usuarios también maneja la cuenta de acceso (correo y contraseña) en vez del PIN
  const conCuenta = ent === 'usuarios' && db.modo === 'supabase';
  const camposDe = (r) => !conCuenta ? def.campos : [
    ...def.campos.filter(f => f.clave !== 'pin').map(f => f.clave === 'email' ? { ...f, etiqueta: 'Correo para entrar', requerido: true } : f),
    ...(r ? [] : [{ clave: 'contrasena', etiqueta: 'Contraseña (mínimo 10)', tipo: 'password', requerido: true }])
  ];
  const editar = (r) => modal({
    titulo: r ? `Editar` : `Agregar`, cuerpo: formHtml(camposDe(r), r || {}),
    acciones: [...(r ? [{ texto: 'Eliminar', icono: 'borrar', soloIcono: true, onClick: async () => { if (await confirmar('¿Eliminar registro?')) { await db.remove(ent, r.id); recargar(); } } }] : []),
      ...(conCuenta && r?.email ? [{ texto: 'Cambiar contraseña', onClick: () => { cambiarContrasena(r); return true; } }] : []),
      ...(conCuenta && r?.cuenta_id && r.rol !== 'recepcion' && r.id !== db.usuario.id ? [{ texto: 'Quitar segundo paso', onClick: async () => {
        if (!(await confirmar(`Úsalo si ${r.nombre} perdió su teléfono. La próxima vez que entre configurará uno nuevo.`))) return;
        await cuentaAcceso({ usuario_id: r.id, quitar_segundo_paso: true }); toast('Segundo paso quitado');
      } }] : []),
      { texto: 'Cancelar' }, {
        texto: 'Guardar', clase: 'primario', onClick: async (m) => {
          const d = leerForm(m, camposDe(r));
          if (ent === 'usuarios' && r && !d.pin) delete d.pin;
          if (conCuenta) d.email = String(d.email).trim().toLowerCase();
          const contrasena = d.contrasena; delete d.contrasena;
          if (conCuenta && contrasena && contrasena.length < 10) throw new Error('La contraseña debe tener al menos 10 caracteres');
          const guardado = r ? await db.update(ent, r.id, d) : await db.create(ent, d);
          if (conCuenta && contrasena) {
            try { await cuentaAcceso({ usuario_id: guardado.id, password: contrasena }); }
            catch (e) { toast(`Se guardó el usuario, pero no su acceso: ${e.message}. Usa "Cambiar contraseña".`, 'error'); recargar(); return; }
          }
          toast(contrasena ? 'Usuario y acceso creados' : 'Guardado'); recargar();
        }
      }]
  });
  $('#nuevo', c).onclick = () => editar(null);
  c.querySelectorAll('[data-id]').forEach(tr => tr.onclick = () => editar(regs.find(r => r.id === tr.dataset.id)));
}

// Crea la cuenta de acceso o le pone contraseña nueva (función admin-usuarios en Supabase)
async function cuentaAcceso(body) {
  const { data, error } = await db.sb.functions.invoke('admin-usuarios', { body });
  if (error) {
    let msg = error.message;
    try { msg = (await error.context.json()).error || msg; } catch { }
    throw new Error(msg);
  }
  return data;
}

function cambiarContrasena(u) {
  setTimeout(() => modal({
    titulo: `Contraseña de ${u.nombre}`,
    cuerpo: `<p class="sutil" style="margin:0 0 12px">${esc(u.email)} · Si aún no tiene cuenta para entrar, se crea con esta contraseña.</p>` +
      formHtml([{ clave: 'p1', etiqueta: 'Contraseña nueva (mínimo 10)', tipo: 'password', requerido: true }, { clave: 'p2', etiqueta: 'Repítela', tipo: 'password', requerido: true }]),
    acciones: [{ texto: 'Cancelar' }, {
      texto: 'Guardar contraseña', clase: 'primario', onClick: async (m) => {
        const f = m.querySelector('form');
        if (f.p1.value.length < 10) throw new Error('Debe tener al menos 10 caracteres');
        if (f.p1.value !== f.p2.value) throw new Error('Las contraseñas no coinciden');
        const r = await cuentaAcceso({ usuario_id: u.id, password: f.p1.value });
        toast(r?.creada ? 'Cuenta creada' : 'Contraseña cambiada');
      }
    }]
  }), 0);
}

async function clinica(c) {
  const v = await db.getConfig('clinica', {});
  const campos = [
    { clave: 'nombre', etiqueta: 'Nombre de la clínica', requerido: true }, { clave: 'telefono', etiqueta: 'Teléfono' },
    { clave: 'direccion', etiqueta: 'Dirección', ancho: 'completo' }, { clave: 'rfc', etiqueta: 'RFC (facturación)' },
    { clave: 'cofepris', etiqueta: 'Aviso de funcionamiento / COFEPRIS' },
    { clave: 'hora_apertura', etiqueta: 'Hora de apertura', tipo: 'number' }, { clave: 'hora_cierre', etiqueta: 'Hora de cierre', tipo: 'number' },
    { clave: 'duracion_cita', etiqueta: 'Duración de cita por defecto (min)', tipo: 'number' },
    { clave: 'plantilla_recordatorio', etiqueta: 'Mensaje de recordatorio (WhatsApp). Variables: {paciente} {clinica} {fecha} {hora} {doctor} {motivo}', tipo: 'textarea', ancho: 'completo' }
  ];
  c.innerHTML = `<div class="tarjeta">${formHtml(campos, v)}<div style="margin-top:14px;text-align:right"><button class="btn primario" id="g">Guardar</button></div></div>`;
  $('#g', c).onclick = async () => {
    try { await db.setConfig('clinica', { ...v, ...leerForm(c, campos) }); toast('Configuración guardada'); } catch (e) { toast(mensajeError(e), 'error'); }
  };
}

// Pide una contraseña en una ventana. Resuelve null si se cancela.
function pedirContrasena({ titulo, texto, repetir, boton }) {
  return new Promise(res => modal({
    titulo, alCerrar: () => res(null),
    cuerpo: `<p class="sutil" style="margin:0 0 12px">${esc(texto)}</p>` + formHtml([{ clave: 'p1', etiqueta: `Contraseña del respaldo${repetir ? ' (mínimo 12)' : ''}`, tipo: 'password', requerido: true },
      ...(repetir ? [{ clave: 'p2', etiqueta: 'Repítela', tipo: 'password', requerido: true }] : [])]),
    acciones: [{ texto: 'Cancelar', onClick: () => res(null) }, {
      texto: boton, clase: 'primario', onClick: (m) => {
        const f = m.querySelector('form');
        if (repetir && f.p1.value.length < 12) throw new Error('Debe tener al menos 12 caracteres');
        if (repetir && f.p1.value !== f.p2.value) throw new Error('Las contraseñas no coinciden');
        res(f.p1.value);
      }
    }]
  }));
}

async function datos(c) {
  const local = db.modo === 'local';
  const ultimo = local ? null : await db.getConfig('ultimo_respaldo');
  c.innerHTML = `<div class="tarjeta"><h2>Base de datos</h2>
      <p class="sutil">Modo actual: <b>${local ? 'Demo (datos en este navegador)' : 'Base de la clínica'}</b>.${local ? ' No guardes aquí datos reales de pacientes.' : ''}</p>
      <div style="display:flex;justify-content:flex-end"><button class="btn" id="modo">${local ? 'Ir a la base de la clínica' : 'Ir al modo demo'}</button></div></div>
    <div class="tarjeta"><h2>Respaldo</h2><p class="sutil">Descarga todos los datos en un archivo cifrado con una contraseña que tú eliges. Guárdalo fuera de esta computadora. Sin esa contraseña nadie puede abrirlo, tampoco tú.${local ? '' : ` Último respaldo: <b>${ultimo ? esc(fechaHora(ultimo)) : 'ninguno'}</b>.`}</p>
    <div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn primario" id="exp">${icono('bajar')} Hacer respaldo</button>
    <label class="btn">${icono('subir')} Restaurar respaldo<input type="file" id="imp" accept=".json" hidden></label>${local ? '<button class="btn peligro" id="reset">Reiniciar demo</button>' : ''}</div></div>`;
  $('#modo', c).onclick = async () => {
    if (local) { usarClinica(); return location.reload(); }
    usarModoDemo(); salir();
  };
  $('#exp', c).onclick = async () => {
    const contrasena = await pedirContrasena({ titulo: 'Hacer respaldo', texto: 'Anótala en un lugar seguro: la vas a necesitar para restaurar.', repetir: true, boton: 'Descargar' });
    if (!contrasena) return;
    const boton = $('#exp', c); boton.disabled = true;
    try {
      await db.registrarExportacion('Respaldo completo');
      const archivo = await cifrar(await db.exportAll(), contrasena);
      await descargar(`dentalcrm_respaldo_${new Date().toISOString().slice(0, 10)}.json`, archivo, 'application/json');
      if (!local) await db.setConfig('ultimo_respaldo', new Date().toISOString());
      toast('Respaldo listo');
    } catch (err) { toast(mensajeError(err), 'error'); }
    finally { boton.disabled = false; }
  };
  $('#imp', c).onchange = async (e) => {
    const f = e.target.files[0]; e.target.value = ''; if (!f) return;
    try {
      let d; try { d = JSON.parse(await f.text()); } catch { throw new Error('Ese archivo no es un respaldo de DentalCRM'); }
      if (estaCifrado(d)) {
        const contrasena = await pedirContrasena({ titulo: 'Restaurar respaldo', texto: 'Escribe la contraseña con la que se hizo este respaldo.', boton: 'Abrir' });
        if (!contrasena) return;
        d = await descifrar(d, contrasena);
      }
      if (!Array.isArray(d?.pacientes) || Object.values(d).some(t => !Array.isArray(t))) throw new Error('Ese archivo no es un respaldo de DentalCRM');
      if (!(await confirmar(local ? 'Esto reemplaza todos los datos de este navegador. ¿Continuar?' : `El respaldo tiene ${d.pacientes.length} pacientes. Se agrega lo que falte; lo que ya existe no cambia. ¿Continuar?`))) return;
      toast('Restaurando… no cierres esta pantalla');
      const r = await db.importAll(d);
      const mal = Object.entries(r?.falla || {});
      if (mal.length) return toast(`Se agregaron ${r.agregados} registros, pero no entraron: ${mal.map(([t, n]) => `${n} de ${t}`).join(', ')}`, 'error');
      toast(r ? `Respaldo restaurado: ${r.agregados} registros agregados` : 'Respaldo restaurado');
      setTimeout(() => location.reload(), 1500);
    } catch (err) { toast(mensajeError(err), 'error'); }
  };
  $('#reset', c)?.addEventListener('click', async () => {
    if (!(await confirmar('Se borrarán todos los datos de este navegador y se cargarán los de ejemplo.'))) return;
    localStorage.removeItem('dentalcrm_v1'); sessionStorage.clear(); location.reload();
  });
}

async function bitacora(c) {
  const regs = await db.ultimos('bitacora', 200);
  c.innerHTML = `<div class="tarjeta"><h2>Bitácora (últimos 200)</h2>${regs.length ? `<div class="tabla-wrap"><table><thead><tr><th>Fecha</th><th>Usuario</th><th>Objeto</th><th>Acción</th><th>Detalle</th></tr></thead><tbody>
    ${regs.map(r => `<tr><td>${fechaHoraHtml(r.creado)}</td><td>${esc(r.usuario)}</td><td>${esc(OBJETOS[r.entidad] || r.entidad)}</td><td>${esc(ACCIONES[r.accion] || r.accion)}</td><td><small>${esc(r.accion === 'actualizar' ? Object.keys(r.cambios || {}).join(', ') : (r.cambios?.nombre || r.cambios?.titulo || r.cambios?.motivo || ''))}</small></td></tr>`).join('')}
    </tbody></table></div>` : vacio('Sin movimientos')}</div>`;
}

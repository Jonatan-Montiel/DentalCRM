// Utilerías de interfaz: escape, formatos, modales, toasts y formularios.
import { db } from './db.js';
import { icono } from './iconos.js';

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const $ = (sel, el = document) => el.querySelector(sel);
export const $$ = (sel, el = document) => [...el.querySelectorAll(sel)];

const mxn = new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' });
export const dinero = (n) => mxn.format(Number(n) || 0);
// '1990-04-12' sin hora es un día, no un instante: se lee al mediodía para que no se recorra por la zona horaria
const aFecha = (d) => new Date(/^\d{4}-\d{2}-\d{2}$/.test(d) ? d + 'T12:00' : d);
export const fecha = (d) => d ? aFecha(d).toLocaleDateString('es-MX', { day: '2-digit', month: 'short', year: 'numeric' }) : '';
export const fechaHora = (d) => d ? new Date(d).toLocaleString('es-MX', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : '';
export const hora = (d) => d ? new Date(d).toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' }) : '';
// En tablas: el renglón solo se puede partir entre la fecha y la hora
export const fechaHoraHtml = (d) => fechaHora(d).split(', ').map(x => `<span class="junto">${esc(x)}</span>`).join(', ');
export const isoDia = (d = new Date()) => { const x = new Date(d); x.setMinutes(x.getMinutes() - x.getTimezoneOffset()); return x.toISOString().slice(0, 10); };
export const localInput = (d) => { const x = new Date(d); x.setMinutes(x.getMinutes() - x.getTimezoneOffset()); return x.toISOString().slice(0, 16); };
export const edad = (fn) => { if (!fn) return ''; const d = aFecha(fn), h = new Date(); let a = h.getFullYear() - d.getFullYear(); if (h < new Date(h.getFullYear(), d.getMonth(), d.getDate())) a--; return a; };
// Errores de Supabase y de red en palabras claras
export const mensajeError = (e) => {
  const m = String(e?.message || e);
  if (/failed to fetch|load failed|networkerror|fetch failed/i.test(m)) return 'No hay conexión con la base de la clínica. Revisa tu internet; si los demás sitios abren, la base puede estar en pausa.';
  if (/invalid login credentials/i.test(m)) return 'Correo o contraseña incorrectos';
  if (/row-level security/i.test(m)) return 'Tu usuario no tiene permiso para hacer esto';
  return m;
};
// Texto blanco u oscuro según el color de fondo (el color de cada doctor es libre)
export const textoSobre = (hex) => {
  const [r, g, b] = (/^#[0-9a-f]{6}$/i.test(hex) ? hex : '#0d7377').match(/\w\w/g).map(x => { const v = parseInt(x, 16) / 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; });
  return .2126 * r + .7152 * g + .0722 * b > .183 ? '#10201f' : '#ffffff';
};
export const nombreCompleto = (p) => p ? `${p.nombre || ''} ${p.apellidos || ''}`.trim() : '—';

export function toast(msg, tipo = 'ok') {
  const t = document.createElement('div');
  t.className = `toast toast-${tipo}`; t.textContent = msg; t.setAttribute('role', tipo === 'error' ? 'alert' : 'status');
  document.body.appendChild(t);
  setTimeout(() => t.classList.add('show'), 10);
  setTimeout(() => { t.classList.remove('show'); setTimeout(() => t.remove(), 300); }, tipo === 'error' ? 5000 : 2500);
}

// alCerrar: se llama si la ventana se descarta con ✕, Escape, tocando fuera o con "atrás"
let descartar = null, focoPrevio = null;
export function modal({ titulo, cuerpo, acciones = [], ancho = '', alCerrar }) {
  const previo = document.getElementById('modal') ? focoPrevio : document.activeElement;
  cerrarModal();
  focoPrevio = previo; descartar = alCerrar;
  document.getElementById('app').inert = true; // el teclado y los lectores de pantalla se quedan en la ventana
  // Las dos últimas acciones cierran la ventana (Cancelar y Guardar); las demás van aparte, a la izquierda
  const botones = acciones.map((a, i) => `<button class="btn ${a.clase || ''}" data-acc="${i}"${a.soloIcono ? ` aria-label="${esc(a.texto)}" title="${esc(a.texto)}"` : ''}>${a.icono ? icono(a.icono) : ''}${a.soloIcono ? '' : esc(a.texto)}</button>`);
  const otras = Math.max(0, botones.length - 2);
  const fondo = document.createElement('div');
  fondo.className = 'modal-fondo'; fondo.id = 'modal';
  fondo.innerHTML = `<div class="modal ${ancho}" role="dialog" aria-modal="true" aria-labelledby="modal-titulo">
    <div class="modal-cab"><h3 id="modal-titulo">${esc(titulo)}</h3><button class="btn-icono" data-cerrar aria-label="Cerrar">${icono('cerrar')}</button></div>
    <div class="modal-cuerpo">${cuerpo}</div>
    <div class="modal-pie">${otras ? `<div class="pie-otras">${botones.slice(0, otras).join('')}</div>` : ''}${botones.length ? `<div class="pie-cierre">${botones.slice(otras).join('')}</div>` : ''}</div>
  </div>`;
  document.body.appendChild(fondo);
  fondo.addEventListener('click', async (e) => {
    if (e.target === fondo || e.target.closest('[data-cerrar]')) return descartarModal();
    const b = e.target.closest('[data-acc]');
    if (b) {
      const a = acciones[+b.dataset.acc];
      b.disabled = true;
      try { const r = await a.onClick?.(fondo); if (r !== false && fondo.isConnected) cerrarModal(); }
      catch (err) { toast(mensajeError(err), 'error'); }
      finally { b.disabled = false; }
    }
  });
  setTimeout(() => fondo.querySelector('input,select,textarea')?.focus(), 50);
  return fondo;
}
export function cerrarModal() {
  const m = document.getElementById('modal'); if (!m) return;
  m.remove(); descartar = null;
  document.getElementById('app').inert = false;
  if (focoPrevio?.isConnected) focoPrevio.focus({ preventScroll: true });
  focoPrevio = null;
}
export function descartarModal() {
  if (!document.getElementById('modal')) return false;
  const fn = descartar; cerrarModal(); fn?.(); return true;
}
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') return void descartarModal();
  // Filas, tarjetas y citas: Enter o espacio hacen lo mismo que tocarlas
  if ((e.key === 'Enter' || e.key === ' ') && e.target.matches?.('[data-tecla]')) { e.preventDefault(); e.target.click(); }
});

export function confirmar(texto) {
  return new Promise(res => modal({
    titulo: 'Confirmar', alCerrar: () => res(false), cuerpo: `<p>${esc(texto)}</p>`,
    acciones: [{ texto: 'Cancelar', onClick: () => res(false) }, { texto: 'Sí, continuar', clase: 'peligro', onClick: () => res(true) }]
  }));
}

// ---------- Formularios ----------
// campo: { clave, etiqueta, tipo: text|number|date|datetime|select|textarea|tel|email|checkbox, opciones:[{v,t}]|string[], requerido, ancho:'completo' }
export function campoHtml(c, valor) {
  const id = `f_${c.clave}`;
  const req = c.requerido ? 'required' : '';
  const v = valor ?? c.defecto ?? '';
  let input;
  const ops = (c.opciones || []).map(o => typeof o === 'string' ? { v: o, t: o } : o);
  switch (c.tipo) {
    case 'select': {
      // Obligatorio y sin valor: hay que elegir, no se toma el primero de la lista
      const hay = ops.some(o => String(o.v) === String(v));
      input = `<select id="${id}" name="${c.clave}" ${req}>${!c.requerido ? '<option value="">—</option>' : hay ? '' : '<option value="" selected disabled>Elige…</option>'}${ops.map(o => `<option value="${esc(o.v)}" ${String(o.v) === String(v) ? 'selected' : ''}>${esc(o.t)}</option>`).join('')}</select>`; break;
    }
    case 'textarea':
      input = `<textarea id="${id}" name="${c.clave}" rows="${c.filas || 3}" ${req}>${esc(v)}</textarea>`; break;
    case 'checkbox':
      return `<label class="campo campo-check ${c.ancho || ''}"><input type="checkbox" name="${c.clave}" ${v ? 'checked' : ''}> ${esc(c.etiqueta)}</label>`;
    case 'datetime':
      input = `<input id="${id}" type="datetime-local" name="${c.clave}" value="${v ? localInput(v) : ''}" ${req}>`; break;
    default:
      input = `<input id="${id}" type="${c.tipo || 'text'}" name="${c.clave}" value="${esc(v)}" ${c.tipo === 'number' ? 'step="any"' : ''} ${req} ${c.placeholder ? `placeholder="${esc(c.placeholder)}"` : ''}>`;
  }
  return `<div class="campo ${c.ancho || ''}"><label for="${id}">${esc(c.etiqueta)}${c.requerido ? ' *' : ''}</label>${input}</div>`;
}

document.addEventListener('submit', (e) => e.preventDefault()); // los formularios se guardan con sus botones, nunca recargan
export function formHtml(campos, valores = {}) {
  return `<form class="form-grid">${campos.map(c => campoHtml(c, valores[c.clave])).join('')}</form>`;
}

export function leerForm(raiz, campos) {
  const form = raiz.querySelector('form');
  const out = {};
  for (const c of campos) {
    const el = form.elements[c.clave]; if (!el) continue;
    let v = c.tipo === 'checkbox' ? el.checked : el.value;
    if (c.tipo === 'number') v = v === '' ? null : Number(v);
    if (c.tipo === 'datetime') v = v ? new Date(v).toISOString() : null;
    if (c.requerido && (v === '' || v === null)) el.focus(); // lleva al campo que falta
    if (c.requerido && (v === '' || v === null)) throw new Error(`El campo "${c.etiqueta}" es obligatorio`);
    out[c.clave] = v;
  }
  return out;
}

export function vacio(texto, accion = '') {
  return `<div class="vacio"><div class="vacio-ico">🦷</div><p>${esc(texto)}</p>${accion}</div>`;
}

export function chip(texto, color = '') { return `<span class="chip ${color}">${esc(texto)}</span>`; }

export function puede(...roles) { return roles.includes(db.usuario?.rol); }

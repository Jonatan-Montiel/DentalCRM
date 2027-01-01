// Pantalla "Más" (celular): lo que no cabe en la barra inferior, configuración y cuenta.
import { db } from '../db.js';
import { esc, $ } from '../ui.js';
import { ROLES, etiqueta } from '../catalogos.js';
import { icono } from '../iconos.js';
import { salir, rutasFueraDeBarra, puedeVer } from '../app.js';
import { GRUPOS_CONFIG } from './config.js';

const fila = (href, ico, titulo) => `<a class="fila" href="${href}">${icono(ico)}<span>${esc(titulo)}</span>${icono('sigue')}</a>`;
const grupo = (titulo, filas) => `<section class="grupo"><h2>${esc(titulo)}</h2><div class="grupo-filas">${filas}</div></section>`;

export async function render(el) {
  const secciones = rutasFueraDeBarra().filter(r => r.ruta !== 'config');
  el.innerHTML = `<div class="cabecera"><h1>Más</h1></div>
    ${secciones.length ? grupo('Secciones', secciones.map(r => fila(`#/${r.ruta}`, r.ruta, r.titulo)).join('')) : ''}
    ${puedeVer('config') ? GRUPOS_CONFIG.map(g => grupo(g.titulo, g.secciones.map(([id, t]) => fila(`#/config/${id}`, id, t)).join(''))).join('') : ''}
    ${grupo('Tu cuenta', `<div class="fila quieta">${icono('doctores')}<span>${esc(db.usuario.nombre)}<small>${esc(etiqueta(ROLES, db.usuario.rol))} · ${db.modo === 'local' ? 'Modo demo' : 'Conectado'}</small></span></div>
      <button class="fila" id="salirMas">${icono('salir')}<span>Cerrar sesión</span></button>`)}`;
  $('#salirMas', el).onclick = () => salir();
}

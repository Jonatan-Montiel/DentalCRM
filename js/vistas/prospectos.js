import { db } from '../db.js';
import { esc, isoDia, chip, toast, mensajeError, $ } from '../ui.js';
import { ETAPAS_PROSPECTO } from '../catalogos.js';
import { catalogos, editarProspecto, convertirProspecto, editarCita, linkWhatsApp } from './comun.js';
import { icono } from '../iconos.js';
import { kanban } from './kanban.js';

export async function render(el) {
  const cat = await catalogos();
  const prospectos = await db.list('prospectos');
  const hoy = isoDia();
  el.innerHTML = `
    <div class="cabecera"><div><h1>Prospectos</h1><small>Personas interesadas que aún no son pacientes</small></div>
      <div class="acciones"><button class="btn primario" id="nuevo">+ Prospecto</button></div></div>
    <div id="tablero"></div>`;
  const recargar = () => render(el);

  kanban($('#tablero', el), {
    etapas: ETAPAS_PROSPECTO,
    registros: prospectos,
    tarjeta: (p) => `<b>${esc(p.nombre)}</b><small>${esc(p.interes || 'Sin especificar')}</small>
      <div style="display:flex;gap:4px;flex-wrap:wrap;margin-top:6px">${p.origen ? chip(p.origen) : ''}${p.doctor_id ? chip(cat.D[p.doctor_id]?.nombre?.split(' ').slice(0, 2).join(' ') || '', 'azul') : ''}${p.proximo_contacto && p.proximo_contacto <= hoy && !['convertido', 'perdido'].includes(p.etapa) ? chip('Contactar hoy', 'naranja') : ''}</div>
      <div style="display:flex;gap:6px;margin-top:8px">${p.telefono ? `<a class="btn chico verde" target="_blank" href="${linkWhatsApp(p.telefono, `Hola ${p.nombre.split(' ')[0]}, te escribimos de la clínica dental.`)}" aria-label="Escribir por WhatsApp a ${esc(p.nombre)}">${icono('mensaje')}</a>` : ''}
      ${p.paciente_id ? `<a class="btn chico" href="#/paciente/${encodeURIComponent(p.paciente_id)}">Ver paciente</a>` : `<button class="btn chico" data-conv="${esc(p.id)}">Convertir</button>`}</div>`,
    alMover: async (p, etapa) => {
      if (etapa === 'cita_agendada') {
        // Solo avanza si la cita se guarda; si se cancela, el prospecto se queda como estaba
        const d = new Date(); d.setDate(d.getDate() + 1); d.setHours(10, 0, 0, 0);
        const cita = await editarCita(null, { paciente_id: p.paciente_id || 'prospecto', inicio: d.toISOString(), doctor_id: p.doctor_id, motivo: p.interes }, p.paciente_id ? null : p);
        if (cita) await db.update('prospectos', p.id, { etapa });
      } else if (etapa === 'convertido' && !p.paciente_id) await convertirProspecto(p);
      else await db.update('prospectos', p.id, { etapa });
      recargar();
    },
    alAbrir: async (p) => { if (await editarProspecto(p)) recargar(); }
  });

  el.querySelectorAll('[data-conv]').forEach(b => b.onclick = async (e) => {
    e.stopPropagation();
    b.disabled = true;
    let p;
    try { p = await convertirProspecto(prospectos.find(x => x.id === b.dataset.conv)); }
    catch (err) { b.disabled = false; return toast(mensajeError(err), 'error'); }
    location.hash = `#/paciente/${p.id}`;
  });
  $('#nuevo', el).onclick = async () => { if (await editarProspecto()) recargar(); };
}

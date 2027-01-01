// Reglas de negocio del CRM (equivalente a los triggers de objeto en Groovy).
// Se mantienen en código: cada regla nueva o integración se agrega aquí.
//
// Estructura:  REGLAS[entidad][evento] = [ async (registro, anterior, ctx) => { ... } ]
// Eventos:     beforeInsert, afterInsert, beforeUpdate, afterUpdate, beforeDelete, afterDelete
// En before*   se puede modificar `registro` o lanzar `new ErrorValidacion('mensaje')` para bloquear.
import { db } from './db.js';

export class ErrorValidacion extends Error {}

const abierto = (p) => !['convertido', 'perdido'].includes(p.etapa);

// Bloquea citas fuera del horario de la clínica (al crear o al cambiar la hora)
async function dentroDeHorario(registro, anterior) {
  if (anterior && +new Date(anterior.inicio) === +new Date(registro.inicio)) return;
  const clinica = await db.getConfig('clinica', {});
  const h = new Date(registro.inicio).getHours();
  if (h < (clinica?.hora_apertura ?? 8) || h >= (clinica?.hora_cierre ?? 20)) {
    throw new ErrorValidacion('La cita está fuera del horario de la clínica');
  }
}

// Los pagos no se eliminan: se cancelan con motivo y dejan de contar
export const vigentes = (pagos) => pagos.filter(p => !p.cancelado);

// Un tratamiento está liquidado cuando sus pagos cubren el total
async function estaLiquidado(t) {
  const pagado = vigentes(await db.list('pagos', { tratamiento_id: t.id })).reduce((s, p) => s + Number(p.monto || 0), 0);
  return pagado > 0 && pagado >= Number(t.total || 0);
}
async function revisarLiquidado(registro, anterior) {
  for (const id of new Set([registro?.tratamiento_id, anterior?.tratamiento_id])) {
    const t = id && await db.get('tratamientos', id);
    if (!t) continue;
    const liquidado = await estaLiquidado(t);
    if (liquidado !== !!t.liquidado) await db.update('tratamientos', id, { liquidado }, { sinTriggers: true });
  }
}

export const puedeCorregir = (nota) => nota.autor_id ? nota.autor_id === db.usuario?.id : db.usuario?.rol === 'admin';

const REGLAS = {
  citas: { beforeInsert: [dentroDeHorario], beforeUpdate: [dentroDeHorario] },

  pacientes: {
    beforeDelete: [
      // El expediente se conserva: solo se elimina a quien no tiene nada registrado
      async (registro) => {
        const con = [];
        for (const [e, t] of [['citas', 'citas'], ['tratamientos', 'tratamientos'], ['pagos', 'pagos'], ['notas_clinicas', 'notas clínicas'], ['odontogramas', 'odontograma']]) {
          if ((await db.list(e, { paciente_id: registro.id })).length) con.push(t);
        }
        if (con.length) throw new ErrorValidacion(`No se puede eliminar: el paciente tiene ${con.join(', ')}. Su expediente se debe conservar.`);
      }
    ]
  },

  tratamientos: {
    beforeUpdate: [async (registro) => { registro.liquidado = await estaLiquidado(registro); }]
  },

  prospectos: {
    beforeInsert: [
      // Asignación round-robin: el doctor activo con menos prospectos abiertos
      async (registro) => {
        if (registro.doctor_id) return;
        const doctores = (await db.list('doctores')).filter(d => d.activo !== false);
        const abiertos = (await db.list('prospectos')).filter(abierto);
        const carga = (id) => abiertos.filter(p => p.doctor_id === id).length;
        doctores.sort((a, b) => carga(a.id) - carga(b.id));
        if (doctores[0]) registro.doctor_id = doctores[0].id;
      }
    ]
  },

  // Quién escribió la nota: solo esa persona la corrige (la base también lo exige)
  notas_clinicas: {
    beforeInsert: [async (registro) => { registro.autor_id = db.usuario?.id; }],
    beforeUpdate: [async (registro, anterior) => { if (!puedeCorregir(anterior)) throw new ErrorValidacion('Solo quien escribió la nota puede corregirla. Agrega una nota nueva.'); }]
  },

  pagos: { afterInsert: [revisarLiquidado], afterUpdate: [revisarLiquidado], afterDelete: [revisarLiquidado] }
};

export async function runTriggers(entidad, evento, registro, anterior) {
  const reglas = REGLAS[entidad]?.[evento] || [];
  const rec = registro ? { ...registro } : registro;
  for (const regla of reglas) {
    try {
      await regla(rec, anterior);
    } catch (e) {
      if (e instanceof ErrorValidacion || evento.startsWith('before')) throw e;
      console.error(`Regla ${entidad}.${evento}:`, e); // after*: no revierte el guardado
    }
  }
  return rec;
}

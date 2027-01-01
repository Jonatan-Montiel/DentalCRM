// Capa de datos: misma interfaz para modo demo (navegador) y Supabase.
// Toda escritura pasa por las reglas de negocio (js/reglas.js) y la bitácora.
import { runTriggers } from './reglas.js';

export const ENTIDADES = [
  'pacientes', 'prospectos', 'citas', 'tratamientos', 'pagos',
  'notas_clinicas', 'antecedentes_medicos', 'odontogramas', 'doctores', 'sillones',
  'procedimientos', 'usuarios', 'bitacora', 'config'
];

// Versión mínima del esquema que necesita la app (version_esquema() en supabase/schema.sql)
const VERSION_BASE = 3;

const uid = () => (crypto.randomUUID ? crypto.randomUUID() :
  Date.now().toString(36) + Math.random().toString(36).slice(2));

// ---------- Adaptador local (localStorage) ----------
class LocalAdapter {
  constructor() { this.key = 'dentalcrm_v1'; this.data = this._load(); }
  _load() {
    try { return JSON.parse(localStorage.getItem(this.key)) || {}; } catch { return {}; }
  }
  _save() { try { localStorage.setItem(this.key, JSON.stringify(this.data)); } catch (e) { console.error(e); } }
  _t(e) { return (this.data[e] ||= []); }
  async list(e, filtro = {}) {
    return this._t(e).filter(r => Object.entries(filtro).every(([k, v]) => r[k] === v)).map(r => ({ ...r }));
  }
  async ultimos(e, n) { return (await this.list(e)).sort((a, b) => b.creado.localeCompare(a.creado)).slice(0, n); }
  async get(e, id) { const r = this._t(e).find(r => r.id === id); return r ? { ...r } : null; }
  async insert(e, rec) { this._t(e).push(rec); this._save(); return { ...rec }; }
  async update(e, id, rec) {
    const t = this._t(e); const i = t.findIndex(r => r.id === id);
    if (i < 0) throw new Error('Registro no encontrado');
    t[i] = { ...rec }; this._save(); return { ...rec };
  }
  async remove(e, id) { this.data[e] = this._t(e).filter(r => r.id !== id); this._save(); }
  async exportAll() { return JSON.parse(JSON.stringify(this.data)); }
  async importAll(d) { this.data = d; this._save(); }
  isEmpty() { return !this.data.config || !this.data.config.length; }
}

// ---------- Adaptador Supabase ----------
// PostgreSQL no acepta '' en fechas, números ni llaves foráneas: se convierten a null.
const limpiar = (rec) => Object.fromEntries(Object.entries(rec).map(([k, v]) => [k, v === '' ? null : v]));

class SupabaseAdapter {
  constructor(client) { this.sb = client; }
  isEmpty() { return false; }
  async list(e, filtro = {}) {
    // Supabase entrega un máximo de filas por consulta (1000 de fábrica): se pide por partes hasta tenerlas todas
    const out = []; let total = null;
    do {
      let q = this.sb.from(e).select('*', total === null ? { count: 'exact' } : {}).order('id').limit(1000);
      for (const [k, v] of Object.entries(filtro)) q = q.eq(k, v);
      if (out.length) q = q.gt('id', out.at(-1).id);
      const { data, count, error } = await q; if (error) throw error;
      total ??= count;
      if (!data.length) break;
      out.push(...data);
    } while (out.length < total);
    return out.sort((a, b) => String(a.creado || '').localeCompare(String(b.creado || '')));
  }
  async ultimos(e, n) {
    const { data, error } = await this.sb.from(e).select('*').order('creado', { ascending: false }).limit(n);
    if (error) throw error; return data;
  }
  async get(e, id) {
    const { data, error } = await this.sb.from(e).select('*').eq('id', id).maybeSingle();
    if (error) throw error; return data;
  }
  async insert(e, rec) {
    const { data, error } = await this.sb.from(e).insert(limpiar(rec)).select().single();
    if (error) throw error; return data;
  }
  async update(e, id, rec) {
    const { data, error } = await this.sb.from(e).update(limpiar(rec)).eq('id', id).select().single();
    if (error) throw error; return data;
  }
  async remove(e, id) {
    const { data, error } = await this.sb.from(e).delete().eq('id', id).select('id'); if (error) throw error;
    if (!data.length) throw new Error('Tu usuario no tiene permiso para eliminar este registro');
  }
  async exportAll() {
    const out = {}; for (const e of ENTIDADES) out[e] = await this.list(e); return out;
  }
  // Restaura un respaldo: agrega lo que falta y no cambia ni borra lo que ya existe.
  // La bitácora no se restaura (solo la escribe la base) y las cuentas de acceso se crean otra vez desde Usuarios.
  async importAll(d) {
    const falla = {}, autor = {}; let agregados = 0;
    const nueva = !(await this.ultimos('pacientes', 1)).length; // base recién creada: su catálogo inicial estorba
    if (nueva) for (const e of ['sillones', 'procedimientos', 'config']) {
      if (d[e]?.length) for (const r of await this.list(e)) await this.remove(e, r.id).catch(() => { });
    }
    const unico = { usuarios: 'email', antecedentes_medicos: 'paciente_id', odontogramas: 'paciente_id', config: 'clave' };
    // Primero los registros de los que dependen los demás
    for (const e of ['doctores', 'sillones', 'procedimientos', 'usuarios', 'pacientes', 'prospectos', 'citas', 'tratamientos', 'pagos', 'notas_clinicas', 'antecedentes_medicos', 'odontogramas', 'config']) {
      const hay = await this.list(e), k = unico[e];
      const ids = new Set(hay.map(r => r.id)), claves = new Set(k ? hay.map(r => r[k]) : []);
      // Un usuario que ya existe con otro id (por ejemplo, quien restaura) conserva el suyo: sus notas apuntan ahí
      if (e === 'usuarios') for (const r of d[e] || []) { const ya = r.email && hay.find(h => h.email === r.email); if (ya) autor[r.id] = ya.id; }
      const faltan = (d[e] || []).filter(r => !ids.has(r.id) && !(k && r[k] && claves.has(r[k])))
        .map(r => limpiar(e === 'usuarios' ? { ...r, cuenta_id: null } : e === 'notas_clinicas' ? { ...r, autor_id: autor[r.autor_id] || r.autor_id } : r));
      for (let i = 0; i < faltan.length; i += 200) {
        const grupo = faltan.slice(i, i + 200);
        if (!(await this.sb.from(e).insert(grupo)).error) { agregados += grupo.length; continue; }
        for (const r of grupo) { // uno no entró: de uno en uno para salvar los demás
          const { error } = await this.sb.from(e).insert(r);
          if (error) { console.error('Restaurar', e, error.message); falla[e] = (falla[e] || 0) + 1; } else agregados++;
        }
      }
    }
    return { agregados, falla };
  }
}

// ---------- Conexión ----------
// Proyecto Supabase de la clínica. La anon key es pública: la seguridad la da RLS.
export const CONEXION_FIJA = {
  url: 'https://adlzrqlaibsibuarpbwv.supabase.co',
  anonKey: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImFkbHpycWxhaWJzaWJ1YXJwYnd2Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTU5ODY3ODAsImV4cCI6MjExMTU2Mjc4MH0.mo0Q1vfI3hSHexiCP21_sWL1NwLZEg86wy1qnRmGu8g',
};
// La dirección no se puede cambiar desde la app ni desde el navegador: quien use este equipo siempre entra a la base de la clínica.
export function conexionActual() {
  if (localStorage.getItem('dentalcrm_demo') === '1') return null;
  return CONEXION_FIJA;
}
export function usarModoDemo() {
  localStorage.setItem('dentalcrm_demo', '1');
  sessionStorage.removeItem('dentalcrm_usuario');
}
export function usarClinica() {
  localStorage.removeItem('dentalcrm_demo');
  sessionStorage.removeItem('dentalcrm_usuario');
}

// ---------- Fachada ----------
export const db = {
  adapter: null,
  modo: 'local',
  usuario: null,
  listeners: new Set(),

  async init() {
    localStorage.removeItem('dentalcrm_conexion'); // versiones anteriores permitían guardar otra base aquí
    const cfg = conexionActual();
    if (cfg?.url && cfg?.anonKey) {
      const { createClient } = await import('./vendor/supabase.js');
      // La sesión dura lo que la pestaña, igual que el perfil. Antes quedaba en localStorage, que comparten
      // todas las páginas de github.io de la cuenta: se borra la que haya quedado ahí.
      Object.keys(localStorage).filter(k => /^sb-.*-auth-token/.test(k)).forEach(k => localStorage.removeItem(k));
      this.sb = createClient(cfg.url, cfg.anonKey, { auth: { storage: sessionStorage } });
      this.adapter = new SupabaseAdapter(this.sb);
      this.modo = 'supabase';
      this.origen = cfg.url;
    } else {
      this.adapter = new LocalAdapter();
      this.modo = 'local';
      this.origen = 'demo';
    }
  },

  // Evita usar la app con una base sin actualizar (permisos y tablas distintos)
  async revisarBase() {
    if (this.modo !== 'supabase') return;
    const { data, error } = await this.sb.rpc('version_esquema');
    if (error && error.code !== 'PGRST202') throw error;
    if (!(data >= VERSION_BASE)) throw new Error('La base de datos necesita una actualización antes de usar esta versión. Avisa al administrador.');
  },

  onChange(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); },
  _emit(evt) { this.listeners.forEach(fn => { try { fn(evt); } catch (e) { console.error(e); } }); },

  list(e, f) { return this.adapter.list(e, f); },
  get(e, id) { return this.adapter.get(e, id); },
  ultimos(e, n) { return this.adapter.ultimos(e, n); },

  async create(entidad, datos, { sinTriggers = false } = {}) {
    let rec = { id: uid(), creado: new Date().toISOString(), ...datos };
    if (!sinTriggers) rec = await runTriggers(entidad, 'beforeInsert', rec, null);
    const saved = await this.adapter.insert(entidad, rec);
    if (entidad !== 'bitacora') await this._log(entidad, saved.id, 'crear', saved);
    if (!sinTriggers) await runTriggers(entidad, 'afterInsert', saved, null);
    this._emit({ entidad, accion: 'crear', registro: saved });
    return saved;
  },

  async update(entidad, id, cambios, { sinTriggers = false } = {}) {
    const old = await this.adapter.get(entidad, id);
    let rec = { ...old, ...cambios, actualizado: new Date().toISOString() };
    if (!sinTriggers) rec = await runTriggers(entidad, 'beforeUpdate', rec, old);
    const saved = await this.adapter.update(entidad, id, rec);
    const diff = {};
    for (const k of Object.keys(saved)) {
      if (k !== 'actualizado' && JSON.stringify(saved[k]) !== JSON.stringify(old?.[k])) diff[k] = { de: old?.[k], a: saved[k] };
    }
    if (Object.keys(diff).length) await this._log(entidad, id, 'actualizar', diff);
    if (!sinTriggers) await runTriggers(entidad, 'afterUpdate', saved, old);
    this._emit({ entidad, accion: 'actualizar', registro: saved, anterior: old });
    return saved;
  },

  async remove(entidad, id) {
    const old = await this.adapter.get(entidad, id);
    await runTriggers(entidad, 'beforeDelete', old, old);
    await this.adapter.remove(entidad, id);
    await this._log(entidad, id, 'eliminar', old);
    await runTriggers(entidad, 'afterDelete', old, old);
    this._emit({ entidad, accion: 'eliminar', registro: old });
  },

  async _log(entidad, registro_id, accion, cambios) {
    // En Supabase la bitácora la escribe la base (registrar_bitacora en schema.sql)
    if (entidad === 'bitacora' || this.modo === 'supabase') return;
    try {
      await this.adapter.insert('bitacora', {
        id: uid(), creado: new Date().toISOString(), entidad, registro_id, accion,
        usuario: this.usuario?.nombre || 'sistema', cambios
      });
    } catch (e) { console.warn('Bitácora:', e.message); }
  },

  // Configuración (clave/valor)
  async getConfig(clave, def = null) {
    const rows = await this.adapter.list('config', { clave });
    return rows[0]?.valor ?? def;
  },
  async setConfig(clave, valor) {
    const rows = await this.adapter.list('config', { clave });
    if (rows[0]) await this.adapter.update('config', rows[0].id, { ...rows[0], valor });
    else await this.adapter.insert('config', { id: uid(), clave, valor });
    this._emit({ entidad: 'config', accion: 'actualizar', clave });
  },

  // Deja en la bitácora quién descargó datos. Si no se puede registrar, no se descarga.
  async registrarExportacion(que) {
    if (this.modo !== 'supabase') return this._log('exportacion', null, 'exportar', { nombre: que });
    const { error } = await this.sb.rpc('registrar_exportacion', { que }); if (error) throw error;
  },

  exportAll() { return this.adapter.exportAll(); },
  importAll(d) { return this.adapter.importAll(d); },
  uid
};

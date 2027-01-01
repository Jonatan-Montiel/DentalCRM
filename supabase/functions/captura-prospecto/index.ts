// Edge Function: recibe prospectos desde tu sitio web, landing page, Facebook Lead Ads (vía Zapier/Make/n8n), etc.
// Despliegue:  supabase functions deploy captura-prospecto --no-verify-jwt
// Uso:         POST https://TU-PROYECTO.supabase.co/functions/v1/captura-prospecto
//              { "nombre": "...", "telefono": "...", "email": "...", "origen": "Facebook", "interes": "Ortodoncia" }
// Obligatorio: define el secreto CAPTURA_TOKEN y envíalo en el header x-token. Sin él no se acepta nada.
// El token va en el servidor que envía (Zapier, Make, n8n o tu backend). Nunca en el JavaScript de una página: ahí cualquiera lo ve.
import { createClient } from 'npm:@supabase/supabase-js@2.121.0';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'content-type, x-token',
  'Access-Control-Allow-Methods': 'POST, OPTIONS'
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'Método no permitido' }, 405);

  const token = Deno.env.get('CAPTURA_TOKEN');
  if (!token || req.headers.get('x-token') !== token) return json({ error: 'No autorizado' }, 401);

  let d: Record<string, unknown>;
  try { d = await req.json(); } catch { return json({ error: 'JSON inválido' }, 400); }
  if (!d || typeof d !== 'object') return json({ error: 'JSON inválido' }, 400);
  const texto = (v: unknown, max: number) => String(v ?? '').trim().slice(0, max) || null;
  const interes = texto(d.interes, 200);

  const nombre = String(d.nombre ?? '').trim().slice(0, 120);
  const telefono = String(d.telefono ?? '').replace(/\D/g, '').slice(-10);
  if (!nombre || telefono.length < 10) return json({ error: 'nombre y telefono (10 dígitos) son obligatorios' }, 422);

  const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);

  // Evita duplicados: si ya existe un prospecto abierto con ese teléfono, solo agrega nota
  const { data: existente } = await sb.from('prospectos').select('id, notas')
    .eq('telefono', telefono).not('etapa', 'in', '(convertido,perdido)').maybeSingle();
  if (existente) {
    await sb.from('prospectos').update({ notas: `${existente.notas ?? ''}\n[${new Date().toISOString().slice(0, 10)}] Volvió a escribir: ${interes ?? ''}`.trim().slice(-4000) }).eq('id', existente.id);
    return json({ ok: true, id: existente.id, duplicado: true });
  }

  // Tope contra envíos masivos: una clínica no recibe tantos prospectos en una hora
  const { count, error: errTope } = await sb.from('prospectos').select('id', { count: 'exact', head: true })
    .gte('creado', new Date(Date.now() - 3600_000).toISOString());
  if (errTope || (count ?? 0) >= 30) return json({ error: 'Demasiados envíos, intenta más tarde' }, 429);

  // Asignación round-robin al doctor con menos prospectos abiertos
  const { data: doctores } = await sb.from('doctores').select('id').eq('activo', true);
  const { data: abiertos } = await sb.from('prospectos').select('doctor_id').not('etapa', 'in', '(convertido,perdido)');
  const carga = (id: string) => (abiertos ?? []).filter((p) => p.doctor_id === id).length;
  const doctor = (doctores ?? []).sort((a, b) => carga(a.id) - carga(b.id))[0];

  const { data, error } = await sb.from('prospectos').insert({
    nombre, telefono, email: texto(d.email, 200), origen: texto(d.origen, 60) ?? 'Sitio web',
    interes, notas: texto(d.mensaje, 2000), etapa: 'nuevo', doctor_id: doctor?.id ?? null
  }).select('id').single();
  if (error) return json({ error: 'No se pudo guardar' }, 500);
  return json({ ok: true, id: data.id });
});

// Edge Function: el administrador crea la cuenta de acceso de un usuario o le cambia la contraseña.
// La llave de servicio solo vive aquí, nunca en la app.
// Despliegue:  supabase functions deploy admin-usuarios   (con verificación de JWT)
// Uso (desde la app): POST { "email": "...", "password": "..." } con la sesión del administrador.
// Si la cuenta no existe la crea ya confirmada; si existe, le pone la contraseña nueva.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS'
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

// Compara el correo sin importar mayúsculas (igual que rol_actual()) y sin comodines de ilike
const exacto = (s: string) => s.replace(/[\\%_]/g, (m) => '\\' + m);

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'Método no permitido' }, 405);

  const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false, autoRefreshToken: false }
  });

  // 1) Quién llama: debe tener sesión y ser administrador en la tabla usuarios
  const jwt = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '');
  const { data: quien, error: errQuien } = await sb.auth.getUser(jwt);
  const correoQuien = quien?.user?.email?.toLowerCase();
  if (errQuien || !correoQuien) return json({ error: 'Inicia sesión de nuevo' }, 401);
  const { data: perfilQuien } = await sb.from('usuarios').select('rol').ilike('email', exacto(correoQuien)).maybeSingle();
  if (perfilQuien?.rol !== 'admin') return json({ error: 'Solo el administrador puede hacer esto' }, 403);

  // 2) Datos
  let d: Record<string, unknown>;
  try { d = await req.json(); } catch { return json({ error: 'Datos inválidos' }, 400); }
  const email = String(d.email ?? '').trim().toLowerCase();
  const password = String(d.password ?? '');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return json({ error: 'Correo inválido' }, 422);
  if (password.length < 8 || password.length > 72) return json({ error: 'La contraseña debe tener de 8 a 72 caracteres' }, 422);

  // Solo cuentas de personas dadas de alta en Configuración → Usuarios
  const { data: perfil } = await sb.from('usuarios').select('id, nombre').ilike('email', exacto(email)).maybeSingle();
  if (!perfil) return json({ error: 'Primero da de alta a la persona en Usuarios con ese correo' }, 404);

  // 3) Busca la cuenta (la clínica tiene pocas, basta revisar las páginas)
  let cuenta: { id: string } | undefined;
  for (let page = 1; page <= 20 && !cuenta; page++) {
    const { data, error } = await sb.auth.admin.listUsers({ page, perPage: 200 });
    if (error) return json({ error: 'No se pudo consultar las cuentas' }, 500);
    cuenta = data.users.find((u) => u.email?.toLowerCase() === email);
    if (data.users.length < 200) break;
  }

  const r = cuenta
    ? await sb.auth.admin.updateUserById(cuenta.id, { password, email_confirm: true })
    : await sb.auth.admin.createUser({ email, password, email_confirm: true });
  if (r.error) return json({ error: r.error.message }, 400);

  await sb.from('bitacora').insert({
    id: crypto.randomUUID(), entidad: 'usuarios', registro_id: perfil.id,
    accion: cuenta ? 'cambiar_contrasena' : 'crear_cuenta', usuario: correoQuien, cambios: { email }
  });
  return json({ ok: true, creada: !cuenta });
});

// Edge Function: el administrador crea la cuenta de acceso de un usuario, le cambia la contraseña
// o le quita el segundo paso (si perdió el teléfono).
// La llave de servicio solo vive aquí, nunca en la app.
// Despliegue:  supabase functions deploy admin-usuarios   (con verificación de JWT)
// Uso (desde la app), con la sesión del administrador:
//   POST { "usuario_id": "...", "password": "..." }            crea la cuenta o cambia la contraseña
//   POST { "usuario_id": "...", "quitar_segundo_paso": true }  la persona lo configura otra vez al entrar
import { createClient } from 'npm:@supabase/supabase-js@2.121.0';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS'
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
const auth = { persistSession: false, autoRefreshToken: false };

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'Método no permitido' }, 405);

  const url = Deno.env.get('SUPABASE_URL')!;
  const sb = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth });

  // 1) Quién llama: la base decide su rol, con las mismas reglas que protegen los datos
  const authorization = req.headers.get('authorization') ?? '';
  const { data: quien, error: errQuien } = await sb.auth.getUser(authorization.replace(/^Bearer\s+/i, ''));
  if (errQuien || !quien?.user) return json({ error: 'Inicia sesión de nuevo' }, 401);
  const suyo = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, { auth, global: { headers: { Authorization: authorization } } });
  const { data: rol } = await suyo.rpc('rol_actual');
  if (rol !== 'admin') return json({ error: 'Solo el administrador puede hacer esto' }, 403);

  // 2) Datos
  let d: Record<string, unknown>;
  try { d = await req.json(); } catch { return json({ error: 'Datos inválidos' }, 400); }
  if (!d || typeof d !== 'object') return json({ error: 'Datos inválidos' }, 400);

  // Solo personas dadas de alta en Configuración → Usuarios
  const { data: perfil } = await sb.from('usuarios').select('id, email, cuenta_id').eq('id', String(d.usuario_id ?? '')).maybeSingle();
  if (!perfil) return json({ error: 'Primero da de alta a la persona en Usuarios' }, 404);

  let accion: string;
  if (d.quitar_segundo_paso === true) {
    if (!perfil.cuenta_id) return json({ error: 'Esa persona aún no tiene cuenta' }, 404);
    if (perfil.cuenta_id === quien.user.id) return json({ error: 'No puedes quitarte tu propio segundo paso' }, 403);
    const { data, error } = await sb.auth.admin.mfa.listFactors({ userId: perfil.cuenta_id });
    if (error) return json({ error: 'No se pudo consultar la cuenta' }, 500);
    for (const f of data.factors) {
      const { error: e } = await sb.auth.admin.mfa.deleteFactor({ id: f.id, userId: perfil.cuenta_id });
      if (e) return json({ error: 'No se pudo quitar el segundo paso' }, 500);
    }
    accion = 'quitar_segundo_paso';
  } else {
    const email = String(perfil.email ?? '').trim().toLowerCase();
    const password = String(d.password ?? '');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return json({ error: 'Correo inválido' }, 422);
    if (password.length < 10 || password.length > 72) return json({ error: 'La contraseña debe tener de 10 a 72 caracteres' }, 422);

    if (perfil.cuenta_id) {
      const { error } = await sb.auth.admin.updateUserById(perfil.cuenta_id, { email, password, email_confirm: true });
      if (error) return json({ error: error.message }, 400);
      accion = 'cambiar_contrasena';
    } else {
      // Una cuenta con ese correo que no esté ligada a nadie la pudo crear cualquiera: no se reutiliza, se hace de nuevo
      let ajena: string | undefined;
      for (let page = 1; page <= 20 && !ajena; page++) {
        const { data, error } = await sb.auth.admin.listUsers({ page, perPage: 200 });
        if (error) return json({ error: 'No se pudo consultar las cuentas' }, 500);
        ajena = data.users.find((u) => u.email?.toLowerCase() === email)?.id;
        if (data.users.length < 200) break;
      }
      if (ajena) {
        const { data: ligada } = await sb.from('usuarios').select('id').eq('cuenta_id', ajena).maybeSingle();
        if (ligada) return json({ error: 'Ese correo ya lo usa otra persona' }, 409);
        const { error } = await sb.auth.admin.deleteUser(ajena);
        if (error) return json({ error: 'No se pudo preparar la cuenta' }, 500);
      }
      const { data, error } = await sb.auth.admin.createUser({ email, password, email_confirm: true });
      if (error) return json({ error: error.message }, 400);
      const { error: e } = await sb.from('usuarios').update({ cuenta_id: data.user.id }).eq('id', perfil.id);
      if (e) return json({ error: 'La cuenta se creó, pero no se pudo ligar. Inténtalo de nuevo.' }, 500);
      accion = 'crear_cuenta';
    }
  }

  await sb.from('bitacora').insert({
    id: crypto.randomUUID(), entidad: 'usuarios', registro_id: perfil.id,
    accion, usuario: quien.user.email, cambios: { email: perfil.email }
  });
  return json({ ok: true, creada: accion === 'crear_cuenta' });
});

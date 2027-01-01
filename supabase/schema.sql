-- =====================================================================
-- DentalCRM · Esquema para Supabase (PostgreSQL)
-- Ejecuta este archivo completo en: Supabase > SQL Editor > New query
-- Se puede volver a ejecutar sobre una base existente para actualizarla: no borra registros.
-- =====================================================================

-- ---------- Tablas ----------
create table if not exists doctores (
  id text primary key default gen_random_uuid()::text,
  creado timestamptz default now(), actualizado timestamptz,
  nombre text not null, especialidad text, telefono text, cedula text,
  color text default '#0d7377', activo boolean default true
);

create table if not exists sillones (
  id text primary key default gen_random_uuid()::text,
  creado timestamptz default now(), actualizado timestamptz,
  nombre text not null, activo boolean default true
);

create table if not exists procedimientos (
  id text primary key default gen_random_uuid()::text,
  creado timestamptz default now(), actualizado timestamptz,
  clave text, nombre text not null, precio numeric(12,2) not null default 0,
  duracion_min int, categoria text, clave_sat text
);

create table if not exists usuarios (
  id text primary key default gen_random_uuid()::text,
  creado timestamptz default now(), actualizado timestamptz,
  nombre text not null,
  rol text not null check (rol in ('admin','doctor','recepcion')),
  email text unique, pin text,
  doctor_id text references doctores(id) on delete set null
);

create table if not exists pacientes (
  id text primary key default gen_random_uuid()::text,
  creado timestamptz default now(), actualizado timestamptz,
  nombre text not null, apellidos text, fecha_nac date, sexo text,
  telefono text, email text, direccion text, tutor text, aseguradora text,
  origen text, alergias text, antecedentes text,
  prospecto_id text
);
create index if not exists pacientes_telefono_idx on pacientes (telefono);

create table if not exists prospectos (
  id text primary key default gen_random_uuid()::text,
  creado timestamptz default now(), actualizado timestamptz,
  nombre text not null, telefono text, email text, origen text, interes text,
  etapa text not null default 'nuevo' check (etapa in ('nuevo','contactado','cita_agendada','convertido','perdido')),
  doctor_id text references doctores(id) on delete set null,
  paciente_id text references pacientes(id) on delete set null,
  proximo_contacto date, notas text
);

create table if not exists citas (
  id text primary key default gen_random_uuid()::text,
  creado timestamptz default now(), actualizado timestamptz,
  paciente_id text references pacientes(id) on delete cascade,
  doctor_id text references doctores(id) on delete set null,
  sillon_id text references sillones(id) on delete set null,
  inicio timestamptz not null, fin timestamptz not null,
  motivo text, notas text,
  estado text not null default 'programada' check (estado in ('programada','confirmada','en_curso','completada','no_asistio','cancelada')),
  recordatorio_enviado timestamptz,
  check (fin > inicio)
);
create index if not exists citas_inicio_idx on citas (inicio);

-- Evita empalmes a nivel base de datos (además de la validación en la app)
create extension if not exists btree_gist;
alter table citas drop constraint if exists citas_sin_empalme_doctor;
alter table citas add constraint citas_sin_empalme_doctor exclude using gist
  (doctor_id with =, tstzrange(inicio, fin) with &&) where (estado not in ('cancelada','no_asistio'));
alter table citas drop constraint if exists citas_sin_empalme_sillon;
alter table citas add constraint citas_sin_empalme_sillon exclude using gist
  (sillon_id with =, tstzrange(inicio, fin) with &&) where (estado not in ('cancelada','no_asistio') and sillon_id is not null);

create table if not exists tratamientos (
  id text primary key default gen_random_uuid()::text,
  creado timestamptz default now(), actualizado timestamptz,
  paciente_id text references pacientes(id) on delete cascade,
  doctor_id text references doctores(id) on delete set null,
  titulo text not null,
  etapa text not null default 'presupuesto' check (etapa in ('presupuesto','aceptado','en_tratamiento','terminado','rechazado')),
  items jsonb not null default '[]'::jsonb,
  descuento numeric(12,2) default 0, total numeric(12,2) default 0,
  liquidado boolean default false, notas text
);

create table if not exists pagos (
  id text primary key default gen_random_uuid()::text,
  creado timestamptz default now(), actualizado timestamptz,
  paciente_id text references pacientes(id) on delete set null,
  tratamiento_id text references tratamientos(id) on delete set null,
  monto numeric(12,2) not null check (monto > 0), metodo text, fecha date not null default current_date,
  referencia text, facturado boolean default false, notas text
);

create table if not exists notas_clinicas (
  id text primary key default gen_random_uuid()::text,
  creado timestamptz default now(), actualizado timestamptz,
  paciente_id text references pacientes(id) on delete cascade,
  doctor_id text references doctores(id) on delete set null,
  fecha date not null default current_date,
  motivo text, subjetivo text, objetivo text, diagnostico text, plan text, ta text, fc text
);

-- Antecedentes médicos aparte de la ficha: recepción ve la ficha, pero no esto
create table if not exists antecedentes_medicos (
  id text primary key default gen_random_uuid()::text,
  creado timestamptz default now(), actualizado timestamptz,
  paciente_id text unique not null references pacientes(id) on delete cascade,
  texto text
);

create table if not exists odontogramas (
  id text primary key default gen_random_uuid()::text,
  creado timestamptz default now(), actualizado timestamptz,
  paciente_id text unique references pacientes(id) on delete cascade,
  tipo text default 'adulto', dientes jsonb not null default '{}'::jsonb
);

create table if not exists bitacora (
  id text primary key default gen_random_uuid()::text,
  creado timestamptz default now(),
  entidad text, registro_id text, accion text, usuario text, cambios jsonb
);
create index if not exists bitacora_registro_idx on bitacora (registro_id);

create table if not exists config (
  id text primary key default gen_random_uuid()::text,
  clave text unique not null, valor jsonb
);

-- Columnas agregadas después. Cada usuario queda ligado a su cuenta de acceso (auth.users), no solo a su correo.
-- Al agregar la columna se ligan una sola vez las cuentas confirmadas que ya existían: revisa antes que todas sean de la clínica.
do $$
begin
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'usuarios' and column_name = 'cuenta_id') then
    alter table usuarios add column cuenta_id uuid unique;
    update usuarios u set cuenta_id = c.id from auth.users c
      where lower(c.email) = lower(u.email) and c.email_confirmed_at is not null;
  end if;
end $$;
alter table pagos add column if not exists cancelado timestamptz;
alter table pagos add column if not exists cancelado_motivo text;
alter table pagos add column if not exists cancelado_por text;
alter table notas_clinicas add column if not exists autor_id text references usuarios(id) on delete set null;

-- Formato de los datos en JSON: listas y piezas bien formadas
alter table tratamientos drop constraint if exists items_validos;
alter table tratamientos add constraint items_validos check (jsonb_typeof(items) = 'array' and not jsonb_path_exists(items, '$[*] ? (@.type() != "object")'));
alter table odontogramas drop constraint if exists dientes_validos;
alter table odontogramas add constraint dientes_validos check (jsonb_typeof(dientes) = 'object' and not jsonb_path_exists(dientes, '$.* ? (@.type() != "object")'));

-- Un paciente con citas, tratamientos, pagos o expediente no se puede eliminar (NOM-004: conservar 5 años)
do $$
declare t text;
begin
  foreach t in array array['citas','tratamientos','pagos','notas_clinicas','odontogramas']
  loop
    execute format('alter table %I drop constraint if exists %I', t, t || '_paciente_id_fkey');
    execute format('alter table %I add constraint %I foreign key (paciente_id) references pacientes(id) on delete restrict', t, t || '_paciente_id_fkey');
  end loop;
end $$;

-- Bases anteriores: pasa los antecedentes de la ficha a su tabla y deja vacía la columna vieja
insert into antecedentes_medicos (paciente_id, texto)
  select id, antecedentes from pacientes where antecedentes is not null and antecedentes <> ''
  on conflict (paciente_id) do nothing;
update pacientes p set antecedentes = null
  where antecedentes is not null and (antecedentes = '' or exists (select 1 from antecedentes_medicos a where a.paciente_id = p.id and a.texto = p.antecedentes));
alter table pacientes drop constraint if exists antecedentes_en_su_tabla;
alter table pacientes add constraint antecedentes_en_su_tabla check (antecedentes is null);

-- ---------- Seguridad (Row Level Security) ----------
-- Rol del usuario autenticado, según la cuenta con la que entró.
-- Administradores y doctores solo tienen rol si ya pasaron el segundo paso (aal2).
create or replace function rol_actual() returns text
language sql stable security definer set search_path = public as $$
  select rol from usuarios
  where cuenta_id = (auth.jwt() ->> 'sub')::uuid
    and (rol = 'recepcion' or coalesce(auth.jwt() ->> 'aal', '') = 'aal2')
$$;
-- Lo que la app necesita saber al entrar, antes del segundo paso: solo el rol propio y si falta ese paso
create or replace function mi_acceso() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('rol', rol, 'falta_segundo_paso', rol <> 'recepcion' and coalesce(auth.jwt() ->> 'aal', '') <> 'aal2')
  from usuarios where cuenta_id = (auth.jwt() ->> 'sub')::uuid
$$;
-- Solo usuarios con sesión pueden ejecutarlas (las políticas necesitan la primera)
revoke execute on function rol_actual(), mi_acceso() from public, anon;
grant execute on function rol_actual(), mi_acceso() to authenticated;

do $$
declare t text;
begin
  foreach t in array array['doctores','sillones','procedimientos','usuarios','pacientes','prospectos','citas','tratamientos','pagos','notas_clinicas','antecedentes_medicos','odontogramas','bitacora','config']
  loop
    execute format('alter table %I enable row level security', t);
    execute format('revoke all on %I from anon', t); -- sin sesión no hay nada que consultar
    execute format('revoke truncate, references, trigger on %I from authenticated', t);
    execute format('drop policy if exists "lectura" on %I', t);
    execute format('drop policy if exists "escritura" on %I', t);
    execute format('drop policy if exists "alta" on %I', t);
    execute format('drop policy if exists "cambio" on %I', t);
    execute format('drop policy if exists "baja" on %I', t);
  end loop;
end $$;

-- Lectura: cualquier usuario con perfil. Expediente, antecedentes y odontograma: solo admin y doctores.
create policy "lectura" on usuarios for select to authenticated
  using (rol_actual() is not null);
do $$
declare t text;
begin
  foreach t in array array['doctores','sillones','procedimientos','pacientes','prospectos','citas','tratamientos','pagos','config']
  loop
    execute format('create policy "lectura" on %I for select to authenticated using (rol_actual() is not null)', t);
  end loop;
  foreach t in array array['prospectos','citas']
  loop
    execute format('create policy "escritura" on %I for all to authenticated using (rol_actual() is not null) with check (rol_actual() is not null)', t);
  end loop;
  -- Sin política de borrado: el expediente se corrige, no se elimina
  foreach t in array array['notas_clinicas','antecedentes_medicos','odontogramas']
  loop
    execute format('create policy "lectura" on %I for select to authenticated using (rol_actual() in (''admin'',''doctor''))', t);
    execute format('create policy "alta" on %I for insert to authenticated with check (rol_actual() in (''admin'',''doctor''))', t);
    execute format('create policy "cambio" on %I for update to authenticated using (rol_actual() in (''admin'',''doctor'')) with check (rol_actual() in (''admin'',''doctor''))', t);
  end loop;
end $$;
-- Pacientes: todos registran y editan; solo el administrador elimina
create policy "alta" on pacientes for insert to authenticated with check (rol_actual() is not null);
create policy "cambio" on pacientes for update to authenticated using (rol_actual() is not null) with check (rol_actual() is not null);
create policy "baja" on pacientes for delete to authenticated using (rol_actual() = 'admin');
-- Tratamientos: todos los registran; los que ya aceptó el paciente solo los elimina el administrador
create policy "alta" on tratamientos for insert to authenticated with check (rol_actual() is not null);
create policy "cambio" on tratamientos for update to authenticated using (rol_actual() is not null) with check (rol_actual() is not null);
create policy "baja" on tratamientos for delete to authenticated
  using (rol_actual() = 'admin' or (rol_actual() is not null and etapa in ('presupuesto','rechazado')));
-- Pagos: los registran administración y recepción. No se eliminan: se cancelan con motivo.
create policy "alta" on pagos for insert to authenticated with check (rol_actual() in ('admin','recepcion'));
create policy "cambio" on pagos for update to authenticated using (rol_actual() in ('admin','recepcion')) with check (rol_actual() in ('admin','recepcion'));
-- Bitácora: nadie la escribe desde la app (la llena el trigger de abajo). Recepción no ve los movimientos clínicos.
create policy "lectura" on bitacora for select to authenticated using (
  rol_actual() in ('admin','doctor')
  or (rol_actual() = 'recepcion'
      and entidad not in ('notas_clinicas','antecedentes_medicos','odontogramas')
      and not (entidad = 'pacientes' and coalesce(cambios ? 'antecedentes', false)))
);
-- Catálogos y usuarios: solo el administrador los modifica
create policy "escritura" on usuarios for all to authenticated using (rol_actual() = 'admin') with check (rol_actual() = 'admin');
drop policy if exists "escritura" on doctores;
create policy "escritura" on doctores for all to authenticated using (rol_actual() = 'admin') with check (rol_actual() = 'admin');
drop policy if exists "escritura" on sillones;
create policy "escritura" on sillones for all to authenticated using (rol_actual() = 'admin') with check (rol_actual() = 'admin');
drop policy if exists "escritura" on procedimientos;
create policy "escritura" on procedimientos for all to authenticated using (rol_actual() = 'admin') with check (rol_actual() = 'admin');
-- config: todos leen; solo admin escribe
drop policy if exists "escritura" on config;
create policy "escritura" on config for all to authenticated using (rol_actual() = 'admin') with check (rol_actual() = 'admin');

-- ---------- Reglas que la app no puede saltarse ----------
-- rol_actual() es null cuando escribe el sistema (SQL Editor o funciones con la llave de servicio): ahí no aplican.
create or replace function proteger_registro() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  r text := rol_actual();
  yo usuarios;
  n jsonb := to_jsonb(new);
  a jsonb := case when tg_op = 'UPDATE' then to_jsonb(old) end;
begin
  if octet_length(n::text) > 200000 then raise exception 'El registro es demasiado grande'; end if;
  -- Cambios que hace la propia base al eliminar un registro ligado (on delete set null)
  if r is null or pg_trigger_depth() > 1 then return new; end if;
  select * into yo from usuarios where cuenta_id = (auth.jwt() ->> 'sub')::uuid;
  -- La fecha de registro la pone la base (el administrador la conserva al restaurar un respaldo)
  if tg_op = 'UPDATE' then new.creado := old.creado; new.id := old.id;
  elsif r <> 'admin' then new.creado := now(); end if;

  if tg_table_name = 'pagos' then
    if tg_op = 'INSERT' then
      if r <> 'admin' then new.cancelado := null; new.cancelado_motivo := null; new.cancelado_por := null; end if;
    elsif old.cancelado is not null then
      raise exception 'El pago está cancelado y ya no se puede cambiar';
    else
      if r <> 'admin' and (n -> 'monto', n -> 'paciente_id', n -> 'metodo', n -> 'fecha') is distinct from (a -> 'monto', a -> 'paciente_id', a -> 'metodo', a -> 'fecha') then
        raise exception 'Para corregir un pago, cancélalo y regístralo de nuevo';
      end if;
      if new.cancelado is not null then
        if coalesce(trim(new.cancelado_motivo), '') = '' then raise exception 'Escribe el motivo de la cancelación'; end if;
        new.cancelado := now(); new.cancelado_por := yo.nombre;
      else new.cancelado_motivo := null; new.cancelado_por := null; end if;
    end if;
  elsif tg_table_name = 'tratamientos' and tg_op = 'UPDATE' then
    if r = 'recepcion' and old.etapa in ('aceptado','en_tratamiento','terminado') and (
      new.etapa in ('presupuesto','rechazado') or
      (n -> 'total', n -> 'descuento', n -> 'items', n -> 'paciente_id') is distinct from (a -> 'total', a -> 'descuento', a -> 'items', a -> 'paciente_id')) then
      raise exception 'El paciente ya aceptó este tratamiento: pide el cambio a un doctor o al administrador';
    end if;
  elsif tg_table_name = 'notas_clinicas' then
    if tg_op = 'INSERT' then
      if r <> 'admin' or new.autor_id is null then new.autor_id := yo.id; end if;
    else
      if old.autor_id is distinct from yo.id and not (old.autor_id is null and r = 'admin') then
        raise exception 'Solo quien escribió la nota puede corregirla. Agrega una nota nueva.';
      end if;
      new.autor_id := old.autor_id; new.paciente_id := old.paciente_id;
    end if;
  end if;
  return new;
end $$;
revoke execute on function proteger_registro() from public, anon, authenticated;
do $$
declare t text;
begin
  foreach t in array array['doctores','sillones','procedimientos','usuarios','pacientes','prospectos','citas','tratamientos','pagos','notas_clinicas','antecedentes_medicos','odontogramas']
  loop
    execute format('drop trigger if exists a_proteger on %I', t);
    execute format('create trigger a_proteger before insert or update on %I for each row execute function proteger_registro()', t);
  end loop;
end $$;

-- ---------- Bitácora automática ----------
-- La escribe la base, con el usuario de la sesión: la app no puede alterarla ni omitirla.
create or replace function registrar_bitacora() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  correo text := auth.jwt() ->> 'email';
  quien text := coalesce((select nombre from usuarios where cuenta_id = (auth.jwt() ->> 'sub')::uuid), correo, 'sistema');
  antes jsonb := case when tg_op <> 'INSERT' then to_jsonb(old) - 'pin' - 'antecedentes' end;
  ahora jsonb := case when tg_op <> 'DELETE' then to_jsonb(new) - 'pin' - 'antecedentes' end;
  detalle jsonb;
begin
  if tg_op = 'UPDATE' then
    select jsonb_object_agg(k, jsonb_build_object('de', antes -> k, 'a', ahora -> k)) into detalle
      from jsonb_object_keys(ahora) k where k <> 'actualizado' and antes -> k is distinct from ahora -> k;
    if detalle is null then return null; end if;
  else
    detalle := coalesce(ahora, antes);
  end if;
  insert into bitacora (entidad, registro_id, accion, usuario, cambios)
  values (tg_table_name, coalesce(ahora, antes) ->> 'id',
    case tg_op when 'INSERT' then 'crear' when 'UPDATE' then 'actualizar' else 'eliminar' end, quien, detalle);
  return null;
end $$;
revoke execute on function registrar_bitacora() from public, anon, authenticated;
do $$
declare t text;
begin
  foreach t in array array['doctores','sillones','procedimientos','usuarios','pacientes','prospectos','citas','tratamientos','pagos','notas_clinicas','antecedentes_medicos','odontogramas','config']
  loop
    execute format('drop trigger if exists bitacora_auto on %I', t);
    execute format('create trigger bitacora_auto after insert or update or delete on %I for each row execute function registrar_bitacora()', t);
  end loop;
end $$;

-- La app avisa cuando alguien descarga un archivo con datos, para que quede en la bitácora
create or replace function registrar_exportacion(que text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if rol_actual() is null then raise exception 'Sin permiso'; end if;
  insert into bitacora (entidad, accion, usuario, cambios)
  values ('exportacion', 'exportar', (select nombre from usuarios where cuenta_id = (auth.jwt() ->> 'sub')::uuid), jsonb_build_object('nombre', left(que, 100)));
end $$;
revoke execute on function registrar_exportacion(text) from public, anon;
grant execute on function registrar_exportacion(text) to authenticated;

-- La app revisa esta versión al entrar: si la base es anterior, avisa en vez de funcionar a medias.
-- Súbela junto con VERSION_BASE en js/db.js cuando un cambio del esquema sea obligatorio.
create or replace function version_esquema() returns int language sql immutable set search_path = public as $$ select 3 $$;
revoke execute on function version_esquema() from public, anon;
grant execute on function version_esquema() to authenticated;

-- Límite del plan: 5 doctores y 5 sillones
create or replace function limite_registros() returns trigger language plpgsql set search_path = public as $$
begin
  if (select count(*) from (select 1 from doctores where TG_TABLE_NAME = 'doctores' union all select 1 from sillones where TG_TABLE_NAME = 'sillones') x) >= 5 then
    raise exception 'Límite de 5 % alcanzado', TG_TABLE_NAME;
  end if;
  return new;
end $$;
drop trigger if exists limite_doctores on doctores;
create trigger limite_doctores before insert on doctores for each row execute function limite_registros();
drop trigger if exists limite_sillones on sillones;
create trigger limite_sillones before insert on sillones for each row execute function limite_registros();

-- ---------- Primer usuario administrador ----------
-- 1) Crea el usuario en Authentication > Users (correo + contraseña)
-- 2) Quita los guiones, cambia el correo y ejecuta solo estas líneas (ligan el perfil con esa cuenta):
-- insert into usuarios (nombre, rol, email, cuenta_id)
-- select 'Administrador', 'admin', lower(email), id from auth.users where email = 'tu_correo@ejemplo.com'
-- on conflict (email) do update set cuenta_id = excluded.cuenta_id;

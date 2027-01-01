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
-- Rol del usuario autenticado, según su correo en la tabla usuarios
create or replace function rol_actual() returns text
language sql stable security definer set search_path = public as $$
  select rol from usuarios where lower(email) = lower(auth.jwt() ->> 'email') limit 1
$$;
-- Solo usuarios con sesión pueden ejecutarla (las políticas la necesitan)
revoke execute on function rol_actual() from public, anon;
grant execute on function rol_actual() to authenticated;

do $$
declare t text;
begin
  foreach t in array array['doctores','sillones','procedimientos','usuarios','pacientes','prospectos','citas','tratamientos','pagos','notas_clinicas','antecedentes_medicos','odontogramas','bitacora','config']
  loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists "lectura" on %I', t);
    execute format('drop policy if exists "escritura" on %I', t);
    execute format('drop policy if exists "alta" on %I', t);
    execute format('drop policy if exists "cambio" on %I', t);
    execute format('drop policy if exists "baja" on %I', t);
  end loop;
end $$;

-- Lectura: cualquier usuario con perfil. Expediente, antecedentes y odontograma: solo admin y doctores.
create policy "lectura" on usuarios for select to authenticated
  using (rol_actual() is not null or lower(email) = lower(auth.jwt() ->> 'email'));
do $$
declare t text;
begin
  foreach t in array array['doctores','sillones','procedimientos','pacientes','prospectos','citas','tratamientos','pagos','config']
  loop
    execute format('create policy "lectura" on %I for select to authenticated using (rol_actual() is not null)', t);
  end loop;
  foreach t in array array['prospectos','citas','tratamientos']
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
-- Pagos: los registran y modifican administración y recepción
create policy "escritura" on pagos for all to authenticated using (rol_actual() in ('admin','recepcion')) with check (rol_actual() in ('admin','recepcion'));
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

-- ---------- Bitácora automática ----------
-- La escribe la base, con el usuario de la sesión: la app no puede alterarla ni omitirla.
create or replace function registrar_bitacora() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  correo text := auth.jwt() ->> 'email';
  quien text := coalesce((select nombre from usuarios where lower(email) = lower(correo) limit 1), correo, 'sistema');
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
  foreach t in array array['doctores','sillones','procedimientos','usuarios','pacientes','prospectos','citas','tratamientos','pagos','notas_clinicas','antecedentes_medicos','odontogramas']
  loop
    execute format('drop trigger if exists bitacora_auto on %I', t);
    execute format('create trigger bitacora_auto after insert or update or delete on %I for each row execute function registrar_bitacora()', t);
  end loop;
end $$;

-- La app revisa esta versión al entrar: si la base es anterior, avisa en vez de funcionar a medias.
-- Súbela junto con VERSION_BASE en js/db.js cuando un cambio del esquema sea obligatorio.
create or replace function version_esquema() returns int language sql immutable set search_path = public as $$ select 2 $$;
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
-- 2) Quita los guiones, cambia el correo y ejecuta solo estas líneas:
-- insert into usuarios (nombre, rol, email)
-- values ('Administrador', 'admin', 'TU_CORREO@ejemplo.com')
-- on conflict (email) do nothing;

-- AgendaMax: reservas públicas seguras y consulta de disponibilidad.
-- Ejecutar una sola vez en Supabase > SQL Editor.

-- Crear el perfil público inicial de cada negocio sin publicarlo automáticamente.
insert into public.business_public_profiles
  (business_id, slug, display_name, category, currency_code, is_published)
select id, slug, name, category, currency_code, false
from public.businesses
on conflict (business_id) do nothing;

create or replace function public.agendamax_create_public_profile()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.business_public_profiles
    (business_id, slug, display_name, category, currency_code, is_published)
  values
    (new.id, new.slug, new.name, new.category, new.currency_code, false)
  on conflict (business_id) do nothing;
  return new;
end;
$$;

drop trigger if exists agendamax_business_public_profile on public.businesses;
create trigger agendamax_business_public_profile
after insert on public.businesses
for each row execute function public.agendamax_create_public_profile();

-- Valida una franja completa usando los horarios reales y las reservas existentes.
create or replace function public.agendamax_public_slot_available(
  p_business_id uuid,
  p_team_mode text,
  p_staff_id uuid,
  p_starts_at timestamptz,
  p_ends_at timestamptz
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_timezone text;
  v_local_start timestamp;
  v_local_end timestamp;
  v_day integer;
  v_special record;
  v_hours record;
  v_hours_id uuid;
begin
  if p_ends_at <= p_starts_at then return false; end if;

  select coalesce(timezone, 'America/Montevideo')
    into v_timezone
  from public.businesses where id = p_business_id;
  if v_timezone is null then return false; end if;

  v_local_start := p_starts_at at time zone v_timezone;
  v_local_end := p_ends_at at time zone v_timezone;
  v_day := extract(dow from v_local_start)::integer;

  select * into v_special
  from public.business_special_days
  where business_id = p_business_id
    and v_local_start::date between start_date and end_date
  order by created_at desc
  limit 1;

  if found then
    if v_special.is_closed then return false; end if;
    if v_local_start::time < v_special.open_time
       or v_local_end::time > v_special.close_time then
      return false;
    end if;
  end if;

  if p_team_mode = 'team' then
    if p_staff_id is null or not exists (
      select 1 from public.staff_members
      where id = p_staff_id and business_id = p_business_id and is_active = true
    ) then return false; end if;

    select * into v_hours
    from public.staff_working_hours
    where business_id = p_business_id
      and staff_id = p_staff_id
      and day_of_week = v_day;

    if not found or v_hours.is_closed
       or v_local_start::time < v_hours.open_time
       or v_local_end::time > v_hours.close_time then
      return false;
    end if;

    if exists (
      select 1 from public.staff_working_breaks b
      where b.business_id = p_business_id
        and b.staff_id = p_staff_id
        and b.day_of_week = v_day
        and v_local_start::time < b.end_time
        and v_local_end::time > b.start_time
    ) then return false; end if;

    if exists (
      select 1 from public.appointments a
      where a.business_id = p_business_id
        and a.status in ('pending','confirmed')
        and (a.staff_id = p_staff_id or a.staff_id is null)
        and a.starts_at < p_ends_at
        and a.ends_at > p_starts_at
    ) then return false; end if;
  else
    select * into v_hours
    from public.business_hours
    where business_id = p_business_id and day_of_week = v_day;

    if not found or v_hours.is_closed
       or v_local_start::time < v_hours.open_time
       or v_local_end::time > v_hours.close_time then
      return false;
    end if;

    select id into v_hours_id
    from public.business_hours
    where business_id = p_business_id and day_of_week = v_day;

    if exists (
      select 1 from public.business_hour_breaks b
      where b.business_hours_id = v_hours_id
        and v_local_start::time < b.end_time
        and v_local_end::time > b.start_time
    ) then return false; end if;

    if exists (
      select 1 from public.appointments a
      where a.business_id = p_business_id
        and a.status in ('pending','confirmed')
        and a.staff_id is null
        and a.starts_at < p_ends_at
        and a.ends_at > p_starts_at
    ) then return false; end if;
  end if;

  return true;
end;
$$;

-- Datos públicos mínimos del negocio, sus servicios y profesionales activos.
create or replace function public.agendamax_public_booking_profile(p_slug text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_result jsonb;
begin
  select jsonb_build_object(
    'business_id', b.id,
    'slug', p.slug,
    'display_name', p.display_name,
    'category', p.category,
    'description', p.description,
    'logo_url', p.logo_url,
    'public_phone', p.public_phone,
    'public_email', p.public_email,
    'currency_code', p.currency_code,
    'timezone', b.timezone,
    'team_mode', coalesce(settings.team_mode, 'solo'),
    'services', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', s.id, 'name', s.name, 'description', s.description,
        'duration_minutes', s.duration_minutes, 'price', s.price
      ) order by s.name)
      from public.services s
      where s.business_id = b.id and s.is_active = true
    ), '[]'::jsonb),
    'staff', case when coalesce(settings.team_mode, 'solo') = 'team' then coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', sm.id, 'full_name', sm.full_name, 'role_title', sm.role_title
      ) order by sm.display_order, sm.full_name)
      from public.staff_members sm
      where sm.business_id = b.id and sm.is_active = true
    ), '[]'::jsonb) else '[]'::jsonb end
  ) into v_result
  from public.business_public_profiles p
  join public.businesses b on b.id = p.business_id
  left join public.business_staff_settings settings on settings.business_id = b.id
  where p.slug = lower(trim(p_slug)) and p.is_published = true;

  return v_result;
end;
$$;

-- Devuelve horarios cada 15 minutos. Si no se elige profesional, muestra
-- los horarios que tenga al menos un integrante del equipo disponible.
create or replace function public.agendamax_public_booking_slots(
  p_slug text,
  p_service_id uuid,
  p_date date,
  p_staff_id uuid default null
)
returns table(slot_time text, staff_id uuid, staff_name text)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_business_id uuid;
  v_duration integer;
  v_mode text;
  v_timezone text;
  v_staff record;
  v_minute integer;
  v_start timestamptz;
  v_end timestamptz;
begin
  select b.id, s.duration_minutes, coalesce(settings.team_mode, 'solo'), coalesce(b.timezone, 'America/Montevideo')
    into v_business_id, v_duration, v_mode, v_timezone
  from public.business_public_profiles p
  join public.businesses b on b.id = p.business_id
  join public.services s on s.business_id = b.id and s.id = p_service_id and s.is_active = true
  left join public.business_staff_settings settings on settings.business_id = b.id
  where p.slug = lower(trim(p_slug)) and p.is_published = true;

  if v_business_id is null or p_date is null
     or p_date < (now() at time zone v_timezone)::date
     or p_date > (now() at time zone v_timezone)::date + 90 then
    return;
  end if;

  if v_mode = 'team' then
    for v_staff in
      select sm.id, sm.full_name
      from public.staff_members sm
      where sm.business_id = v_business_id and sm.is_active = true
        and (p_staff_id is null or sm.id = p_staff_id)
      order by sm.display_order, sm.full_name
    loop
      for v_minute in 0..95 loop
        v_start := (p_date::timestamp + make_interval(mins => v_minute * 15)) at time zone v_timezone;
        v_end := v_start + make_interval(mins => v_duration);
        if public.agendamax_public_slot_available(v_business_id, v_mode, v_staff.id, v_start, v_end) then
          slot_time := to_char((v_start at time zone v_timezone)::time, 'HH24:MI');
          staff_id := v_staff.id;
          staff_name := v_staff.full_name;
          return next;
        end if;
      end loop;
    end loop;
  else
    if p_staff_id is not null then return; end if;
    for v_minute in 0..95 loop
      v_start := (p_date::timestamp + make_interval(mins => v_minute * 15)) at time zone v_timezone;
      v_end := v_start + make_interval(mins => v_duration);
      if public.agendamax_public_slot_available(v_business_id, v_mode, null, v_start, v_end) then
        slot_time := to_char((v_start at time zone v_timezone)::time, 'HH24:MI');
        staff_id := null;
        staff_name := null;
        return next;
      end if;
    end loop;
  end if;
end;
$$;

-- Registra la solicitud pendiente y vuelve a validar bajo bloqueo para evitar
-- que dos clientes reserven simultáneamente el mismo horario.
create or replace function public.agendamax_create_public_booking(
  p_slug text,
  p_service_id uuid,
  p_date date,
  p_time text,
  p_staff_id uuid,
  p_customer_name text,
  p_customer_phone text,
  p_customer_email text default null,
  p_customer_note text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_business_id uuid;
  v_duration integer;
  v_mode text;
  v_timezone text;
  v_staff_id uuid;
  v_staff_name text;
  v_start timestamptz;
  v_end timestamptz;
  v_appointment_id uuid;
  v_staff record;
begin
  if length(trim(coalesce(p_customer_name,''))) < 2
     or length(trim(coalesce(p_customer_phone,''))) < 6
     or p_time !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then
    raise exception 'Revisá el nombre, el teléfono y el horario.';
  end if;

  select b.id, s.duration_minutes, coalesce(settings.team_mode, 'solo'), coalesce(b.timezone, 'America/Montevideo')
    into v_business_id, v_duration, v_mode, v_timezone
  from public.business_public_profiles p
  join public.businesses b on b.id = p.business_id
  join public.services s on s.business_id = b.id and s.id = p_service_id and s.is_active = true
  left join public.business_staff_settings settings on settings.business_id = b.id
  where p.slug = lower(trim(p_slug)) and p.is_published = true;

  if v_business_id is null then raise exception 'Este negocio no está disponible para reservas.'; end if;
  if p_date is null or p_date < (now() at time zone v_timezone)::date
     or p_date > (now() at time zone v_timezone)::date + 90 then
    raise exception 'La fecha seleccionada no es válida.';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(v_business_id::text, 0));
  v_start := ((p_date::text || ' ' || p_time)::timestamp) at time zone v_timezone;
  v_end := v_start + make_interval(mins => v_duration);

  if v_mode = 'team' then
    if p_staff_id is not null then
      select sm.id, sm.full_name into v_staff
      from public.staff_members sm
      where sm.id = p_staff_id and sm.business_id = v_business_id and sm.is_active = true;
      if not found then raise exception 'El profesional seleccionado ya no está disponible.'; end if;
      v_staff_id := v_staff.id;
      v_staff_name := v_staff.full_name;
      if not public.agendamax_public_slot_available(v_business_id, v_mode, v_staff_id, v_start, v_end) then
        raise exception 'Ese horario acaba de ocuparse. Elegí otro horario.';
      end if;
    else
      for v_staff in
        select sm.id, sm.full_name from public.staff_members sm
        where sm.business_id = v_business_id and sm.is_active = true
        order by sm.display_order, sm.full_name
      loop
        if public.agendamax_public_slot_available(v_business_id, v_mode, v_staff.id, v_start, v_end) then
          v_staff_id := v_staff.id;
          v_staff_name := v_staff.full_name;
          exit;
        end if;
      end loop;
      if v_staff_id is null then raise exception 'Ese horario acaba de ocuparse. Elegí otro horario.'; end if;
    end if;
  else
    v_staff_id := null;
    if not public.agendamax_public_slot_available(v_business_id, v_mode, null, v_start, v_end) then
      raise exception 'Ese horario ya no está disponible. Elegí otro horario.';
    end if;
  end if;

  insert into public.appointments (
    business_id, service_id, staff_id, customer_name, customer_phone,
    customer_email, starts_at, ends_at, status, customer_note
  ) values (
    v_business_id, p_service_id, v_staff_id, trim(p_customer_name),
    trim(p_customer_phone), nullif(trim(coalesce(p_customer_email,'')), ''),
    v_start, v_end, 'pending', nullif(trim(coalesce(p_customer_note,'')), '')
  ) returning id into v_appointment_id;

  return jsonb_build_object(
    'appointment_id', v_appointment_id,
    'status', 'pending',
    'staff_name', v_staff_name
  );
end;
$$;

revoke all on function public.agendamax_public_slot_available(uuid,text,uuid,timestamptz,timestamptz) from public, anon, authenticated;
revoke all on function public.agendamax_public_booking_profile(text) from public;
revoke all on function public.agendamax_public_booking_slots(text,uuid,date,uuid) from public;
revoke all on function public.agendamax_create_public_booking(text,uuid,date,text,uuid,text,text,text,text) from public;
revoke all on function public.agendamax_create_public_profile() from public, anon, authenticated;
grant execute on function public.agendamax_public_booking_profile(text) to anon, authenticated;
grant execute on function public.agendamax_public_booking_slots(text,uuid,date,uuid) to anon, authenticated;
grant execute on function public.agendamax_create_public_booking(text,uuid,date,text,uuid,text,text,text,text) to anon, authenticated;

-- Permisos de acceso al perfil público desde el panel y desde las funciones RPC.
grant select, insert, update on public.business_public_profiles to authenticated;
grant select on public.business_public_profiles to anon;

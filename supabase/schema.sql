-- AgendaMax: esquema inicial multi-negocio para Supabase.
-- Ejecutar en Supabase SQL Editor. No contiene claves ni credenciales.

create extension if not exists pgcrypto;

create table if not exists public.businesses (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid not null references auth.users(id) on delete restrict,
  name text not null,
  slug text not null unique,
  category text not null,
  contact_name text,
  email text not null,
  phone text,
  country_code text not null default 'UY',
  currency_code text not null default 'UYU' check (currency_code in ('UYU','USD','EUR')),
  timezone text not null default 'America/Montevideo',
  is_published boolean not null default false,
  plan_code text not null default 'monthly' check (plan_code in ('monthly','annual')),
  subscription_status text not null default 'trialing'
    check (subscription_status in ('trialing','active','past_due','canceled','suspended')),
  trial_started_at timestamptz not null default now(),
  trial_ends_at timestamptz not null default (now() + interval '10 days'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Perfil separado con los únicos datos que pueden mostrarse en la página pública.
create table if not exists public.business_public_profiles (
  business_id uuid primary key references public.businesses(id) on delete cascade,
  slug text not null unique,
  display_name text not null,
  category text not null,
  description text,
  logo_url text,
  public_phone text,
  public_email text,
  currency_code text not null default 'UYU' check (currency_code in ('UYU','USD','EUR')),
  is_published boolean not null default false,
  updated_at timestamptz not null default now()
);

create table if not exists public.business_members (
  business_id uuid not null references public.businesses(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null default 'owner' check (role in ('owner','manager','staff')),
  created_at timestamptz not null default now(),
  primary key (business_id, user_id)
);

create table if not exists public.services (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  name text not null,
  description text,
  duration_minutes integer not null check (duration_minutes > 0),
  price numeric(12,2) not null default 0 check (price >= 0),
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.appointments (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  service_id uuid not null references public.services(id) on delete restrict,
  customer_name text not null,
  customer_email text,
  customer_phone text not null,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  status text not null default 'pending'
    check (status in ('pending','confirmed','rejected','canceled','completed')),
  customer_note text,
  created_at timestamptz not null default now(),
  check (ends_at > starts_at),
  unique (id, business_id)
);

create index if not exists services_business_id_idx on public.services(business_id);
create index if not exists appointments_business_start_idx on public.appointments(business_id, starts_at);


-- Horarios semanales privados de cada negocio.
create table if not exists public.business_hours (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  day_of_week smallint not null check (day_of_week between 0 and 6),
  is_closed boolean not null default true,
  open_time time,
  close_time time,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (business_id, day_of_week),
  check (
    (is_closed = true and open_time is null and close_time is null)
    or
    (is_closed = false and open_time is not null and close_time is not null and close_time > open_time)
  )
);

create index if not exists business_hours_business_id_idx
on public.business_hours(business_id);

-- La cuenta propietaria se incorpora automáticamente como miembro del negocio.
create or replace function public.add_business_owner_membership()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.business_members (business_id, user_id, role)
  values (new.id, new.owner_user_id, 'owner')
  on conflict do nothing;
  return new;
end;
$$;

drop trigger if exists business_owner_membership on public.businesses;
create trigger business_owner_membership
after insert on public.businesses
for each row execute function public.add_business_owner_membership();

-- Funciones auxiliares para políticas RLS.
create or replace function public.is_business_member(target_business_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.business_members
    where business_id = target_business_id and user_id = auth.uid()
  );
$$;

create or replace function public.is_agendamax_superadmin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((auth.jwt() -> 'app_metadata' ->> 'role') = 'superadmin', false);
$$;

alter table public.businesses enable row level security;
alter table public.business_members enable row level security;
alter table public.business_public_profiles enable row level security;
alter table public.services enable row level security;
alter table public.appointments enable row level security;
alter table public.business_hours enable row level security;

-- Cada usuario ve solo negocios de los que es miembro. El superadmin puede ver todos.
drop policy if exists "business members read own business" on public.businesses;
create policy "business members read own business"
on public.businesses for select to authenticated
using (public.is_business_member(id) or public.is_agendamax_superadmin());

drop policy if exists "owners create business" on public.businesses;
create policy "owners create business"
on public.businesses for insert to authenticated
with check (owner_user_id = auth.uid());

drop policy if exists "business owners update own business" on public.businesses;
create policy "business owners update own business"
on public.businesses for update to authenticated
using (owner_user_id = auth.uid() or public.is_agendamax_superadmin())
with check (owner_user_id = auth.uid() or public.is_agendamax_superadmin());

drop policy if exists "members read own memberships" on public.business_members;
create policy "members read own memberships"
on public.business_members for select to authenticated
using (user_id = auth.uid() or public.is_business_member(business_id) or public.is_agendamax_superadmin());

drop policy if exists "members read own services" on public.services;
create policy "members read own services"
on public.services for select to authenticated
using (public.is_business_member(business_id) or public.is_agendamax_superadmin());

drop policy if exists "members manage own services" on public.services;
create policy "members manage own services"
on public.services for all to authenticated
using (public.is_business_member(business_id) or public.is_agendamax_superadmin())
with check (public.is_business_member(business_id) or public.is_agendamax_superadmin());


-- Los horarios solo pueden ser consultados y administrados por miembros del negocio.
drop policy if exists "members read own business hours" on public.business_hours;
create policy "members read own business hours"
on public.business_hours for select to authenticated
using (public.is_business_member(business_id) or public.is_agendamax_superadmin());

drop policy if exists "members manage own business hours" on public.business_hours;
create policy "members manage own business hours"
on public.business_hours for all to authenticated
using (public.is_business_member(business_id) or public.is_agendamax_superadmin())
with check (public.is_business_member(business_id) or public.is_agendamax_superadmin());

drop policy if exists "members read own appointments" on public.appointments;
create policy "members read own appointments"
on public.appointments for select to authenticated
using (public.is_business_member(business_id) or public.is_agendamax_superadmin());

drop policy if exists "members manage own appointments" on public.appointments;
create policy "members manage own appointments"
on public.appointments for update to authenticated
using (public.is_business_member(business_id) or public.is_agendamax_superadmin())
with check (public.is_business_member(business_id) or public.is_agendamax_superadmin());

drop policy if exists "members delete own appointments" on public.appointments;
create policy "members delete own appointments"
on public.appointments for delete to authenticated
using (public.is_business_member(business_id) or public.is_agendamax_superadmin());

-- Información pública limitada: nunca exponemos la fila privada del negocio.
drop policy if exists "public can view published profiles" on public.business_public_profiles;
create policy "public can view published profiles"
on public.business_public_profiles for select to anon, authenticated
using (is_published = true);

drop policy if exists "members manage public profile" on public.business_public_profiles;
create policy "members manage public profile"
on public.business_public_profiles for all to authenticated
using (public.is_business_member(business_id) or public.is_agendamax_superadmin())
with check (public.is_business_member(business_id) or public.is_agendamax_superadmin());

drop policy if exists "public can view active services" on public.services;
create policy "public can view active services"
on public.services for select to anon
using (
  is_active = true and exists (
    select 1 from public.business_public_profiles p
    where p.business_id = services.business_id and p.is_published = true
  )
);

-- El cliente puede solicitar un turno pendiente solo para un negocio publicado
-- y un servicio activo que pertenezca a ese mismo negocio.
drop policy if exists "public can request appointment" on public.appointments;
create policy "public can request appointment"
on public.appointments for insert to anon, authenticated
with check (
  status = 'pending'
  and exists (
    select 1 from public.business_public_profiles p
    where p.business_id = appointments.business_id and p.is_published = true
  )
  and exists (
    select 1 from public.services s
    where s.id = appointments.service_id
      and s.business_id = appointments.business_id
      and s.is_active = true
  )
);

-- No se concede lectura pública de citas ni de datos privados de clientes.


-- Descansos configurables: cada jornada puede tener tantos intervalos como necesite.
create table if not exists public.business_hour_breaks (
  id uuid primary key default gen_random_uuid(),
  business_hours_id uuid not null references public.business_hours(id) on delete cascade,
  start_time time not null,
  end_time time not null,
  created_at timestamptz not null default now(),
  check (end_time > start_time)
);

create index if not exists business_hour_breaks_hours_id_idx
on public.business_hour_breaks(business_hours_id);

alter table public.business_hour_breaks enable row level security;

grant select, insert, update, delete on public.business_hour_breaks to authenticated;

drop policy if exists "members read own business hour breaks" on public.business_hour_breaks;
create policy "members read own business hour breaks"
on public.business_hour_breaks for select to authenticated
using (
  exists (
    select 1 from public.business_hours h
    where h.id = business_hour_breaks.business_hours_id
      and (public.is_business_member(h.business_id) or public.is_agendamax_superadmin())
  )
);

drop policy if exists "members manage own business hour breaks" on public.business_hour_breaks;
create policy "members manage own business hour breaks"
on public.business_hour_breaks for all to authenticated
using (
  exists (
    select 1 from public.business_hours h
    where h.id = business_hour_breaks.business_hours_id
      and (public.is_business_member(h.business_id) or public.is_agendamax_superadmin())
  )
)
with check (
  exists (
    select 1 from public.business_hours h
    where h.id = business_hour_breaks.business_hours_id
      and (public.is_business_member(h.business_id) or public.is_agendamax_superadmin())
  )
);



-- Excepciones de calendario: feriados, licencias, vacaciones y horarios especiales.
create table if not exists public.business_special_days (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  title text not null,
  start_date date not null,
  end_date date not null,
  is_closed boolean not null default true,
  open_time time,
  close_time time,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (end_date >= start_date),
  check (
    (is_closed = true and open_time is null and close_time is null)
    or
    (is_closed = false and open_time is not null and close_time is not null and close_time > open_time)
  )
);

create index if not exists business_special_days_business_dates_idx
on public.business_special_days(business_id, start_date, end_date);

alter table public.business_special_days enable row level security;

grant select, insert, update, delete on public.business_special_days to authenticated;

drop policy if exists "members read own special days" on public.business_special_days;
create policy "members read own special days"
on public.business_special_days for select to authenticated
using (public.is_business_member(business_id) or public.is_agendamax_superadmin());

drop policy if exists "members manage own special days" on public.business_special_days;
create policy "members manage own special days"
on public.business_special_days for all to authenticated
using (public.is_business_member(business_id) or public.is_agendamax_superadmin())
with check (public.is_business_member(business_id) or public.is_agendamax_superadmin());

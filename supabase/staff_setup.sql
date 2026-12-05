-- AgendaMax: configuración de modalidad de trabajo y profesionales.
-- Ejecutar una sola vez en Supabase SQL Editor.

create table if not exists public.business_staff_settings (
  business_id uuid primary key references public.businesses(id) on delete cascade,
  team_mode text not null default 'solo' check (team_mode in ('solo','team')),
  updated_at timestamptz not null default now()
);

create table if not exists public.staff_members (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  full_name text not null,
  role_title text,
  color text not null default '#16845c',
  is_active boolean not null default true,
  display_order integer not null default 0,
  created_at timestamptz not null default now(),
  unique (id, business_id)
);

create index if not exists staff_members_business_idx
  on public.staff_members(business_id, display_order, full_name);

create table if not exists public.staff_working_hours (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  staff_id uuid not null references public.staff_members(id) on delete cascade,
  day_of_week smallint not null check (day_of_week between 0 and 6),
  is_closed boolean not null default true,
  open_time time,
  close_time time,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (staff_id, day_of_week),
  check (
    (is_closed and open_time is null and close_time is null)
    or
    (not is_closed and open_time is not null and close_time is not null and close_time > open_time)
  )
);

create table if not exists public.staff_working_breaks (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  staff_id uuid not null references public.staff_members(id) on delete cascade,
  day_of_week smallint not null check (day_of_week between 0 and 6),
  start_time time not null,
  end_time time not null,
  created_at timestamptz not null default now(),
  check (end_time > start_time)
);

create index if not exists staff_working_hours_staff_idx
  on public.staff_working_hours(staff_id, day_of_week);
create index if not exists staff_working_breaks_staff_idx
  on public.staff_working_breaks(staff_id, day_of_week);

alter table public.appointments
  add column if not exists staff_id uuid references public.staff_members(id) on delete set null;

create index if not exists appointments_staff_start_idx
  on public.appointments(staff_id, starts_at);

alter table public.business_staff_settings enable row level security;
alter table public.staff_members enable row level security;
alter table public.staff_working_hours enable row level security;
alter table public.staff_working_breaks enable row level security;

drop policy if exists "business members manage staff settings" on public.business_staff_settings;
create policy "business members manage staff settings"
on public.business_staff_settings for all to authenticated
using (public.is_business_member(business_id) or public.is_agendamax_superadmin())
with check (public.is_business_member(business_id) or public.is_agendamax_superadmin());

drop policy if exists "business members manage staff" on public.staff_members;
create policy "business members manage staff"
on public.staff_members for all to authenticated
using (public.is_business_member(business_id) or public.is_agendamax_superadmin())
with check (public.is_business_member(business_id) or public.is_agendamax_superadmin());

drop policy if exists "business members manage staff hours" on public.staff_working_hours;
create policy "business members manage staff hours"
on public.staff_working_hours for all to authenticated
using (public.is_business_member(business_id) or public.is_agendamax_superadmin())
with check (public.is_business_member(business_id) or public.is_agendamax_superadmin());

drop policy if exists "business members manage staff breaks" on public.staff_working_breaks;
create policy "business members manage staff breaks"
on public.staff_working_breaks for all to authenticated
using (public.is_business_member(business_id) or public.is_agendamax_superadmin())
with check (public.is_business_member(business_id) or public.is_agendamax_superadmin());

grant select, insert, update, delete on public.business_staff_settings to authenticated;
grant select, insert, update, delete on public.staff_members to authenticated;
grant select, insert, update, delete on public.staff_working_hours to authenticated;
grant select, insert, update, delete on public.staff_working_breaks to authenticated;
grant select, insert, update, delete on public.staff_members to service_role;
grant select, insert, update, delete on public.staff_working_hours to service_role;
grant select, insert, update, delete on public.staff_working_breaks to service_role;

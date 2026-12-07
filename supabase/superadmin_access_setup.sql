-- AgendaMax: control de acceso comercial por negocio.
-- Ejecutar en Supabase SQL Editor después de schema.sql.

create table if not exists public.business_access_control (
  business_id uuid primary key references public.businesses(id) on delete cascade,
  access_mode text not null default 'paid' check (access_mode in ('free','paid')),
  access_status text not null default 'enabled' check (access_status in ('enabled','suspended')),
  plan_code text not null default 'monthly' check (plan_code in ('monthly','annual')),
  admin_note text,
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now()
);

alter table public.business_access_control enable row level security;

drop policy if exists "superadmins manage business access" on public.business_access_control;
create policy "superadmins manage business access"
on public.business_access_control for all to authenticated
using (public.is_agendamax_superadmin())
with check (public.is_agendamax_superadmin());

grant select, insert, update, delete on public.business_access_control to authenticated;

-- Los negocios existentes reciben una configuración inicial sin modificar
-- su estado de suscripción ni sus reservas.
insert into public.business_access_control (business_id, access_mode, access_status, plan_code)
select id, 'paid', 'enabled', plan_code
from public.businesses
on conflict (business_id) do nothing;

-- Los negocios nuevos también reciben configuración inicial.
create or replace function public.initialize_business_access_control()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.business_access_control (business_id, access_mode, access_status, plan_code)
  values (new.id, 'paid', 'enabled', coalesce(new.plan_code, 'monthly'))
  on conflict (business_id) do nothing;
  return new;
end;
$$;

drop trigger if exists business_access_control_on_create on public.businesses;
create trigger business_access_control_on_create
after insert on public.businesses
for each row execute function public.initialize_business_access_control();

-- AgendaMax: configuración global de planes y períodos de prueba.
-- Ejecutar en Supabase SQL Editor después de superadmin_access_setup.sql.

create table if not exists public.subscription_settings (
  id smallint primary key default 1 check (id = 1),
  monthly_price numeric(12,2) not null default 0 check (monthly_price >= 0),
  annual_price numeric(12,2) not null default 0 check (annual_price >= 0),
  currency_code text not null default 'UYU' check (currency_code in ('UYU','USD','EUR')),
  trial_days integer not null default 10 check (trial_days between 0 and 365),
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now()
);

alter table public.subscription_settings enable row level security;

drop policy if exists "superadmins manage subscription settings"
on public.subscription_settings;

create policy "superadmins manage subscription settings"
on public.subscription_settings
for all
to authenticated
using (public.is_agendamax_superadmin())
with check (public.is_agendamax_superadmin());

grant select, insert, update, delete
on public.subscription_settings
to authenticated;

insert into public.subscription_settings
  (id, monthly_price, annual_price, currency_code, trial_days)
values
  (1, 0, 0, 'UYU', 10)
on conflict (id) do nothing;

-- AgendaMax: seguimiento individual de suscripciones y registro manual de pagos.
-- Ejecutar en Supabase SQL Editor después de subscription_settings_setup.sql.
-- No activa cobros automáticos ni modifica reservas.

create table if not exists public.business_subscription_details (
  business_id uuid primary key references public.businesses(id) on delete cascade,
  trial_started_at timestamptz,
  trial_ends_at timestamptz,
  subscription_started_at timestamptz,
  subscription_ends_at timestamptz,
  payment_status text not null default 'pending'
    check (payment_status in ('pending','paid','overdue','not_required')),
  last_payment_at timestamptz,
  admin_note text,
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now()
);

alter table public.business_subscription_details enable row level security;

drop policy if exists "superadmins manage subscription details"
on public.business_subscription_details;

create policy "superadmins manage subscription details"
on public.business_subscription_details
for all to authenticated
using (public.is_agendamax_superadmin())
with check (public.is_agendamax_superadmin());

grant select, insert, update, delete
on public.business_subscription_details to authenticated;

-- Conserva las fechas de prueba que ya existen en cada negocio.
insert into public.business_subscription_details (
  business_id, trial_started_at, trial_ends_at, payment_status
)
select
  b.id,
  b.trial_started_at,
  b.trial_ends_at,
  case
    when b.subscription_status = 'active' then 'paid'
    when b.subscription_status = 'canceled' then 'not_required'
    when b.subscription_status = 'past_due' then 'overdue'
    else 'pending'
  end
from public.businesses b
on conflict (business_id) do nothing;

create table if not exists public.subscription_payments (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  amount numeric(12,2) not null check (amount >= 0),
  currency_code text not null default 'UYU'
    check (currency_code in ('UYU','USD','EUR')),
  payment_status text not null default 'paid'
    check (payment_status in ('pending','paid','failed','refunded')),
  payment_method text not null default 'other'
    check (payment_method in ('cash','bank_transfer','mercado_pago','other')),
  paid_at timestamptz,
  period_starts_at timestamptz,
  period_ends_at timestamptz,
  reference text,
  admin_note text,
  recorded_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists subscription_payments_business_created_idx
on public.subscription_payments(business_id, created_at desc);

alter table public.subscription_payments enable row level security;

drop policy if exists "superadmins manage subscription payments"
on public.subscription_payments;

create policy "superadmins manage subscription payments"
on public.subscription_payments
for all to authenticated
using (public.is_agendamax_superadmin())
with check (public.is_agendamax_superadmin());

grant select, insert, update, delete
on public.subscription_payments to authenticated;

-- Los nuevos negocios reciben automáticamente su ficha de seguimiento.
create or replace function public.initialize_business_subscription_details()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.business_subscription_details (
    business_id, trial_started_at, trial_ends_at, payment_status
  )
  values (
    new.id, new.trial_started_at, new.trial_ends_at, 'pending'
  )
  on conflict (business_id) do nothing;
  return new;
end;
$$;

drop trigger if exists business_subscription_details_on_create
on public.businesses;

create trigger business_subscription_details_on_create
after insert on public.businesses
for each row execute function public.initialize_business_subscription_details();

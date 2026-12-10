-- AgendaMax: marketing, publicaciones y promociones por negocio.
create table if not exists public.marketing_campaigns (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  title text not null,
  description text,
  campaign_type text not null default 'post' check (campaign_type in ('post','promotion')),
  image_url text,
  discount_type text check (discount_type in ('percent','amount')),
  discount_value numeric(12,2),
  promo_code text,
  starts_at timestamptz,
  ends_at timestamptz,
  max_redemptions integer check (max_redemptions is null or max_redemptions > 0),
  redeemed_count integer not null default 0 check (redeemed_count >= 0),
  is_published boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (
    (campaign_type = 'post' and discount_type is null and discount_value is null and promo_code is null)
    or
    (campaign_type = 'promotion' and discount_type is not null and discount_value is not null and discount_value > 0 and promo_code is not null)
  ),
  check (ends_at is null or starts_at is null or ends_at > starts_at)
);
create unique index if not exists marketing_campaigns_business_code_uidx
on public.marketing_campaigns (business_id, upper(promo_code))
where promo_code is not null;
create index if not exists marketing_campaigns_business_created_idx
on public.marketing_campaigns (business_id, created_at desc);

alter table public.marketing_campaigns enable row level security;
grant select, insert, update, delete on public.marketing_campaigns to authenticated;
drop policy if exists "business members read marketing campaigns" on public.marketing_campaigns;
create policy "business members read marketing campaigns"
on public.marketing_campaigns for select to authenticated
using (public.is_business_member(business_id) or public.is_agendamax_superadmin());
drop policy if exists "business members manage marketing campaigns" on public.marketing_campaigns;
create policy "business members manage marketing campaigns"
on public.marketing_campaigns for all to authenticated
using (public.is_business_member(business_id) or public.is_agendamax_superadmin())
with check (public.is_business_member(business_id) or public.is_agendamax_superadmin());

create table if not exists public.marketing_ai_usage (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  model text not null,
  generated_at timestamptz not null default now()
);
create index if not exists marketing_ai_usage_business_date_idx
on public.marketing_ai_usage (business_id, generated_at desc);
alter table public.marketing_ai_usage enable row level security;
grant select on public.marketing_ai_usage to authenticated;
drop policy if exists "business members read own AI usage" on public.marketing_ai_usage;
create policy "business members read own AI usage"
on public.marketing_ai_usage for select to authenticated
using (public.is_business_member(business_id) or public.is_agendamax_superadmin());

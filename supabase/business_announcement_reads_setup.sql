-- Casilla de mensajes por negocio: registra qué novedades fueron leídas.
create table if not exists public.business_announcement_reads (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  announcement_id uuid not null references public.platform_announcements(id) on delete cascade,
  read_at timestamptz not null default now(),
  unique (business_id, announcement_id)
);

alter table public.business_announcement_reads enable row level security;

drop policy if exists "business owners read their announcement receipts" on public.business_announcement_reads;
create policy "business owners read their announcement receipts"
on public.business_announcement_reads
for select to authenticated
using (exists (
  select 1 from public.businesses b
  where b.id = business_announcement_reads.business_id
    and b.owner_user_id = auth.uid()
));

drop policy if exists "business owners create their announcement receipts" on public.business_announcement_reads;
create policy "business owners create their announcement receipts"
on public.business_announcement_reads
for insert to authenticated
with check (exists (
  select 1 from public.businesses b
  where b.id = business_announcement_reads.business_id
    and b.owner_user_id = auth.uid()
));

grant select, insert on public.business_announcement_reads to authenticated;

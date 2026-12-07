-- AgendaMax: avisos y novedades publicados por el superadministrador.
-- Ejecutar una sola vez en Supabase SQL Editor.

create table if not exists public.platform_announcements (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  body text not null,
  announcement_type text not null default 'update'
    check (announcement_type in ('update','maintenance','important')),
  is_published boolean not null default false,
  published_at timestamptz,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

alter table public.platform_announcements enable row level security;

drop policy if exists "superadmins manage platform announcements"
on public.platform_announcements;
create policy "superadmins manage platform announcements"
on public.platform_announcements
for all to authenticated
using (public.is_agendamax_superadmin())
with check (public.is_agendamax_superadmin());

drop policy if exists "authenticated users read published announcements"
on public.platform_announcements;
create policy "authenticated users read published announcements"
on public.platform_announcements
for select to authenticated
using (is_published = true);

grant select on public.platform_announcements to authenticated;
grant insert, update, delete on public.platform_announcements to authenticated;

-- Permitir que los negocios autenticados vean únicamente novedades publicadas.
-- No concede permisos para insertar, editar ni eliminar comunicados.
alter table public.platform_announcements enable row level security;

do $$
begin
  if not exists (
    select 1
    from pg_policies
    where schemaname = 'public'
      and tablename = 'platform_announcements'
      and policyname = 'businesses_read_published_platform_announcements'
  ) then
    create policy businesses_read_published_platform_announcements
      on public.platform_announcements
      for select
      to authenticated
      using (is_published = true);
  end if;
end
$$;

grant select on table public.platform_announcements to authenticated;

-- Habilita eventos en tiempo real para la casilla de notificaciones de los negocios.
-- Agrega las tablas a supabase_realtime solo si todavía no están publicadas.

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'platform_announcements'
  ) then
    alter publication supabase_realtime add table public.platform_announcements;
  end if;

  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'business_announcement_reads'
  ) then
    alter publication supabase_realtime add table public.business_announcement_reads;
  end if;
end
$$;

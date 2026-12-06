-- AgendaMax: personalización visual de la página pública de reservas.
-- Ejecutar una sola vez en Supabase > SQL Editor.

alter table public.business_public_profiles
  add column if not exists theme_style text not null default 'classic'
    check (theme_style in ('minimal','classic','visual')),
  add column if not exists primary_color text not null default '#16845c',
  add column if not exists secondary_color text not null default '#e5f3eb',
  add column if not exists background_color text not null default '#f2f7f4',
  add column if not exists cover_url text;

-- Almacenamiento público de imágenes de marca. Las escrituras quedan limitadas
-- a miembros del negocio y a la carpeta cuyo nombre es el business_id.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('agendamax-business-assets', 'agendamax-business-assets', true, 5242880,
        array['image/png','image/jpeg','image/webp'])
on conflict (id) do update set
  public = true,
  file_size_limit = 5242880,
  allowed_mime_types = array['image/png','image/jpeg','image/webp'];

drop policy if exists "Public can view AgendaMax business images" on storage.objects;
create policy "Public can view AgendaMax business images"
on storage.objects for select to anon, authenticated
using (bucket_id = 'agendamax-business-assets');

drop policy if exists "Business members upload own AgendaMax images" on storage.objects;
create policy "Business members upload own AgendaMax images"
on storage.objects for insert to authenticated
with check (
  bucket_id = 'agendamax-business-assets'
  and (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
  and public.is_business_member(((storage.foldername(name))[1])::uuid)
);

drop policy if exists "Business members update own AgendaMax images" on storage.objects;
create policy "Business members update own AgendaMax images"
on storage.objects for update to authenticated
using (
  bucket_id = 'agendamax-business-assets'
  and (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
  and public.is_business_member(((storage.foldername(name))[1])::uuid)
)
with check (
  bucket_id = 'agendamax-business-assets'
  and (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
  and public.is_business_member(((storage.foldername(name))[1])::uuid)
);

drop policy if exists "Business members delete own AgendaMax images" on storage.objects;
create policy "Business members delete own AgendaMax images"
on storage.objects for delete to authenticated
using (
  bucket_id = 'agendamax-business-assets'
  and (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
  and public.is_business_member(((storage.foldername(name))[1])::uuid)
);

-- La página pública recibe solo los campos visuales publicados del negocio.
create or replace function public.agendamax_public_booking_profile(p_slug text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_result jsonb;
begin
  select jsonb_build_object(
    'business_id', b.id,
    'slug', p.slug,
    'display_name', p.display_name,
    'category', p.category,
    'description', p.description,
    'logo_url', p.logo_url,
    'cover_url', p.cover_url,
    'theme_style', p.theme_style,
    'primary_color', p.primary_color,
    'secondary_color', p.secondary_color,
    'background_color', p.background_color,
    'public_phone', p.public_phone,
    'public_email', p.public_email,
    'currency_code', p.currency_code,
    'timezone', b.timezone,
    'team_mode', coalesce(settings.team_mode, 'solo'),
    'services', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', s.id, 'name', s.name, 'description', s.description,
        'duration_minutes', s.duration_minutes, 'price', s.price
      ) order by s.name)
      from public.services s
      where s.business_id = b.id and s.is_active = true
    ), '[]'::jsonb),
    'staff', case when coalesce(settings.team_mode, 'solo') = 'team' then coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', sm.id, 'full_name', sm.full_name, 'role_title', sm.role_title
      ) order by sm.display_order, sm.full_name)
      from public.staff_members sm
      where sm.business_id = b.id and sm.is_active = true
    ), '[]'::jsonb) else '[]'::jsonb end
  ) into v_result
  from public.business_public_profiles p
  join public.businesses b on b.id = p.business_id
  left join public.business_staff_settings settings on settings.business_id = b.id
  where p.slug = lower(trim(p_slug)) and p.is_published = true;

  return v_result;
end;
$$;

grant execute on function public.agendamax_public_booking_profile(text) to anon, authenticated;

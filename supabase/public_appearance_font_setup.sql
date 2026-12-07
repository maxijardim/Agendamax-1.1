-- AgendaMax: tipografía independiente para la página pública de cada negocio.
-- Ejecutar una sola vez en Supabase > SQL Editor.

alter table public.business_public_profiles
  add column if not exists font_family text not null default 'modern';

alter table public.business_public_profiles
  drop constraint if exists business_public_profiles_font_family_check;

alter table public.business_public_profiles
  add constraint business_public_profiles_font_family_check
  check (font_family in ('modern','elegant','rounded','classic','system','mono'));

-- La página pública recibe la tipografía guardada para ese negocio.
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
    'font_family', p.font_family,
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

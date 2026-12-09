-- AgendaMax: ampliar las tipografías disponibles para cada página pública.
-- Ejecutar una sola vez en Supabase > SQL Editor.

alter table public.business_public_profiles
  drop constraint if exists business_public_profiles_font_family_check;

alter table public.business_public_profiles
  add constraint business_public_profiles_font_family_check
  check (font_family in (
    'modern','elegant','rounded','classic','system','mono',
    'editorial','humanist','geometric','book','serif','clean'
  ));

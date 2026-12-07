-- AgendaMax: modo de confirmación de reservas por negocio.
-- Ejecutar en Supabase > SQL Editor > New query > Run.

alter table public.business_public_profiles
  add column if not exists confirmation_mode text not null default 'manual';

alter table public.business_public_profiles
  drop constraint if exists business_public_profiles_confirmation_mode_check;

alter table public.business_public_profiles
  add constraint business_public_profiles_confirmation_mode_check
  check (confirmation_mode in ('manual', 'automatic'));

-- La función pública conserva la validación de disponibilidad y los códigos.
-- Solo cambia el estado final según la preferencia guardada por cada negocio.
create or replace function public.agendamax_create_public_booking_with_code(
  p_slug text,
  p_service_id uuid,
  p_date date,
  p_time text,
  p_staff_id uuid,
  p_customer_name text,
  p_customer_phone text,
  p_customer_email text default null,
  p_customer_note text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_result jsonb;
  v_appointment_id uuid;
  v_booking_code text;
  v_cancel_code text;
  v_confirmation_mode text;
  v_status text;
  v_alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  v_bytes bytea;
  v_attempt integer := 0;
  i integer;
begin
  v_result := public.agendamax_create_public_booking(
    p_slug, p_service_id, p_date, p_time, p_staff_id,
    p_customer_name, p_customer_phone, p_customer_email, p_customer_note
  );

  v_appointment_id := (v_result ->> 'appointment_id')::uuid;

  select coalesce(p.confirmation_mode, 'manual')
    into v_confirmation_mode
  from public.business_public_profiles p
  join public.appointments a on a.business_id = p.business_id
  where a.id = v_appointment_id;

  if v_confirmation_mode = 'automatic' then
    update public.appointments
      set status = 'confirmed'
      where id = v_appointment_id;
    v_status := 'confirmed';
  else
    v_status := 'pending';
  end if;

  v_result := jsonb_set(v_result, '{status}', to_jsonb(v_status), true);

  loop
    v_bytes := gen_random_bytes(4);
    v_booking_code := '';
    for i in 0..3 loop
      v_booking_code := v_booking_code ||
        substr(v_alphabet, (get_byte(v_bytes, i) % length(v_alphabet)) + 1, 1);
    end loop;

    begin
      update public.appointments
      set public_booking_code = v_booking_code
      where id = v_appointment_id;
      exit;
    exception when unique_violation then
      v_attempt := v_attempt + 1;
      if v_attempt >= 20 then
        raise exception 'No pudimos generar el código de reserva. Intentá nuevamente.';
      end if;
    end;
  end loop;

  v_bytes := gen_random_bytes(4);
  v_cancel_code := '';
  for i in 0..3 loop
    v_cancel_code := v_cancel_code ||
      substr(v_alphabet, (get_byte(v_bytes, i) % length(v_alphabet)) + 1, 1);
  end loop;

  update public.appointments
  set cancellation_code_hash = encode(digest(v_cancel_code, 'sha256'), 'hex')
  where id = v_appointment_id;

  return v_result || jsonb_build_object(
    'booking_code', v_booking_code,
    'cancellation_code', v_cancel_code
  );
end;
$$;

revoke all on function public.agendamax_create_public_booking_with_code(text,uuid,date,text,uuid,text,text,text,text) from public;
grant execute on function public.agendamax_create_public_booking_with_code(text,uuid,date,text,uuid,text,text,text,text) to anon, authenticated;

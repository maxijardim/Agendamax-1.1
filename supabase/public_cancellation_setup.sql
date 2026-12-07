-- AgendaMax: códigos cortos y privados para reservas públicas.
-- Ejecutar en Supabase > SQL Editor después de publicar los cambios de la aplicación.

create extension if not exists pgcrypto with schema extensions;

alter table public.appointments
  add column if not exists cancellation_code_hash text,
  add column if not exists public_booking_code text;

create unique index if not exists appointments_public_booking_code_uidx
  on public.appointments (public_booking_code)
  where public_booking_code is not null;

-- Genera dos códigos alfanuméricos de 4 caracteres.
-- El código de reserva es único; el código privado se almacena únicamente como hash.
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
  v_alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  v_bytes bytea;
  v_attempt integer := 0;
begin
  v_result := public.agendamax_create_public_booking(
    p_slug, p_service_id, p_date, p_time, p_staff_id,
    p_customer_name, p_customer_phone, p_customer_email, p_customer_note
  );

  v_appointment_id := (v_result ->> 'appointment_id')::uuid;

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

-- Se identifica la reserva con su código corto, WhatsApp y código privado.
drop function if exists public.agendamax_cancel_public_booking(text,uuid,text,text);

create or replace function public.agendamax_cancel_public_booking(
  p_slug text,
  p_booking_code text,
  p_customer_phone text,
  p_cancellation_code text
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_canceled_id uuid;
begin
  update public.appointments a
  set status = 'canceled'
  from public.business_public_profiles p
  where a.public_booking_code = upper(trim(coalesce(p_booking_code, '')))
    and p.business_id = a.business_id
    and p.slug = lower(trim(p_slug))
    and regexp_replace(coalesce(a.customer_phone, ''), '[^0-9]', '', 'g')
        = regexp_replace(coalesce(p_customer_phone, ''), '[^0-9]', '', 'g')
    and a.cancellation_code_hash = encode(
      digest(upper(trim(coalesce(p_cancellation_code, ''))), 'sha256'), 'hex'
    )
    and a.status in ('pending', 'confirmed')
  returning a.id into v_canceled_id;

  if v_canceled_id is null then
    raise exception 'No pudimos validar la reserva. Revisá los datos o comunicate con el negocio.';
  end if;

  return jsonb_build_object('success', true);
end;
$$;

revoke all on function public.agendamax_create_public_booking_with_code(text,uuid,date,text,uuid,text,text,text,text) from public;
revoke all on function public.agendamax_cancel_public_booking(text,text,text,text) from public;
grant execute on function public.agendamax_create_public_booking_with_code(text,uuid,date,text,uuid,text,text,text,text) to anon, authenticated;
grant execute on function public.agendamax_cancel_public_booking(text,text,text,text) to anon, authenticated;

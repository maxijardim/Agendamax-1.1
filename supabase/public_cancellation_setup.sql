-- AgendaMax: código privado y cancelación segura de reservas públicas.
-- Ejecutar una sola vez en Supabase > SQL Editor, después de public_booking_setup.sql.

create extension if not exists pgcrypto with schema extensions;

alter table public.appointments
  add column if not exists cancellation_code_hash text;

-- Mantiene el flujo actual de creación y agrega un código aleatorio de 18 caracteres.
-- Solo se almacena el hash; el código original se entrega una única vez al cliente.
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
  v_code text;
begin
  v_result := public.agendamax_create_public_booking(
    p_slug, p_service_id, p_date, p_time, p_staff_id,
    p_customer_name, p_customer_phone, p_customer_email, p_customer_note
  );

  v_appointment_id := (v_result ->> 'appointment_id')::uuid;
  v_code := upper(encode(gen_random_bytes(9), 'hex'));

  update public.appointments
  set cancellation_code_hash = encode(digest(v_code, 'sha256'), 'hex')
  where id = v_appointment_id;

  return v_result || jsonb_build_object('cancellation_code', v_code);
end;
$$;

-- El cliente debe aportar identificador, WhatsApp y código secreto.
-- La respuesta es genérica para no revelar si existe una reserva ajena.
create or replace function public.agendamax_cancel_public_booking(
  p_slug text,
  p_appointment_id uuid,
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
  where a.id = p_appointment_id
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
revoke all on function public.agendamax_cancel_public_booking(text,uuid,text,text) from public;
grant execute on function public.agendamax_create_public_booking_with_code(text,uuid,date,text,uuid,text,text,text,text) to anon, authenticated;
grant execute on function public.agendamax_cancel_public_booking(text,uuid,text,text) to anon, authenticated;

-- AgendaMax: cola segura para notificaciones WhatsApp.
-- Las reservas solo generan mensajes si el cliente aceptó expresamente.

create table if not exists public.whatsapp_notification_outbox (
  id uuid primary key default gen_random_uuid(),
  appointment_id uuid not null references public.appointments(id) on delete cascade,
  notification_type text not null check (notification_type in ('confirmation','cancellation','reminder')),
  status text not null default 'pending' check (status in ('pending','sending','sent','failed')),
  attempts integer not null default 0,
  last_error text,
  created_at timestamptz not null default now(),
  sent_at timestamptz,
  unique (appointment_id, notification_type)
);

create index if not exists whatsapp_outbox_pending_idx
  on public.whatsapp_notification_outbox(status, created_at)
  where status = 'pending';

alter table public.whatsapp_notification_outbox enable row level security;
revoke all on public.whatsapp_notification_outbox from anon, authenticated;

create or replace function public.agendamax_queue_whatsapp_status_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if coalesce(new.whatsapp_notifications_opt_in, false) then
    if new.status = 'confirmed'
       and (tg_op = 'INSERT' or old.status is distinct from new.status) then
      insert into public.whatsapp_notification_outbox(appointment_id, notification_type)
      values (new.id, 'confirmation')
      on conflict (appointment_id, notification_type) do nothing;
    elsif new.status = 'canceled'
       and old.status is distinct from new.status then
      insert into public.whatsapp_notification_outbox(appointment_id, notification_type)
      values (new.id, 'cancellation')
      on conflict (appointment_id, notification_type) do nothing;
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists agendamax_whatsapp_status_queue on public.appointments;
create trigger agendamax_whatsapp_status_queue
after insert or update of status on public.appointments
for each row execute function public.agendamax_queue_whatsapp_status_change();

create or replace function public.agendamax_enqueue_whatsapp_reminders()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_count integer;
begin
  insert into public.whatsapp_notification_outbox(appointment_id, notification_type)
  select a.id, 'reminder'
  from public.appointments a
  join public.businesses b on b.id = a.business_id
  where a.status = 'confirmed'
    and a.whatsapp_notifications_opt_in = true
    and (a.starts_at at time zone coalesce(b.timezone, 'America/Montevideo'))::date
        = (now() at time zone coalesce(b.timezone, 'America/Montevideo'))::date + 1
  on conflict (appointment_id, notification_type) do nothing;

  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

revoke all on function public.agendamax_enqueue_whatsapp_reminders() from public, anon, authenticated;
grant execute on function public.agendamax_enqueue_whatsapp_reminders() to service_role;

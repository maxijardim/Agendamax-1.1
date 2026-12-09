import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type QueueItem = { id: string; appointment_id: string; notification_type: "confirmation" | "cancellation" | "reminder" };
type Appointment = {
  id: string; business_id: string; customer_name: string; customer_phone: string;
  starts_at: string; status: string; whatsapp_notifications_opt_in: boolean;
};
type Business = { name: string; timezone: string | null };

function jsonError(message: string, status = 500) {
  return NextResponse.json({ error: message }, { status });
}

function normalizePhone(value: string) {
  let digits = value.split("").filter((character) => character >= "0" && character <= "9").join("");
  if (digits.startsWith("00")) digits = digits.slice(2);
  // Formato nacional uruguayo de celular: 09xxxxxxx -> 5989xxxxxxx.
  if (digits.length === 9 && digits.startsWith("09")) digits = "598" + digits.slice(1);
  if (digits.length < 10 || digits.length > 15) return null;
  return digits;
}

function formatAppointment(value: string, timezone: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) throw new Error("Fecha de reserva inválida.");
  return {
    date: new Intl.DateTimeFormat("es-UY", { timeZone: timezone, day: "2-digit", month: "2-digit", year: "numeric" }).format(date),
    time: new Intl.DateTimeFormat("es-UY", { timeZone: timezone, hour: "2-digit", minute: "2-digit", hour12: false }).format(date),
  };
}

function supabaseConfig() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Falta configurar el acceso seguro a Supabase.");
  return { url: url.endsWith("/") ? url.slice(0, -1) : url, key };
}

async function db(path: string, init: RequestInit = {}) {
  const { url, key } = supabaseConfig();
  const response = await fetch(url + "/rest/v1/" + path, {
    ...init,
    cache: "no-store",
    headers: {
      apikey: key,
      Authorization: "Bearer " + key,
      "Content-Type": "application/json",
      ...(init.headers || {}),
    },
  });
  const body = await response.text();
  if (!response.ok) throw new Error("Supabase respondió " + response.status + ": " + body.slice(0, 300));
  return body ? JSON.parse(body) : null;
}

async function processItem(item: QueueItem) {
  const claimed = await db(
    "whatsapp_notification_outbox?id=eq." + encodeURIComponent(item.id) + "&status=eq.pending&select=id",
    { method: "PATCH", headers: { Prefer: "return=representation" }, body: JSON.stringify({ status: "sending" }) },
  ) as Array<{ id: string }>;
  if (!claimed?.length) return { skipped: true };

  try {
    const appointments = await db(
      "appointments?id=eq." + encodeURIComponent(item.appointment_id) +
      "&select=id,business_id,customer_name,customer_phone,starts_at,status,whatsapp_notifications_opt_in",
    ) as Appointment[];
    const appointment = appointments?.[0];
    if (!appointment || !appointment.whatsapp_notifications_opt_in) {
      throw new Error("Reserva inexistente o sin consentimiento WhatsApp.");
    }
    const expectedStatus = item.notification_type === "cancellation" ? "canceled" : "confirmed";
    if (appointment.status !== expectedStatus) {
      await db("whatsapp_notification_outbox?id=eq." + encodeURIComponent(item.id), {
        method: "PATCH", body: JSON.stringify({ status: "failed", last_error: "El estado de la reserva ya no corresponde al mensaje." }),
      });
      return { skipped: true };
    }

    const profiles = await db(
      "business_public_profiles?business_id=eq." + encodeURIComponent(appointment.business_id) + "&select=display_name,timezone",
    ) as Array<{ display_name: string; timezone: string | null }>;
    const profile = profiles?.[0];
    const businesses = await db(
      "businesses?id=eq." + encodeURIComponent(appointment.business_id) + "&select=name",
    ) as Array<{ name: string }>;
    const business = {
      name: profile?.display_name || businesses?.[0]?.name || "",
      timezone: profile?.timezone || "America/Montevideo",
    };
    if (!business.name) throw new Error("No se encontró el nombre público del negocio.");

    const phone = normalizePhone(appointment.customer_phone);
    if (!phone) throw new Error("El teléfono no tiene un formato internacional válido.");
    const { date, time } = formatAppointment(appointment.starts_at, business.timezone || "America/Montevideo");
    const templateName = {
      confirmation: "agendamax_confirmacion",
      cancellation: "agendamax_cancelacion",
      reminder: "agendamax_recordatorio",
    }[item.notification_type];

    const token = process.env.WHATSAPP_ACCESS_TOKEN;
    const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID;
    const version = process.env.WHATSAPP_GRAPH_API_VERSION;
    if (!token || !phoneNumberId || !version) {
      throw new Error("Falta configurar el token, el número o la versión de WhatsApp Cloud API.");
    }

    const response = await fetch("https://graph.facebook.com/" + version + "/" + phoneNumberId + "/messages", {
      method: "POST",
      headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        recipient_type: "individual",
        to: phone,
        type: "template",
        template: {
          name: templateName,
          language: { code: "es" },
          components: [{
            type: "body",
            parameters: [
              { type: "text", text: appointment.customer_name },
              { type: "text", text: business.name },
              { type: "text", text: item.notification_type === "reminder" ? date : date },
              { type: "text", text: time },
            ],
          }],
        },
      }),
      cache: "no-store",
    });
    const result = await response.json();
    if (!response.ok) throw new Error("Meta rechazó el mensaje: " + JSON.stringify(result).slice(0, 500));

    await db("whatsapp_notification_outbox?id=eq." + encodeURIComponent(item.id), {
      method: "PATCH",
      body: JSON.stringify({ status: "sent", sent_at: new Date().toISOString(), last_error: null }),
    });
    return { sent: true };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Error desconocido al enviar.";
    await db("whatsapp_notification_outbox?id=eq." + encodeURIComponent(item.id), {
      method: "PATCH", body: JSON.stringify({ status: "failed", last_error: message.slice(0, 1000) }),
    });
    return { failed: true, error: message };
  }
}

async function runQueue(appointmentId?: string) {
  const filter = appointmentId
    ? "appointment_id=eq." + encodeURIComponent(appointmentId) + "&"
    : "";
  const items = await db(
    "whatsapp_notification_outbox?" + filter + "status=eq.pending&select=id,appointment_id,notification_type&order=created_at.asc&limit=50",
  ) as QueueItem[];
  const results = [];
  for (const item of items || []) results.push(await processItem(item));
  return results;
}

export async function POST(request: NextRequest) {
  if (process.env.WHATSAPP_NOTIFICATIONS_ENABLED !== "true") {
    return NextResponse.json({ disabled: true });
  }
  try {
    const body = await request.json();
    const appointmentId = typeof body?.appointment_id === "string" ? body.appointment_id : "";
    if (!/^[0-9a-f-]{36}$/i.test(appointmentId)) return jsonError("Identificador de reserva inválido.", 400);
    const results = await runQueue(appointmentId);
    return NextResponse.json({ processed: results.length, results });
  } catch (error) {
    return jsonError(error instanceof Error ? error.message : "No se pudo procesar la notificación.");
  }
}

export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  const authorization = request.headers.get("authorization") || "";
  if (!secret || authorization !== "Bearer " + secret) return jsonError("No autorizado.", 401);
  if (process.env.WHATSAPP_NOTIFICATIONS_ENABLED !== "true") {
    return NextResponse.json({ disabled: true, message: "Las notificaciones siguen desactivadas." });
  }
  try {
    const enqueued = await db("rpc/agendamax_enqueue_whatsapp_reminders", { method: "POST", body: "{}" });
    const results = await runQueue();
    return NextResponse.json({ reminders_enqueued: enqueued, processed: results.length, results });
  } catch (error) {
    return jsonError(error instanceof Error ? error.message : "No se pudo ejecutar la cola.");
  }
}

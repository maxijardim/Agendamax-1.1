"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useParams } from "next/navigation";
import { createClient, SupabaseClient } from "@supabase/supabase-js";

type Service = { id: string; name: string; description: string | null; duration_minutes: number; price: number };
type Staff = { id: string; full_name: string; role_title: string | null };
type PublicProfile = {
  business_id: string;
  slug: string;
  display_name: string;
  category: string;
  description: string | null;
  logo_url: string | null;
  cover_url: string | null;
  theme_style: "minimal" | "classic" | "visual";
  font_family: "modern" | "elegant" | "rounded" | "classic" | "system" | "mono";
  logo_position: "left" | "center" | "right";
  primary_color: string;
  secondary_color: string;
  background_color: string;
  public_phone: string | null;
  public_email: string | null;
  currency_code: string;
  timezone: string;
  team_mode: "solo" | "team";
  services: Service[];
  staff: Staff[];
};
type Slot = { slot_time: string; staff_id: string | null; staff_name: string | null };

function localDateString(date: Date) {
  const offset = date.getTimezoneOffset();
  return new Date(date.getTime() - offset * 60000).toISOString().slice(0, 10);
}
function money(value: number, currency: string) {
  return new Intl.NumberFormat("es-UY", { style: "currency", currency }).format(Number(value || 0));
}

export default function PublicBookingPage() {
  const params = useParams<{ slug: string }>();
  const slug = params.slug;
  const [client, setClient] = useState<SupabaseClient | null>(null);
  const [profile, setProfile] = useState<PublicProfile | null>(null);
  const [serviceId, setServiceId] = useState("");
  const [date, setDate] = useState(localDateString(new Date()));
  const [calendarMonth, setCalendarMonth] = useState(() => { const today = new Date(); return new Date(today.getFullYear(), today.getMonth(), 1); });
  const [staffId, setStaffId] = useState("");
  const [slots, setSlots] = useState<Slot[]>([]);
  const [selectedTime, setSelectedTime] = useState("");
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [customerEmail, setCustomerEmail] = useState("");
  const [customerNote, setCustomerNote] = useState("");
  const [whatsappOptIn, setWhatsappOptIn] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingSlots, setLoadingSlots] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [assignedStaff, setAssignedStaff] = useState("");
  const [pageMode, setPageMode] = useState<"home" | "booking" | "cancel">("home");
  const [bookingStep, setBookingStep] = useState(1);
  const [bookingId, setBookingId] = useState("");
  const [bookingCode, setBookingCode] = useState("");
  const [cancellationCode, setCancellationCode] = useState("");
  const [cancelBookingCode, setCancelBookingCode] = useState("");
  const [cancelPhone, setCancelPhone] = useState("");
  const [cancelCode, setCancelCode] = useState("");
  const [canceling, setCanceling] = useState(false);
  const [copyMessage, setCopyMessage] = useState("");

  async function copyCode(value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopyMessage("Código copiado.");
    } catch {
      setCopyMessage("No se pudo copiar automáticamente. Mantené presionado el código para copiarlo.");
    }
  }

  useEffect(() => {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    if (!url || !key) {
      setError("No se pudo configurar la conexión de reservas.");
      setLoading(false);
      return;
    }
    const supabase = createClient(url, key);
    setClient(supabase);
    let active = true;
    supabase.rpc("agendamax_public_booking_profile", { p_slug: slug }).then(({ data, error: queryError }) => {
      if (!active) return;
      if (queryError || !data) {
        setError(queryError?.message || "Este negocio no está disponible para reservas.");
      } else {
        const loaded = data as PublicProfile;
        setProfile(loaded);
        if (loaded.services?.length) setServiceId(loaded.services[0].id);
      }
      setLoading(false);
    });
    return () => { active = false; };
  }, [slug]);

  const selectedService = useMemo(
    () => profile?.services.find(service => service.id === serviceId) || null,
    [profile, serviceId]
  );

  const loadSlots = useCallback(async () => {
    if (!client || !profile || !serviceId || !date) return;
    setLoadingSlots(true);
    setError("");
    setSelectedTime("");
    const { data, error: slotsError } = await client.rpc("agendamax_public_booking_slots", {
      p_slug: slug,
      p_service_id: serviceId,
      p_date: date,
      p_staff_id: profile.team_mode === "team" && staffId ? staffId : null
    });
    if (slotsError) {
      setSlots([]);
      setError("No pudimos consultar los horarios: " + slotsError.message);
    } else {
      setSlots((data || []) as Slot[]);
    }
    setLoadingSlots(false);
  }, [client, profile, serviceId, date, staffId, slug]);

  useEffect(() => {
    void loadSlots();
  }, [loadSlots]);

  async function submitBooking(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!client || !profile || !selectedService || !selectedTime) return;
    setSaving(true);
    setError("");
    setSuccess("");
    const { data, error: bookingError } = await client.rpc("agendamax_create_public_booking_with_code", {
      p_slug: slug,
      p_service_id: serviceId,
      p_date: date,
      p_time: selectedTime,
      p_staff_id: profile.team_mode === "team" && staffId ? staffId : null,
      p_customer_name: customerName.trim(),
      p_customer_phone: customerPhone.trim(),
      p_customer_email: customerEmail.trim() || null,
      p_customer_note: customerNote.trim() || null,
      p_whatsapp_opt_in: whatsappOptIn
    });
    if (bookingError) {
      setError(bookingError.message || "No pudimos registrar la solicitud. Elegí otro horario.");
      await loadSlots();
    } else {
      const result = data as { status?: string; staff_name?: string | null; appointment_id?: string; booking_code?: string; cancellation_code?: string };
      setAssignedStaff(result?.staff_name || "");
      setBookingId(result?.appointment_id || "");
      setBookingCode(result?.booking_code || "");
      setCancellationCode(result?.cancellation_code || "");
      setSuccess(result?.status === "confirmed" ? "¡Tu reserva quedó confirmada automáticamente!" : "¡Solicitud enviada! El negocio debe confirmar tu reserva.");
      if (whatsappOptIn && result?.status === "confirmed" && result?.appointment_id) {
        void fetch("/api/whatsapp/process", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ appointment_id: result.appointment_id })
        }).catch(() => undefined);
      }
      setCustomerName("");
      setCustomerPhone("");
      setCustomerEmail("");
      setCustomerNote("");
      setWhatsappOptIn(false);
      setSelectedTime("");
      await loadSlots();
    }
    setSaving(false);
  }

  async function submitCancellation(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!client || !slug) return;
    setCanceling(true);
    setError("");
    const { data: cancellationData, error: cancelError } = await client.rpc("agendamax_cancel_public_booking", {
      p_slug: slug,
      p_booking_code: cancelBookingCode.trim().toUpperCase(),
      p_customer_phone: cancelPhone.trim(),
      p_cancellation_code: cancelCode.trim()
    });
    if (cancelError) {
      setError(cancelError.message || "No pudimos validar la reserva.");
    } else {
      const canceledAppointmentId = (cancellationData as { appointment_id?: string } | null)?.appointment_id;
      if (canceledAppointmentId) {
        void fetch("/api/whatsapp/process", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ appointment_id: canceledAppointmentId })
        }).catch(() => undefined);
      }
      setSuccess("La reserva fue cancelada correctamente. El horario quedó liberado.");
      setPageMode("cancel");
      setCancelBookingCode("");
      setCancelPhone("");
      setCancelCode("");
    }
    setCanceling(false);
  }

  const uniqueTimes = useMemo(
    () => Array.from(new Set(slots.map(slot => slot.slot_time))).sort(),
    [slots]
  );
  const minDate = localDateString(new Date());
  const maxDate = localDateString(new Date(Date.now() + 90 * 86400000));
  const calendarCells = useMemo(() => {
    const first = new Date(calendarMonth.getFullYear(), calendarMonth.getMonth(), 1);
    const offset = (first.getDay() + 6) % 7;
    return Array.from({ length: 42 }, (_, index) => {
      const day = new Date(calendarMonth.getFullYear(), calendarMonth.getMonth(), index - offset + 1);
      return { date: localDateString(day), day: day.getDate(), inMonth: day.getMonth() === calendarMonth.getMonth() };
    });
  }, [calendarMonth]);
  const monthLabel = new Intl.DateTimeFormat("es-UY", { month: "long", year: "numeric" }).format(calendarMonth);
  const previousMonth = new Date(calendarMonth.getFullYear(), calendarMonth.getMonth() - 1, 1);
  const nextMonth = new Date(calendarMonth.getFullYear(), calendarMonth.getMonth() + 1, 1);
  const canGoPrevious = localDateString(new Date(previousMonth.getFullYear(), previousMonth.getMonth() + 1, 0)) >= minDate;
  const canGoNext = localDateString(nextMonth) <= maxDate;

  if (loading) return <main className="public-booking-page"><div className="public-booking-card">Cargando negocio…</div></main>;
  if (!profile) return <main className="public-booking-page"><div className="public-booking-card"><h1>AgendaMax</h1><p>{error || "Este enlace no está disponible."}</p></div></main>;

  const publicTheme = {
    "--public-font-family": ({ modern: "Arial, Helvetica, sans-serif", elegant: "Georgia, serif", rounded: "'Trebuchet MS', Arial, sans-serif", classic: "Verdana, Geneva, sans-serif", system: "system-ui, sans-serif", mono: "'Courier New', monospace" } as Record<string, string>)[profile.font_family || "modern"] || "Arial, Helvetica, sans-serif",
    "--public-primary": profile.primary_color || "#16845c",
    "--public-secondary": profile.secondary_color || "#e5f3eb",
    "--public-background": profile.background_color || "#f2f7f4"
  } as React.CSSProperties;

  return (
    <main className={"public-booking-page theme-" + (profile.theme_style || "classic")} style={publicTheme}>
      <section className="public-booking-card">
        <header className="public-booking-brand"><span className="public-booking-mark">{profile.logo_url ? <img src={profile.logo_url} alt="" /> : "A"}</span><span>{profile.display_name}</span></header>
        {profile.cover_url && <div className="public-booking-cover"><img src={profile.cover_url} alt={"Imagen de " + profile.display_name} /></div>}
        <div className={"public-business-heading logo-" + (profile.logo_position || "center")}>
          {profile.logo_url && <img src={profile.logo_url} alt={"Logo de " + profile.display_name} />}
          <p className="public-booking-eyebrow">{profile.category}</p>
          <h1>{profile.display_name}</h1>
          {profile.description && <p>{profile.description}</p>}
        </div>

        {pageMode === "home" && (
          <div className="public-booking-home-actions">
            <button type="button" className="public-booking-submit" onClick={() => { setBookingStep(1); setPageMode("booking"); setSuccess(""); setError(""); }}>Agendar</button>
            <button type="button" className="public-booking-home-cancel" onClick={() => { setPageMode("cancel"); setSuccess(""); setError(""); }}>Cancelar agenda</button>
          </div>
        )}

        {pageMode === "cancel" ? (
          success ? (
            <div className="public-booking-success">
              <div className="public-success-icon">✓</div>
              <h2>Reserva cancelada</h2>
              <p>{success}</p>
              <button type="button" onClick={() => { setPageMode("home"); setSuccess(""); }}>Volver al inicio</button>
            </div>
          ) : (
            <form className="public-booking-form" onSubmit={submitCancellation}>
              <div className="public-booking-step"><span>!</span><div><h2>Cancelar una reserva</h2><p>Ingresá los datos de tu comprobante de reserva.</p></div></div>
              <label className="public-booking-field">Código de reserva<input value={cancelBookingCode} onChange={event => setCancelBookingCode(event.target.value.toUpperCase())} required maxLength={4} minLength={4} placeholder="Ej. A7K2" /></label>
              <label className="public-booking-field">WhatsApp utilizado al reservar<input type="tel" value={cancelPhone} onChange={event => setCancelPhone(event.target.value)} required placeholder="Tu número de WhatsApp" /></label>
              <label className="public-booking-field">Código privado de cancelación<input value={cancelCode} onChange={event => setCancelCode(event.target.value.toUpperCase())} required maxLength={4} minLength={4} placeholder="Ej. M4R8" /></label>
              {error && <p className="public-booking-error">{error}</p>}
              <button className="public-booking-submit" type="submit" disabled={canceling}>{canceling ? "Validando…" : "Confirmar cancelación"}</button>
              <button type="button" className="public-booking-home-cancel" onClick={() => { setPageMode("home"); setError(""); }}>Volver</button>
            </form>
          )
        ) : pageMode === "booking" && success ? (
          <div className="public-booking-success">
            <div className="public-success-icon">✓</div>
            <h2>{success.includes("confirmada automáticamente") ? "¡Reserva confirmada!" : "¡Recibimos tu solicitud!"}</h2>
            <p>{success}</p>
            {assignedStaff && <p>Profesional asignado: <strong>{assignedStaff}</strong></p>}
            {bookingCode && <p>Código de reserva: <strong>{bookingCode}</strong> <button type="button" aria-label="Copiar código de reserva" title="Copiar código" onClick={() => void copyCode(bookingCode)}>📋</button></p>}
            {cancellationCode && <p>Tu código privado para cancelar: <strong>{cancellationCode}</strong> <button type="button" aria-label="Copiar código de cancelación" title="Copiar código" onClick={() => void copyCode(cancellationCode)}>📋</button></p>}
            <p>Guardá los dos códigos. Podés copiarlos con el símbolo 📋. Los necesitarás junto con tu WhatsApp si querés cancelar la reserva.</p>
            {copyMessage && <p role="status">{copyMessage}</p>}
            {success.includes("confirmada automáticamente") ? <p>Tu turno ya está confirmado. ¡Te esperamos!</p> : <p>El negocio se comunicará contigo para confirmar el turno.</p>}
            <button type="button" onClick={() => { setSuccess(""); setAssignedStaff(""); setBookingId(""); setBookingCode(""); setCancellationCode(""); setBookingStep(1); setPageMode("home"); }}>Volver al inicio</button>
          </div>
        ) : pageMode === "booking" && profile.services.length === 0 ? (
          <div className="public-booking-empty">Este negocio todavía no tiene servicios disponibles para reservar.</div>
        ) : pageMode === "booking" ? (
          <form className="public-booking-form" onSubmit={submitBooking}>
            <button type="button" className="public-booking-home-cancel" onClick={() => { setPageMode("home"); setError(""); }}>Volver al inicio</button>
            {bookingStep === 1 && <>
              <div className="public-booking-step"><span>1</span><div><h2>Elegí un servicio</h2><p>Seleccioná qué servicio necesitás.</p></div></div>
              <div className="public-service-options">
                {profile.services.map(service => (
                  <button type="button" key={service.id} className={"public-service-option" + (serviceId === service.id ? " selected" : "")} onClick={() => { setServiceId(service.id); setSelectedTime(""); setError(""); }}>
                    <span><strong>{service.name}</strong>{service.description && <small>{service.description}</small>}<small>{service.duration_minutes} minutos</small></span>
                    <strong>{money(service.price, profile.currency_code)}</strong>
                  </button>
                ))}
              </div>
              {profile.team_mode === "team" && profile.staff.length > 0 && <>
                <div className="public-booking-step"><span>2</span><div><h2>Elegí un profesional</h2><p>También podés dejar que AgendaMax lo asigne automáticamente.</p></div></div>
                <select className="public-booking-select" value={staffId} onChange={event => { setStaffId(event.target.value); setSelectedTime(""); }} aria-label="Profesional">
                  <option value="">Cualquiera disponible (asignación automática)</option>
                  {profile.staff.map(person => <option key={person.id} value={person.id}>{person.full_name}{person.role_title ? " · " + person.role_title : ""}</option>)}
                </select>
              </>}
              <button type="button" className="public-booking-submit" disabled={!selectedService} onClick={() => { setBookingStep(2); setError(""); }}>Continuar a elegir fecha</button>
            </>}

            {bookingStep === 2 && <>
              <div className="public-booking-step"><span>2</span><div><h2>Elegí el día</h2><p>Seleccioná una fecha del calendario.</p></div></div>
              <div className="public-calendar">
                <div className="public-calendar-toolbar">
                  <button type="button" aria-label="Mes anterior" disabled={!canGoPrevious} onClick={() => setCalendarMonth(previousMonth)}>‹</button>
                  <strong>{monthLabel}</strong>
                  <button type="button" aria-label="Mes siguiente" disabled={!canGoNext} onClick={() => setCalendarMonth(nextMonth)}>›</button>
                </div>
                <div className="public-calendar-grid public-calendar-weekdays">
                  {["Lun","Mar","Mié","Jue","Vie","Sáb","Dom"].map(day => <span key={day}>{day}</span>)}
                </div>
                <div className="public-calendar-grid">
                  {calendarCells.map(cell => {
                    const disabled = !cell.inMonth || cell.date < minDate || cell.date > maxDate;
                    return <button type="button" key={cell.date} disabled={disabled} className={(date === cell.date ? "selected " : "") + (!cell.inMonth ? "outside-month" : "")} onClick={() => { setDate(cell.date); setSelectedTime(""); setError(""); }}>{cell.day}</button>;
                  })}
                </div>
                <p className="public-calendar-hint">Disponibilidad para los próximos 90 días.</p>
              </div>
              <div className="public-booking-navigation">
                <button type="button" className="public-booking-home-cancel" onClick={() => setBookingStep(1)}>Volver</button>
                <button type="button" className="public-booking-submit" onClick={() => setBookingStep(3)}>Ver horarios</button>
              </div>
            </>}

            {bookingStep === 3 && <>
              <div className="public-booking-step"><span>3</span><div><h2>Elegí un horario</h2><p>{new Intl.DateTimeFormat("es-UY",{weekday:"long",day:"numeric",month:"long"}).format(new Date(date+"T12:00:00"))}. Horarios disponibles para el servicio seleccionado.</p></div></div>
              {loadingSlots ? <p className="public-booking-loading">Buscando horarios disponibles…</p> : uniqueTimes.length === 0 ? <p className="public-booking-empty">No hay horarios disponibles para esta fecha. Volvé al calendario y probá otro día.</p> : (
                <div className="public-slot-grid">
                  {uniqueTimes.map(time => <button type="button" key={time} className={selectedTime === time ? "selected" : ""} onClick={() => setSelectedTime(time)}>{time}</button>)}
                </div>
              )}
              <div className="public-booking-navigation">
                <button type="button" className="public-booking-home-cancel" onClick={() => setBookingStep(2)}>Volver al calendario</button>
                <button type="button" className="public-booking-submit" disabled={!selectedTime || loadingSlots} onClick={() => setBookingStep(4)}>Continuar</button>
              </div>
            </>}

            {bookingStep === 4 && <>
              <div className="public-booking-step"><span>4</span><div><h2>Tus datos</h2><p>Revisá la información y completá tus datos para solicitar la reserva.</p></div></div>
              <div className="public-booking-summary">
                <strong>{selectedService?.name}</strong>
                <span>{new Intl.DateTimeFormat("es-UY",{weekday:"long",day:"numeric",month:"long"}).format(new Date(date+"T12:00:00"))} · {selectedTime}</span>
                {profile.team_mode === "team" && staffId && <span>{profile.staff.find(person => person.id === staffId)?.full_name}</span>}
              </div>
              <label className="public-booking-field">Nombre y apellido<input value={customerName} onChange={event => setCustomerName(event.target.value)} maxLength={120} required placeholder="Tu nombre" /></label>
              <label className="public-booking-field">WhatsApp<input type="tel" inputMode="tel" autoComplete="tel" value={customerPhone} onChange={event => setCustomerPhone(event.target.value)} maxLength={40} required placeholder="Ej. +598 99 123 456" /><small>Usaremos este número para comunicarnos sobre tu reserva y enviarte avisos.</small></label>
              <label className="public-booking-field">Correo electrónico (opcional)<input type="email" value={customerEmail} onChange={event => setCustomerEmail(event.target.value)} maxLength={160} placeholder="tu@correo.com" /></label>
              <label className="public-booking-field" style={{ display: "flex", alignItems: "flex-start", gap: "10px" }}><input type="checkbox" checked={whatsappOptIn} onChange={event => setWhatsappOptIn(event.target.checked)} style={{ width: "18px", height: "18px", marginTop: "2px", flexShrink: 0 }} /><span>Acepto recibir por WhatsApp confirmaciones, cancelaciones y recordatorios de mi reserva. Esta autorización es opcional.</span></label>
              <label className="public-booking-field">Mensaje (opcional)<textarea value={customerNote} onChange={event => setCustomerNote(event.target.value)} rows={3} maxLength={500} placeholder="Información adicional" /></label>
              {error && <p className="public-booking-error">{error}</p>}
              <div className="public-booking-navigation">
                <button type="button" className="public-booking-home-cancel" onClick={() => setBookingStep(3)}>Volver</button>
                <button className="public-booking-submit" type="submit" disabled={saving || !selectedTime || !selectedService || !customerName.trim() || !customerPhone.trim()}>{saving ? "Enviando solicitud…" : "Confirmar reserva"}</button>
              </div>
            </>}
            <p className="public-booking-disclaimer">Tu turno quedará pendiente hasta que el negocio lo confirme.</p>
          </form>
        ) : null}
        <footer className="public-booking-footer">Reservas online con AgendaMax</footer>
      </section>
    </main>
  );
}

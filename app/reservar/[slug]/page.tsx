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
  const [staffId, setStaffId] = useState("");
  const [slots, setSlots] = useState<Slot[]>([]);
  const [selectedTime, setSelectedTime] = useState("");
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [customerEmail, setCustomerEmail] = useState("");
  const [customerNote, setCustomerNote] = useState("");
  const [loading, setLoading] = useState(true);
  const [loadingSlots, setLoadingSlots] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [assignedStaff, setAssignedStaff] = useState("");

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
    const { data, error: bookingError } = await client.rpc("agendamax_create_public_booking", {
      p_slug: slug,
      p_service_id: serviceId,
      p_date: date,
      p_time: selectedTime,
      p_staff_id: profile.team_mode === "team" && staffId ? staffId : null,
      p_customer_name: customerName.trim(),
      p_customer_phone: customerPhone.trim(),
      p_customer_email: customerEmail.trim() || null,
      p_customer_note: customerNote.trim() || null
    });
    if (bookingError) {
      setError(bookingError.message || "No pudimos registrar la solicitud. Elegí otro horario.");
      await loadSlots();
    } else {
      const result = data as { status?: string; staff_name?: string | null };
      setAssignedStaff(result?.staff_name || "");
      setSuccess("¡Solicitud enviada! El negocio debe confirmar tu reserva.");
      setCustomerName("");
      setCustomerPhone("");
      setCustomerEmail("");
      setCustomerNote("");
      setSelectedTime("");
      await loadSlots();
    }
    setSaving(false);
  }

  const uniqueTimes = useMemo(
    () => Array.from(new Set(slots.map(slot => slot.slot_time))).sort(),
    [slots]
  );
  const minDate = localDateString(new Date());
  const maxDate = localDateString(new Date(Date.now() + 90 * 86400000));

  if (loading) return <main className="public-booking-page"><div className="public-booking-card">Cargando negocio…</div></main>;
  if (!profile) return <main className="public-booking-page"><div className="public-booking-card"><h1>AgendaMax</h1><p>{error || "Este enlace no está disponible."}</p></div></main>;

  const publicTheme = {
    "--public-primary": profile.primary_color || "#16845c",
    "--public-secondary": profile.secondary_color || "#e5f3eb",
    "--public-background": profile.background_color || "#f2f7f4"
  } as React.CSSProperties;

  return (
    <main className={"public-booking-page theme-" + (profile.theme_style || "classic")} style={publicTheme}>
      <section className="public-booking-card">
        <header className="public-booking-brand"><span className="public-booking-mark">{profile.logo_url ? <img src={profile.logo_url} alt="" /> : "A"}</span><span>{profile.display_name}</span></header>
        {profile.cover_url && <div className="public-booking-cover"><img src={profile.cover_url} alt={"Imagen de " + profile.display_name} /></div>}
        <div className="public-business-heading">
          {profile.logo_url && <img src={profile.logo_url} alt={"Logo de " + profile.display_name} />}
          <p className="public-booking-eyebrow">{profile.category}</p>
          <h1>{profile.display_name}</h1>
          {profile.description && <p>{profile.description}</p>}
        </div>

        {success ? (
          <div className="public-booking-success">
            <div className="public-success-icon">✓</div>
            <h2>¡Recibimos tu solicitud!</h2>
            <p>{success}</p>
            {assignedStaff && <p>Profesional asignado: <strong>{assignedStaff}</strong></p>}
            <p>El negocio se comunicará contigo para confirmar el turno.</p>
            <button type="button" onClick={() => { setSuccess(""); setAssignedStaff(""); }}>Solicitar otro turno</button>
          </div>
        ) : profile.services.length === 0 ? (
          <div className="public-booking-empty">Este negocio todavía no tiene servicios disponibles para reservar.</div>
        ) : (
          <form className="public-booking-form" onSubmit={submitBooking}>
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

            <div className="public-booking-step"><span>{profile.team_mode === "team" && profile.staff.length > 0 ? "3" : "2"}</span><div><h2>Elegí fecha y horario</h2><p>Los horarios se actualizan según la disponibilidad real.</p></div></div>
            <label className="public-booking-field">Fecha
              <input type="date" value={date} min={minDate} max={maxDate} onChange={event => { setDate(event.target.value); setSelectedTime(""); }} required />
            </label>
            {loadingSlots ? <p className="public-booking-loading">Buscando horarios disponibles…</p> : uniqueTimes.length === 0 ? <p className="public-booking-empty">No hay horarios disponibles para esta fecha. Probá con otro día.</p> : (
              <div className="public-slot-grid">
                {uniqueTimes.map(time => <button type="button" key={time} className={selectedTime === time ? "selected" : ""} onClick={() => setSelectedTime(time)}>{time}</button>)}
              </div>
            )}

            <div className="public-booking-step"><span>{profile.team_mode === "team" && profile.staff.length > 0 ? "4" : "3"}</span><div><h2>Tus datos</h2><p>El negocio los utilizará para comunicarse contigo.</p></div></div>
            <label className="public-booking-field">Nombre y apellido<input value={customerName} onChange={event => setCustomerName(event.target.value)} maxLength={120} required placeholder="Tu nombre" /></label>
            <label className="public-booking-field">WhatsApp<input type="tel" inputMode="tel" autoComplete="tel" value={customerPhone} onChange={event => setCustomerPhone(event.target.value)} maxLength={40} required placeholder="Ej. +598 99 123 456" /><small>Usaremos este número para comunicarnos sobre tu reserva y enviarte avisos.</small></label>
            <label className="public-booking-field">Correo electrónico (opcional)<input type="email" value={customerEmail} onChange={event => setCustomerEmail(event.target.value)} maxLength={160} placeholder="tu@correo.com" /></label>
            <label className="public-booking-field">Mensaje (opcional)<textarea value={customerNote} onChange={event => setCustomerNote(event.target.value)} rows={3} maxLength={500} placeholder="Información adicional" /></label>
            {error && <p className="public-booking-error">{error}</p>}
            <button className="public-booking-submit" type="submit" disabled={saving || !selectedTime || !selectedService}>{saving ? "Enviando solicitud…" : "Solicitar reserva"}</button>
            <p className="public-booking-disclaimer">Tu turno quedará pendiente hasta que el negocio lo confirme.</p>
          </form>
        )}
        <footer className="public-booking-footer">Reservas online con AgendaMax</footer>
      </section>
    </main>
  );
}

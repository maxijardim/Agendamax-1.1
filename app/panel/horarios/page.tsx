"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createClient, SupabaseClient } from "@supabase/supabase-js";

type DayHours = {
  day_of_week: number;
  day_name: string;
  is_closed: boolean;
  open_time: string;
  close_time: string;
};

const dayNames = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"];

const defaultHours: DayHours[] = dayNames.map((day_name, day_of_week) => ({
  day_of_week,
  day_name,
  is_closed: day_of_week === 0,
  open_time: "09:00",
  close_time: "18:00"
}));

export default function HoursPage() {
  const router = useRouter();
  const [client, setClient] = useState<SupabaseClient | null>(null);
  const [businessId, setBusinessId] = useState("");
  const [businessName, setBusinessName] = useState("");
  const [hours, setHours] = useState<DayHours[]>(defaultHours);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  useEffect(() => {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    if (!url || !key) {
      setError("Falta configurar la conexión con Supabase.");
      setLoading(false);
      return;
    }
    const supabase = createClient(url, key);
    setClient(supabase);

    async function load() {
      const { data: sessionData } = await supabase.auth.getSession();
      const user = sessionData.session?.user;
      if (!user) {
        router.replace("/ingresar");
        return;
      }
      const { data: business, error: businessError } = await supabase
        .from("businesses")
        .select("id,name")
        .eq("owner_user_id", user.id)
        .limit(1)
        .maybeSingle();
      if (businessError || !business) {
        setError(businessError?.message || "No encontramos un negocio asociado a esta cuenta.");
        setLoading(false);
        return;
      }
      setBusinessId(business.id);
      setBusinessName(business.name);

      const { data, error: hoursError } = await supabase
        .from("business_hours")
        .select("day_of_week,is_closed,open_time,close_time")
        .eq("business_id", business.id)
        .order("day_of_week", { ascending: true });

      if (hoursError) {
        setError("No pudimos cargar los horarios: " + hoursError.message);
      } else if (data && data.length > 0) {
        setHours(defaultHours.map(day => {
          const saved = data.find(item => item.day_of_week === day.day_of_week);
          return saved ? {
            ...day,
            is_closed: saved.is_closed,
            open_time: saved.open_time ? String(saved.open_time).slice(0, 5) : "09:00",
            close_time: saved.close_time ? String(saved.close_time).slice(0, 5) : "18:00"
          } : day;
        }));
      }
      setLoading(false);
    }
    load();
  }, [router]);

  function updateDay(dayIndex: number, changes: Partial<DayHours>) {
    setHours(current => current.map(day => day.day_of_week === dayIndex ? { ...day, ...changes } : day));
    setMessage("");
    setError("");
  }

  async function saveHours() {
    if (!client || !businessId) return;
    for (const day of hours) {
      if (!day.is_closed && (!day.open_time || !day.close_time || day.close_time <= day.open_time)) {
        setError("Revisá " + day.day_name + ": la hora de cierre debe ser posterior a la de apertura.");
        return;
      }
    }
    setSaving(true);
    setError("");
    setMessage("");
    const rows = hours.map(day => ({
      business_id: businessId,
      day_of_week: day.day_of_week,
      is_closed: day.is_closed,
      open_time: day.is_closed ? null : day.open_time,
      close_time: day.is_closed ? null : day.close_time
    }));
    const { error: saveError } = await client
      .from("business_hours")
      .upsert(rows, { onConflict: "business_id,day_of_week" });
    if (saveError) {
      setError("No pudimos guardar los horarios: " + saveError.message);
    } else {
      setMessage("¡Horarios guardados correctamente!");
    }
    setSaving(false);
  }

  async function logout() {
    if (client) await client.auth.signOut();
    router.replace("/ingresar");
  }

  return (
    <main className="dashboard-page">
      <aside className="dashboard-sidebar">
        <Link href="/panel" className="dashboard-brand"><span className="brand-mark">A</span><span>AgendaMax<small>Panel de negocio</small></span></Link>
        <div className="sidebar-label">MENÚ PRINCIPAL</div>
        <Link className="sidebar-link" href="/panel">▦ Inicio</Link>
        <Link className="sidebar-link" href="/panel/servicios">✳ Mis servicios</Link>
        <Link className="sidebar-link active" href="/panel/horarios">◷ Horarios</Link>
        <a className="sidebar-link" href="/panel#agenda">▣ Agenda</a>
        <div className="sidebar-bottom"><div className="sidebar-help">Tu espacio es privado.<br/><span>Solo tu negocio administra estos horarios.</span></div><button className="logout-button" onClick={logout}>↪ Cerrar sesión</button></div>
      </aside>
      <section className="dashboard-main">
        <header className="dashboard-topbar"><div><span className="topbar-caption">ESPACIO DE TRABAJO</span><strong>{businessName || "Mi negocio"}</strong></div><div className="user-avatar">A</div></header>
        <div className="dashboard-content">
          <div className="welcome-row"><div><span className="welcome-kicker">CONFIGURACIÓN DEL NEGOCIO</span><h1>Horarios de atención</h1><p>Definí los días y las horas en que atendés.</p></div><Link className="services-back-link" href="/panel">Volver al panel</Link></div>
          {loading ? <div className="dashboard-message">Cargando tus horarios…</div> : error && !businessId ? <div className="dashboard-error">{error}</div> : <>
            <div className="hours-intro"><strong>Configuración semanal</strong><p>Marcá los días que abrís y establecé una hora de apertura y otra de cierre. Los días cerrados no estarán disponibles para reservas.</p></div>
            <div className="hours-list">
              {hours.map(day => <article className="hours-row" key={day.day_of_week}>
                <div className="hours-day"><strong>{day.day_name}</strong><label className="hours-closed"><input type="checkbox" checked={day.is_closed} onChange={e => updateDay(day.day_of_week, { is_closed: e.target.checked })}/> Cerrado</label></div>
                <label className="hours-time">Desde<input type="time" value={day.open_time} disabled={day.is_closed} onChange={e => updateDay(day.day_of_week, { open_time: e.target.value })}/></label>
                <label className="hours-time">Hasta<input type="time" value={day.close_time} disabled={day.is_closed} onChange={e => updateDay(day.day_of_week, { close_time: e.target.value })}/></label>
              </article>)}
            </div>
            {error && <p className="service-error hours-feedback">{error}</p>}
            {message && <p className="service-success hours-feedback">{message}</p>}
            <button className="register-submit hours-save" onClick={saveHours} disabled={saving}>{saving ? "Guardando…" : "Guardar horarios"}</button>
          </>}
          <div className="dashboard-footer">AgendaMax · Tu tiempo, organizado.</div>
        </div>
      </section>
    </main>
  );
}

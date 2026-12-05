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

type DayBreak = {
  id?: string;
  local_key: string;
  day_of_week: number;
  start_time: string;
  end_time: string;
};

const dayNames = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"];
const makeDefaultHours = (): DayHours[] => dayNames.map((day_name, day_of_week) => ({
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
  const [hours, setHours] = useState<DayHours[]>(makeDefaultHours);
  const [savedHours, setSavedHours] = useState<DayHours[]>(makeDefaultHours);
  const [breaks, setBreaks] = useState<DayBreak[]>([]);
  const [savedBreaks, setSavedBreaks] = useState<DayBreak[]>([]);
  const [editing, setEditing] = useState(false);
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

      const { data: hourRows, error: hoursError } = await supabase
        .from("business_hours")
        .select("id,day_of_week,is_closed,open_time,close_time")
        .eq("business_id", business.id)
        .order("day_of_week", { ascending: true });

      if (hoursError) {
        setError("No pudimos cargar los horarios: " + hoursError.message);
        setLoading(false);
        return;
      }

      const loadedHours = makeDefaultHours().map(day => {
        const saved = hourRows?.find(item => item.day_of_week === day.day_of_week);
        return saved ? {
          ...day,
          is_closed: saved.is_closed,
          open_time: saved.open_time ? String(saved.open_time).slice(0, 5) : "09:00",
          close_time: saved.close_time ? String(saved.close_time).slice(0, 5) : "18:00"
        } : day;
      });
      setHours(loadedHours);
      setSavedHours(loadedHours);

      const hourIds = (hourRows || []).map(item => item.id);
      if (hourIds.length) {
        const { data: breakRows, error: breaksError } = await supabase
          .from("business_hour_breaks")
          .select("id,business_hours_id,start_time,end_time")
          .in("business_hours_id", hourIds);
        if (breaksError) {
          setError("No pudimos cargar los descansos: " + breaksError.message);
          setLoading(false);
          return;
        }
        const loadedBreaks: DayBreak[] = (breakRows || []).map(item => {
          const parent = hourRows?.find(row => row.id === item.business_hours_id);
          return {
            id: item.id,
            local_key: item.id,
            day_of_week: parent?.day_of_week ?? 0,
            start_time: String(item.start_time).slice(0, 5),
            end_time: String(item.end_time).slice(0, 5)
          };
        });
        setBreaks(loadedBreaks);
        setSavedBreaks(loadedBreaks);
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

  function addBreak(dayIndex: number) {
    setBreaks(current => [...current, {
      local_key: "new-" + Date.now() + "-" + Math.random().toString(36).slice(2),
      day_of_week: dayIndex,
      start_time: "12:00",
      end_time: "13:00"
    }]);
    setMessage("");
  }

  function updateBreak(localKey: string, changes: Partial<DayBreak>) {
    setBreaks(current => current.map(item => item.local_key === localKey ? { ...item, ...changes } : item));
    setMessage("");
    setError("");
  }

  function removeBreak(localKey: string) {
    setBreaks(current => current.filter(item => item.local_key !== localKey));
    setMessage("");
  }

  function cancelEditing() {
    setHours(savedHours);
    setBreaks(savedBreaks);
    setEditing(false);
    setError("");
    setMessage("");
  }

  async function saveHours() {
    if (!client || !businessId) return;
    for (const day of hours) {
      if (!day.is_closed && (!day.open_time || !day.close_time || day.close_time <= day.open_time)) {
        setError("Revisá " + day.day_name + ": la hora de cierre debe ser posterior a la de apertura.");
        return;
      }
      const dayBreaks = breaks.filter(item => item.day_of_week === day.day_of_week);
      if (day.is_closed && dayBreaks.length) {
        setError("Quitá los descansos de " + day.day_name + " porque ese día está marcado como cerrado.");
        return;
      }
      const sorted = [...dayBreaks].sort((a, b) => a.start_time.localeCompare(b.start_time));
      for (let i = 0; i < sorted.length; i++) {
        const item = sorted[i];
        if (!item.start_time || !item.end_time || item.end_time <= item.start_time) {
          setError("Revisá los horarios de descanso del " + day.day_name + ".");
          return;
        }
        if (item.start_time < day.open_time || item.end_time > day.close_time) {
          setError("Los descansos del " + day.day_name + " deben estar dentro del horario de atención.");
          return;
        }
        if (i > 0 && item.start_time < sorted[i - 1].end_time) {
          setError("Hay descansos superpuestos el " + day.day_name + ".");
          return;
        }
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
      setSaving(false);
      return;
    }

    const { data: hourRows, error: lookupError } = await client
      .from("business_hours")
      .select("id,day_of_week")
      .eq("business_id", businessId);
    if (lookupError || !hourRows) {
      setError("Los horarios se guardaron, pero no pudimos asociar los descansos: " + (lookupError?.message || "error desconocido"));
      setSaving(false);
      return;
    }

    const breakRows = breaks.flatMap(item => {
      const parent = hourRows.find(row => row.day_of_week === item.day_of_week);
      if (!parent) return [];
      return [{
        ...(item.id ? { id: item.id } : {}),
        business_hours_id: parent.id,
        start_time: item.start_time,
        end_time: item.end_time
      }];
    });

    const keptIds = new Set(breaks.map(item => item.id).filter(Boolean));
    const removedIds = savedBreaks.filter(item => item.id && !keptIds.has(item.id)).map(item => item.id as string);
    if (removedIds.length) {
      const { error: deleteError } = await client.from("business_hour_breaks").delete().in("id", removedIds);
      if (deleteError) {
        setError("Los horarios se guardaron, pero no pudimos quitar algunos descansos: " + deleteError.message);
        setSaving(false);
        return;
      }
    }
    if (breakRows.length) {
      const { error: breakSaveError } = await client.from("business_hour_breaks").upsert(breakRows, { onConflict: "id" });
      if (breakSaveError) {
        setError("Los horarios se guardaron, pero no pudimos guardar los descansos: " + breakSaveError.message);
        setSaving(false);
        return;
      }
    }

    const { data: refreshedBreaks } = await client
      .from("business_hour_breaks")
      .select("id,business_hours_id,start_time,end_time")
      .in("business_hours_id", hourRows.map(row => row.id));
    const refreshed: DayBreak[] = (refreshedBreaks || []).map(item => {
      const parent = hourRows.find(row => row.id === item.business_hours_id);
      return {
        id: item.id,
        local_key: item.id,
        day_of_week: parent?.day_of_week ?? 0,
        start_time: String(item.start_time).slice(0, 5),
        end_time: String(item.end_time).slice(0, 5)
      };
    });
    setSavedHours(hours);
    setBreaks(refreshed);
    setSavedBreaks(refreshed);
    setEditing(false);
    setMessage("¡Horarios y descansos guardados correctamente!");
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
          <div className="welcome-row"><div><span className="welcome-kicker">CONFIGURACIÓN DEL NEGOCIO</span><h1>Horarios de atención</h1><p>Definí los días, las horas de atención y los descansos.</p></div><Link className="services-back-link" href="/panel">Volver al panel</Link></div>
          {loading ? <div className="dashboard-message">Cargando tus horarios…</div> : error && !businessId ? <div className="dashboard-error">{error}</div> : <>
            <div className="hours-intro"><strong>Configuración semanal</strong><p>Elegí los días de atención. Podés agregar todos los descansos que necesites y definir libremente sus horarios. Los descansos no estarán disponibles para reservas.</p></div>
            <div className="hours-list">
              {hours.map(day => {
                const dayBreaks = breaks.filter(item => item.day_of_week === day.day_of_week);
                return <article className="hours-row hours-row-expanded" key={day.day_of_week}>
                  <div className="hours-day"><strong>{day.day_name}</strong><label className="hours-closed"><input type="checkbox" checked={day.is_closed} disabled={!editing} onChange={e => updateDay(day.day_of_week, { is_closed: e.target.checked })}/> Cerrado</label></div>
                  <label className="hours-time">Desde<input type="time" value={day.open_time} disabled={!editing || day.is_closed} onChange={e => updateDay(day.day_of_week, { open_time: e.target.value })}/></label>
                  <label className="hours-time">Hasta<input type="time" value={day.close_time} disabled={!editing || day.is_closed} onChange={e => updateDay(day.day_of_week, { close_time: e.target.value })}/></label>
                  <div className="hours-breaks">
                    <div className="hours-break-heading"><strong>Descansos</strong>{editing && !day.is_closed && <button type="button" className="hours-add-break" onClick={() => addBreak(day.day_of_week)}>+ Agregar descanso</button>}</div>
                    {dayBreaks.length === 0 ? <p className="hours-no-break">Sin descansos configurados.</p> : dayBreaks.map(item => <div className="hours-break-item" key={item.local_key}>
                      <label className="hours-time">Desde<input type="time" value={item.start_time} disabled={!editing} onChange={e => updateBreak(item.local_key, { start_time: e.target.value })}/></label>
                      <label className="hours-time">Hasta<input type="time" value={item.end_time} disabled={!editing} onChange={e => updateBreak(item.local_key, { end_time: e.target.value })}/></label>
                      {editing && <button type="button" className="hours-remove-break" onClick={() => removeBreak(item.local_key)}>Quitar</button>}
                    </div>)}
                  </div>
                </article>;
              })}
            </div>
            {error && <p className="service-error hours-feedback">{error}</p>}
            {message && <p className="service-success hours-feedback">{message}</p>}
            <div className="hours-actions">
              {!editing ? <button className="register-submit hours-save" onClick={() => { setEditing(true); setMessage(""); }}>Editar horarios</button> : <>
                <button className="register-submit hours-save" onClick={saveHours} disabled={saving}>{saving ? "Guardando…" : "Guardar cambios"}</button>
                <button className="service-cancel" onClick={cancelEditing} disabled={saving}>Cancelar</button>
              </>}
            </div>
          </>}
          <div className="dashboard-footer">AgendaMax · Tu tiempo, organizado.</div>
        </div>
      </section>
    </main>
  );
}

"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createClient, SupabaseClient } from "@supabase/supabase-js";

type Staff = { id: string; full_name: string; role_title: string | null; color: string; is_active: boolean };
type StaffDay = { day_of_week: number; day_name: string; is_closed: boolean; open_time: string; close_time: string };
const dayNames = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"];
const defaults = (): StaffDay[] => dayNames.map((day_name, day_of_week) => ({ day_of_week, day_name, is_closed: day_of_week === 0, open_time: "09:00", close_time: "18:00" }));

export default function StaffPage() {
  const router = useRouter();
  const [client, setClient] = useState<SupabaseClient | null>(null);
  const [businessId, setBusinessId] = useState("");
  const [businessName, setBusinessName] = useState("");
  const [mode, setMode] = useState<"solo" | "team">("solo");
  const [staff, setStaff] = useState<Staff[]>([]);
  const [name, setName] = useState("");
  const [role, setRole] = useState("");
  const [color, setColor] = useState("#16845c");
  const [editingId, setEditingId] = useState("");
  const [selectedStaff, setSelectedStaff] = useState("");
  const [hours, setHours] = useState<StaffDay[]>(defaults);
  const [showHours, setShowHours] = useState(false);
  const [showStaffForm, setShowStaffForm] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  useEffect(() => {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    if (!url || !key) { setError("Falta configurar la conexión con Supabase."); setLoading(false); return; }
    const supabase = createClient(url, key);
    setClient(supabase);
    async function load() {
      const { data: sessionData } = await supabase.auth.getSession();
      const user = sessionData.session?.user;
      if (!user) { router.replace("/ingresar"); return; }
      const { data: business, error: businessError } = await supabase.from("businesses").select("id,name").eq("owner_user_id", user.id).limit(1).maybeSingle();
      if (businessError || !business) { setError(businessError?.message || "No encontramos tu negocio."); setLoading(false); return; }
      setBusinessId(business.id); setBusinessName(business.name);
      const [settings, people] = await Promise.all([
        supabase.from("business_staff_settings").select("team_mode").eq("business_id", business.id).maybeSingle(),
        supabase.from("staff_members").select("id,full_name,role_title,color,is_active").eq("business_id", business.id).order("display_order").order("full_name")
      ]);
      if (settings.error || people.error) { setError("No pudimos cargar el equipo: " + (settings.error?.message || people.error?.message)); setLoading(false); return; }
      setMode((settings.data?.team_mode || "solo") as "solo" | "team");
      const members = (people.data || []) as Staff[];
      setStaff(members);
      if (members.length) { setSelectedStaff(members[0].id); await loadHours(supabase, business.id, members[0].id); }
      setLoading(false);
    }
    async function loadHours(supabase: SupabaseClient, business: string, staffId: string) {
      const { data, error: hoursError } = await supabase.from("staff_working_hours").select("day_of_week,is_closed,open_time,close_time").eq("business_id", business).eq("staff_id", staffId);
      if (hoursError) { setError("No pudimos cargar los horarios: " + hoursError.message); return; }
      setHours(defaults().map(day => {
        const row = data?.find(item => item.day_of_week === day.day_of_week);
        return row ? { ...day, is_closed: row.is_closed, open_time: row.open_time ? String(row.open_time).slice(0,5) : "09:00", close_time: row.close_time ? String(row.close_time).slice(0,5) : "18:00" } : day;
      }));
    }
    load();
  }, [router]);

  async function chooseStaff(id: string) {
    setSelectedStaff(id);
    setShowHours(true);
    if (!client || !businessId) return;
    await loadStaffHours(id);
  }
  async function loadStaffHours(id: string) {
    if (!client || !businessId) return;
    const { data, error: e } = await client.from("staff_working_hours").select("day_of_week,is_closed,open_time,close_time").eq("business_id", businessId).eq("staff_id", id);
    if (e) { setError("No pudimos cargar los horarios: " + e.message); return; }
    setHours(defaults().map(day => {
      const row = data?.find(item => item.day_of_week === day.day_of_week);
      return row ? { ...day, is_closed: row.is_closed, open_time: row.open_time ? String(row.open_time).slice(0,5) : "09:00", close_time: row.close_time ? String(row.close_time).slice(0,5) : "18:00" } : day;
    }));
  }
  async function saveMode(next: "solo" | "team") {
    if (!client || !businessId) return;
    setSaving(true); setError(""); setMessage("");
    const { error: e } = await client.from("business_staff_settings").upsert({ business_id: businessId, team_mode: next }, { onConflict: "business_id" });
    if (e) setError("No pudimos guardar la modalidad: " + e.message);
    else { setMode(next); setMessage("Modalidad de trabajo guardada."); }
    setSaving(false);
  }
  function resetForm() { setName(""); setRole(""); setColor("#16845c"); setEditingId(""); setShowStaffForm(false); }
  async function saveStaff(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!client || !businessId || !name.trim()) return;
    setSaving(true); setError(""); setMessage("");
    const values = { business_id: businessId, full_name: name.trim(), role_title: role.trim() || null, color };
    const result = editingId
      ? await client.from("staff_members").update(values).eq("id", editingId).eq("business_id", businessId)
      : await client.from("staff_members").insert(values).select("id").single();
    if (result.error) setError("No pudimos guardar el profesional: " + result.error.message);
    else {
      const newStaffId = !editingId ? result.data?.id : editingId;
      const { data, error: reloadError } = await client.from("staff_members").select("id,full_name,role_title,color,is_active").eq("business_id", businessId).order("display_order").order("full_name");
      if (reloadError) setError("El profesional se guardó, pero no pudimos actualizar la lista: " + reloadError.message);
      else {
        const list = (data || []) as Staff[];
        setStaff(list);
        if (newStaffId && list.some(person => person.id === newStaffId)) {
          setSelectedStaff(newStaffId);
          setShowHours(false);
          await loadStaffHours(newStaffId);
        }
        resetForm();
        setMessage(editingId ? "Profesional actualizado." : "Profesional agregado.");
      }
    }
    setSaving(false);
  }
  async function saveHours() {
    if (!client || !businessId || !selectedStaff) return;
    for (const day of hours) if (!day.is_closed && (!day.open_time || !day.close_time || day.close_time <= day.open_time)) { setError("Revisá " + day.day_name + ": el cierre debe ser posterior a la apertura."); return; }
    setSaving(true); setError(""); setMessage("");
    const rows = hours.map(day => ({ business_id: businessId, staff_id: selectedStaff, day_of_week: day.day_of_week, is_closed: day.is_closed, open_time: day.is_closed ? null : day.open_time, close_time: day.is_closed ? null : day.close_time }));
    const { error: e } = await client.from("staff_working_hours").upsert(rows, { onConflict: "staff_id,day_of_week" });
    if (e) setError("No pudimos guardar los horarios: " + e.message); else { setMessage("Horarios del profesional guardados."); setShowHours(false); }
    setSaving(false);
  }
  async function toggleActive(person: Staff) {
    if (!client || !businessId) return;
    const { error: e } = await client.from("staff_members").update({ is_active: !person.is_active }).eq("id", person.id).eq("business_id", businessId);
    if (e) setError(e.message); else setStaff(list => list.map(p => p.id === person.id ? { ...p, is_active: !p.is_active } : p));
  }
  async function removeStaff(person: Staff) {
    if (!client || !businessId || !window.confirm("¿Eliminar a " + person.full_name + "? Los turnos históricos conservarán sus datos, pero perderán la asignación al profesional.")) return;
    const { error: e } = await client.from("staff_members").delete().eq("id", person.id).eq("business_id", businessId);
    if (e) setError("No se pudo eliminar: " + e.message);
    else { const list = staff.filter(p => p.id !== person.id); setStaff(list); if (selectedStaff === person.id) { setSelectedStaff(list[0]?.id || ""); setHours(defaults()); if (list[0]) await loadStaffHours(list[0].id); } setMessage("Profesional eliminado."); }
  }
  async function editStaff(person: Staff) { setEditingId(person.id); setName(person.full_name); setRole(person.role_title || ""); setColor(person.color); setShowStaffForm(true); }
  async function logout() { if (client) await client.auth.signOut(); router.replace("/ingresar"); }

  return <main className="dashboard-page">
    <aside className="dashboard-sidebar">
      <Link href="/panel" className="dashboard-brand"><span className="brand-mark">A</span><span>AgendaMax<small>Panel de negocio</small></span></Link>
      <div className="sidebar-label">MENÚ PRINCIPAL</div>
      <Link className="sidebar-link" href="/panel">▦ Inicio</Link><Link className="sidebar-link" href="/panel/agenda">▣ Agenda</Link>
      <Link className="sidebar-link" href="/panel/servicios">✳ Mis servicios</Link><Link className="sidebar-link" href="/panel/horarios">◷ Horarios</Link>
      <Link className="sidebar-link active" href="/panel/personal">♙ Personal y profesionales</Link>
      <Link className="sidebar-link" href="/panel/excepciones">▣ Excepciones y cierres</Link>
      <div className="sidebar-bottom"><div className="sidebar-help">Administración del equipo.<br/><span>Los profesionales no necesitan iniciar sesión.</span></div><button className="logout-button" onClick={logout}>↪ Cerrar sesión</button></div>
    </aside>
    <section className="dashboard-main"><header className="dashboard-topbar"><div><span className="topbar-caption">ESPACIO DE TRABAJO</span><strong>{businessName || "Mi negocio"}</strong></div><div className="user-avatar">A</div></header>
      <div className="dashboard-content">
        <div className="welcome-row"><div><span className="welcome-kicker">CONFIGURACIÓN DEL NEGOCIO</span><h1>Personal y profesionales</h1><p>Configurá si trabajás solo o si tenés un equipo.</p></div><Link className="services-back-link" href="/panel">Volver al panel</Link></div>
        {loading ? <div className="dashboard-message">Cargando configuración…</div> : error && !businessId ? <div className="dashboard-error">{error}</div> : <>
          <section className="service-form staff-mode-card"><h2>¿Cómo trabaja tu negocio?</h2><p>Esta elección determina cómo se organizarán las columnas de tu agenda.</p><div className="staff-mode-options">
            <button type="button" className={mode === "solo" ? "staff-mode-option selected" : "staff-mode-option"} onClick={() => saveMode("solo")} disabled={saving}><strong>Trabajo solo</strong><span>Una sola agenda para todos mis turnos.</span></button>
            <button type="button" className={mode === "team" ? "staff-mode-option selected" : "staff-mode-option"} onClick={() => saveMode("team")} disabled={saving}><strong>Tengo un equipo</strong><span>Agrego profesionales y asigno sus horarios.</span></button>
          </div></section>
          {mode === "team" && <>
            {!showStaffForm && <button type="button" className="register-submit staff-add-button" onClick={() => { setEditingId(""); setShowStaffForm(true); }}>+ Agregar profesional</button>}
            {showStaffForm && <form className="service-form" onSubmit={saveStaff}><h2>{editingId ? "Editar profesional" : "Agregar profesional"}</h2>
              <label>Nombre y apellido<input value={name} onChange={e => setName(e.target.value)} placeholder="Ej.: María González" required maxLength={100}/></label>
              <label>Especialidad o función (opcional)<input value={role} onChange={e => setRole(e.target.value)} placeholder="Ej.: Peluquera"/></label>
              <label className="staff-color-field">Color en la agenda<span className="staff-color-picker"><input type="color" aria-label="Elegir color del profesional" value={color} onChange={e => setColor(e.target.value)} /></span></label>
              <div className="service-form-actions"><button className="register-submit" disabled={saving}>{saving ? "Guardando…" : editingId ? "Guardar cambios" : "Agregar profesional"}</button><button type="button" className="service-cancel" onClick={resetForm}>Cancelar</button></div>
            </form>}
            <div className="dashboard-section-heading"><div><h2>Equipo de {businessName}</h2><p>Solo el dueño administra este equipo.</p></div></div>
            {staff.length === 0 ? <div className="service-empty"><strong>Todavía no agregaste profesionales</strong><p>Agregá la primera persona para configurar su agenda.</p></div> : <div className="service-list">{staff.map(person => <article className="service-item" key={person.id}><div className="service-item-main"><strong>{person.full_name}</strong><small>{person.role_title || "Profesional"} · {person.is_active ? "Activo" : "Inactivo"}</small></div><span className="staff-color-dot" style={{background:person.color}}/><div className="service-item-actions"><button type="button" onClick={() => { if (selectedStaff === person.id && showHours) setShowHours(false); else void chooseStaff(person.id); }}>{selectedStaff === person.id && showHours ? "Ocultar horarios" : "Editar horarios"}</button><button type="button" onClick={() => editStaff(person)}>Editar</button><button type="button" onClick={() => toggleActive(person)}>{person.is_active ? "Desactivar" : "Activar"}</button><button type="button" className="service-delete" onClick={() => removeStaff(person)}>Eliminar</button></div></article>)}</div>}
            {selectedStaff && showHours && <section className="service-form staff-hours-card"><h2>Horarios de trabajo</h2><label>Profesional<select value={selectedStaff} onChange={e => chooseStaff(e.target.value)}>{staff.map(person => <option key={person.id} value={person.id}>{person.full_name}</option>)}</select></label><p>Definí los días y el horario individual de atención.</p><div className="staff-hours-list">{hours.map(day => <div className="staff-hours-row" key={day.day_of_week}><strong>{day.day_name}</strong><label className="hours-closed"><input type="checkbox" checked={day.is_closed} onChange={e => setHours(list => list.map(d => d.day_of_week === day.day_of_week ? {...d,is_closed:e.target.checked} : d))}/> Cerrado</label><input aria-label={day.day_name + " desde"} type="time" value={day.open_time} disabled={day.is_closed} onChange={e => setHours(list => list.map(d => d.day_of_week === day.day_of_week ? {...d,open_time:e.target.value} : d))}/><input aria-label={day.day_name + " hasta"} type="time" value={day.close_time} disabled={day.is_closed} onChange={e => setHours(list => list.map(d => d.day_of_week === day.day_of_week ? {...d,close_time:e.target.value} : d))}/></div>)}</div><button type="button" className="register-submit hours-save" onClick={saveHours} disabled={saving}>{saving ? "Guardando…" : "Guardar horarios"}</button></section>}
          </>}
          {mode === "solo" && <div className="service-empty"><strong>Tu negocio está configurado para una sola persona.</strong><p>La agenda mostrará una única columna. Si incorporás empleados, cambiá a «Tengo un equipo» para agregarlos y definir sus horarios.</p></div>}
          {error && <p className="service-error hours-feedback">{error}</p>}{message && <p className="service-success hours-feedback">{message}</p>}
        </>}
        <div className="dashboard-footer">AgendaMax · Tu tiempo, organizado.</div>
      </div>
    </section>
  </main>;
}

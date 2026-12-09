"use client";

import { FormEvent, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createClient, SupabaseClient } from "@supabase/supabase-js";

type Service = { id: string; name: string; duration_minutes: number; price: number; is_active: boolean };
type AppointmentStatus = "pending" | "confirmed" | "rejected" | "canceled" | "completed";
type StaffMember = { id: string; full_name: string; role_title: string | null; color: string; is_active: boolean };
type Appointment = {
  id: string;
  service_id: string;
  staff_id: string | null;
  customer_name: string;
  customer_email: string | null;
  customer_phone: string;
  starts_at: string;
  ends_at: string;
  status: AppointmentStatus;
  customer_note: string | null;
};
const statusLabels: Record<AppointmentStatus, string> = {
  pending: "Pendiente",
  confirmed: "Confirmado",
  rejected: "Rechazado",
  canceled: "Cancelado",
  completed: "Atendido"
};
const todayLocal = () => {
  const now = new Date();
  const offset = now.getTimezoneOffset();
  return new Date(now.getTime() - offset * 60000).toISOString().slice(0, 10);
};
const localDayStart = (date: string) => new Date(date + "T00:00:00");
const formatTime = (value: string) => new Date(value).toLocaleTimeString("es-UY", { hour: "2-digit", minute: "2-digit" });
const formatDateLong = (value: string) => localDayStart(value).toLocaleDateString("es-UY", { weekday: "long", day: "numeric", month: "long", year: "numeric" });

export default function AgendaPage() {
  const router = useRouter();
  const [client, setClient] = useState<SupabaseClient | null>(null);
  const [businessId, setBusinessId] = useState("");
  const [businessName, setBusinessName] = useState("");
  const [services, setServices] = useState<Service[]>([]);
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [teamMode, setTeamMode] = useState<"solo" | "team">("solo");
  const [staffMembers, setStaffMembers] = useState<StaffMember[]>([]);
  const [selectedStaffId, setSelectedStaffId] = useState("");
  const [date, setDate] = useState(todayLocal);
  const [viewMode, setViewMode] = useState<"month" | "week" | "day">("month");
  const weekViewRef = useRef<HTMLDivElement | null>(null);
  const [search, setSearch] = useState("");
  const [serviceId, setServiceId] = useState("");
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [customerEmail, setCustomerEmail] = useState("");
  const [startTime, setStartTime] = useState("09:00");
  const [customerNote, setCustomerNote] = useState("");
  const [showForm, setShowForm] = useState(false);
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
    async function loadBusiness() {
      const { data: sessionData } = await supabase.auth.getSession();
      const user = sessionData.session?.user;
      if (!user) { router.replace("/ingresar"); return; }
      const { data: business, error: businessError } = await supabase
        .from("businesses").select("id,name").eq("owner_user_id", user.id).limit(1).maybeSingle();
      if (businessError || !business) {
        setError(businessError?.message || "No encontramos un negocio asociado a esta cuenta.");
        setLoading(false);
        return;
      }
      setBusinessId(business.id);
      setBusinessName(business.name);
      const [serviceResult, settingsResult, staffResult] = await Promise.all([
        supabase.from("services").select("id,name,duration_minutes,price,is_active")
          .eq("business_id", business.id).eq("is_active", true).order("name"),
        supabase.from("business_staff_settings").select("team_mode").eq("business_id", business.id).maybeSingle(),
        supabase.from("staff_members").select("id,full_name,role_title,color,is_active")
          .eq("business_id", business.id).order("display_order").order("full_name")
      ]);
      if (serviceResult.error) setError("No pudimos cargar los servicios: " + serviceResult.error.message);
      if (settingsResult.error) setError("No pudimos cargar la modalidad del negocio: " + settingsResult.error.message);
      if (staffResult.error) setError("No pudimos cargar los profesionales: " + staffResult.error.message);
      setServices((serviceResult.data || []) as Service[]);
      if (serviceResult.data?.length) setServiceId(serviceResult.data[0].id);
      setTeamMode((settingsResult.data?.team_mode || "solo") as "solo" | "team");
      const members = (staffResult.data || []) as StaffMember[];
      setStaffMembers(members);
      if (members.some(person => person.is_active)) setSelectedStaffId(members.find(person => person.is_active)!.id);
      setLoading(false);
    }
    loadBusiness();
  }, [router]);

  useEffect(() => {
    if (viewMode === "month") return;
    const handleOutsideClick = (event: MouseEvent) => {
      const target = event.target as Node | null;
      if (target && weekViewRef.current && !weekViewRef.current.contains(target)) {
        setViewMode(viewMode === "day" ? "week" : "month");
      }
    };
    document.addEventListener("mousedown", handleOutsideClick);
    return () => document.removeEventListener("mousedown", handleOutsideClick);
  }, [viewMode]);

  useEffect(() => {
    if (!client || !businessId || !date) return;
    async function loadAppointments() {
      setLoading(true);
      const selected = localDayStart(date);
      const rangeStart = new Date(selected);
      const rangeEnd = new Date(selected);
      if (viewMode === "month") {
        rangeStart.setDate(1); rangeStart.setDate(rangeStart.getDate() - ((rangeStart.getDay() + 6) % 7));
        rangeEnd.setTime(rangeStart.getTime()); rangeEnd.setDate(rangeEnd.getDate() + 42);
      } else if (viewMode === "week") {
        rangeStart.setDate(rangeStart.getDate() - ((rangeStart.getDay() + 6) % 7));
        rangeEnd.setTime(rangeStart.getTime()); rangeEnd.setDate(rangeEnd.getDate() + 7);
      } else { rangeEnd.setDate(rangeEnd.getDate() + 1); }
      const { data, error: loadError } = await client!
        .from("appointments")
        .select("id,service_id,staff_id,customer_name,customer_email,customer_phone,starts_at,ends_at,status,customer_note")
        .eq("business_id", businessId)
        .gte("starts_at", rangeStart.toISOString())
        .lt("starts_at", rangeEnd.toISOString())
        .order("starts_at", { ascending: true });
      if (loadError) setError("No pudimos cargar la agenda: " + loadError.message);
      else setAppointments((data || []) as Appointment[]);
      setLoading(false);
    }
    loadAppointments();
  }, [client, businessId, date, viewMode]);

  async function refreshAppointments() {
    if (!client || !businessId) return;
    const selected = localDayStart(date);
    const start = new Date(selected); const end = new Date(selected);
    if (viewMode === "month") { start.setDate(1); start.setDate(start.getDate()-((start.getDay()+6)%7)); end.setTime(start.getTime()); end.setDate(end.getDate()+42); }
    else if (viewMode === "week") { start.setDate(start.getDate()-((start.getDay()+6)%7)); end.setTime(start.getTime()); end.setDate(end.getDate()+7); }
    else end.setDate(end.getDate()+1);
    const { data, error: loadError } = await client.from("appointments")
      .select("id,service_id,staff_id,customer_name,customer_email,customer_phone,starts_at,ends_at,status,customer_note")
      .eq("business_id", businessId).gte("starts_at", start.toISOString()).lt("starts_at", end.toISOString())
      .order("starts_at", { ascending: true });
    if (loadError) setError("No pudimos actualizar la agenda: " + loadError.message);
    else setAppointments((data || []) as Appointment[]);
  }

  async function createAppointment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!client || !businessId) return;
    const selectedService = services.find(item => item.id === serviceId);
    if (!selectedService || !customerName.trim() || !customerPhone.trim() || !startTime) {
      setError("Completá el cliente, el teléfono, el servicio y la hora.");
      return;
    }
    const start = new Date(date + "T" + startTime);
    if (Number.isNaN(start.getTime())) {
      setError("La fecha o la hora no son válidas.");
      return;
    }
    const end = new Date(start.getTime() + selectedService.duration_minutes * 60000);
    if (teamMode === "team" && !selectedStaffId) {
      setError("Primero agregá y activá un profesional en Personal y profesionales.");
      return;
    }
    const assignedStaffId = teamMode === "team" ? selectedStaffId : null;
    const hasConflict = appointments.some(item => {
      if (item.status !== "pending" && item.status !== "confirmed") return false;
      if (teamMode === "team" && item.staff_id !== assignedStaffId) return false;
      const existingStart = new Date(item.starts_at).getTime();
      const existingEnd = new Date(item.ends_at).getTime();
      return start.getTime() < existingEnd && end.getTime() > existingStart;
    });
    if (hasConflict) {
      setError("Ese horario se superpone con otro turno pendiente o confirmado.");
      return;
    }
    setSaving(true);
    setError("");
    setMessage("");
    const { error: insertError } = await client.from("appointments").insert({
      business_id: businessId,
      service_id: selectedService.id,
      staff_id: assignedStaffId,
      customer_name: customerName.trim(),
      customer_phone: customerPhone.trim(),
      customer_email: customerEmail.trim() || null,
      starts_at: start.toISOString(),
      ends_at: end.toISOString(),
      status: "confirmed",
      customer_note: customerNote.trim() || null
    });
    if (insertError) setError("No pudimos guardar el turno: " + insertError.message);
    else {
      setMessage("Turno agregado a la agenda.");
      setCustomerName(""); setCustomerPhone(""); setCustomerEmail(""); setCustomerNote("");
      setStartTime("09:00"); setShowForm(false);
      await refreshAppointments();
    }
    setSaving(false);
  }

  async function changeStatus(appointment: Appointment, status: AppointmentStatus) {
    if (!client || !businessId) return;
    if (status === "completed") {
      const attended = window.confirm("¿Confirmás que " + appointment.customer_name + " asistió y fue atendido/a?");
      if (!attended) return;
    }
    if (status === "canceled") {
      const canceled = window.confirm("¿Querés cancelar el turno de " + appointment.customer_name + "? El horario volverá a quedar disponible.");
      if (!canceled) return;
    }
    setError(""); setMessage("");
    const { error: updateError } = await client.from("appointments").update({ status })
      .eq("id", appointment.id).eq("business_id", businessId);
    if (updateError) setError("No pudimos actualizar el turno: " + updateError.message);
    else {
      if (status === "confirmed" || status === "canceled") {
        void fetch("/api/whatsapp/process", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ appointment_id: appointment.id })
        }).catch(() => undefined);
      }
      setAppointments(current => current.map(item => item.id === appointment.id ? { ...item, status } : item));
      setMessage(status === "completed" ? "Cliente marcado como atendido." : status === "canceled" ? "Turno cancelado. El horario quedó liberado." : "Estado del turno actualizado.");
    }
  }

  async function logout() {
    if (client) await client.auth.signOut();
    router.replace("/ingresar");
  }

  const filteredAppointments = appointments.filter(item =>
    (item.customer_name + " " + item.customer_phone).toLocaleLowerCase().includes(search.toLocaleLowerCase())
  );
  const activeCount = appointments.filter(item => item.status === "pending" || item.status === "confirmed").length;
  const pendingCount = appointments.filter(item => item.status === "pending").length;
  const confirmedCount = appointments.filter(item => item.status === "confirmed").length;
  const selectedDate = localDayStart(date);
  const weekStart = new Date(selectedDate); weekStart.setDate(weekStart.getDate()-((weekStart.getDay()+6)%7));
  const weekDays = Array.from({length:7},(_,index)=>{const day=new Date(weekStart);day.setDate(day.getDate()+index);return day;});
  const monthStart = new Date(selectedDate.getFullYear(),selectedDate.getMonth(),1);
  const calendarStart = new Date(monthStart); calendarStart.setDate(calendarStart.getDate()-((calendarStart.getDay()+6)%7));
  const calendarDays = Array.from({length:42},(_,index)=>{const day=new Date(calendarStart);day.setDate(day.getDate()+index);return day;});
  const visibleAppointments = filteredAppointments.filter(item=>item.status!=="rejected"&&item.status!=="canceled");
  const timelineStartHour=7, timelineEndHour=22, pixelsPerMinute=1.15;
  const timelineHeight=(timelineEndHour-timelineStartHour)*60*pixelsPerMinute;
  const hourTicks=Array.from({length:timelineEndHour-timelineStartHour+1},(_,index)=>timelineStartHour+index);
  const movePeriod=(direction:number)=>{const next=localDayStart(date);if(viewMode==="month"){next.setDate(1);next.setMonth(next.getMonth()+direction);}else if(viewMode==="week")next.setDate(next.getDate()+7*direction);else next.setDate(next.getDate()+direction);setDate(todayLocalDateString(next));};

  return (
    <main className="dashboard-page">
      <aside className="dashboard-sidebar">
        <Link href="/panel" className="dashboard-brand"><span className="brand-mark">A</span><span>AgendaMax<small>Panel de negocio</small></span></Link>
        <div className="sidebar-label">MENÚ PRINCIPAL</div>
        <Link className="sidebar-link" href="/panel">▦ Inicio</Link>
        <Link className="sidebar-link active" href="/panel/agenda">▣ Agenda</Link>
        <Link className="sidebar-link" href="/panel/servicios">✳ Mis servicios</Link>
        <Link className="sidebar-link" href="/panel/horarios">◷ Horarios</Link>
        <Link className="sidebar-link" href="/panel/excepciones">▣ Excepciones y cierres</Link>
        <div className="sidebar-bottom"><div className="sidebar-help">Tu espacio es privado.<br/><span>Solo tu negocio administra estos turnos.</span></div><button className="logout-button" onClick={logout}>↪ Cerrar sesión</button></div>
      </aside>
      <section className="dashboard-main">
        <header className="dashboard-topbar"><div><span className="topbar-caption">ESPACIO DE TRABAJO</span><strong>{businessName || "Mi negocio"}</strong></div><div className="user-avatar">A</div></header>
        <div className="dashboard-content">
          <div className="welcome-row"><div><span className="welcome-kicker">ORGANIZACIÓN DE TURNOS</span><h1>Mi agenda</h1><p>Consultá, registrá y administrá las reservas de tu negocio.</p></div><Link className="services-back-link" href="/panel">Volver al panel</Link></div>
          <div className="agenda-toolbar agenda-toolbar-calendar">
            <div className="agenda-date-controls">
              <button type="button" aria-label="Período anterior" onClick={()=>movePeriod(-1)}>‹</button>
              <strong className="agenda-period-title">{viewMode==="month"?selectedDate.toLocaleDateString("es-UY",{month:"long",year:"numeric"}):viewMode==="week"?weekDays[0].toLocaleDateString("es-UY",{day:"numeric",month:"short"})+" – "+weekDays[6].toLocaleDateString("es-UY",{day:"numeric",month:"long",year:"numeric"}):selectedDate.toLocaleDateString("es-UY",{weekday:"long",day:"numeric",month:"long",year:"numeric"})}</strong>
              <button type="button" aria-label="Período siguiente" onClick={()=>movePeriod(1)}>›</button>
              <button type="button" onClick={()=>{setDate(todayLocal());setViewMode("month");}}>Hoy</button>
              <input aria-label="Elegir fecha" type="date" value={date} onChange={e=>{setDate(e.target.value);setViewMode("week");}}/>
            </div>
            <div className="agenda-toolbar-actions"><div className="agenda-view-switch"><button type="button" className={viewMode==="month"?"selected":""} onClick={()=>setViewMode("month")}>Mes</button><button type="button" className={viewMode==="week"?"selected":""} onClick={()=>setViewMode("week")}>Semana</button><button type="button" className={viewMode==="day"?"selected":""} onClick={()=>setViewMode("day")}>Día</button></div><button type="button" className="agenda-add-button" onClick={()=>{setShowForm(v=>!v);setError("");setMessage("");}}>＋ Nuevo turno</button></div>
          </div>
          <div className="agenda-day-heading"><div><h2>{viewMode==="month"?selectedDate.toLocaleDateString("es-UY",{month:"long",year:"numeric"}):viewMode==="week"?"Semana del "+weekDays[0].toLocaleDateString("es-UY",{day:"numeric",month:"long"}):selectedDate.toLocaleDateString("es-UY",{weekday:"long",day:"numeric",month:"long"})}</h2><p>{appointments.length} turnos en total</p></div><input className="agenda-search" value={search} onChange={e=>setSearch(e.target.value)} placeholder="Buscar cliente o teléfono"/></div>
          <div className="agenda-status-summary">
            <span className="agenda-status-key"><i className="key-confirmed" />Confirmados <strong>{confirmedCount}</strong></span>
            <span className="agenda-status-key"><i className="key-pending" />Pendientes de confirmación <strong>{pendingCount}</strong></span>
            <span className="agenda-status-key"><i className="key-other" />Otros <strong>{appointments.length - activeCount}</strong></span>
          </div>
          {showForm && <form className="agenda-form" onSubmit={createAppointment}>
            <h2>Registrar un turno</h2>
            {services.length === 0 ? <p className="agenda-hint">Primero tenés que crear y activar al menos un servicio en <Link href="/panel/servicios">Mis servicios</Link>.</p> : teamMode === "team" && staffMembers.length === 0 ? <p className="agenda-hint">Todavía no hay profesionales activos. Agregalos en <Link href="/panel/personal">Personal y profesionales</Link>.</p> : <>
              <div className="agenda-form-grid">
                <label>Nombre del cliente<input value={customerName} onChange={e => setCustomerName(e.target.value)} required maxLength={120} placeholder="Nombre y apellido"/></label>
                <label>Teléfono<input value={customerPhone} onChange={e => setCustomerPhone(e.target.value)} required maxLength={40} placeholder="Celular de contacto"/></label>
                <label>Correo (opcional)<input type="email" value={customerEmail} onChange={e => setCustomerEmail(e.target.value)} placeholder="cliente@correo.com"/></label>
                <label>Servicio<select value={serviceId} onChange={e => setServiceId(e.target.value)} required>{services.map(item => <option key={item.id} value={item.id}>{item.name} · {item.duration_minutes} min · {Number(item.price).toLocaleString("es-UY")}</option>)}</select></label>
                {teamMode === "team" && <label>Profesional<select value={selectedStaffId} onChange={e => setSelectedStaffId(e.target.value)} required>
                  <option value="">Seleccioná un profesional</option>
                  {staffMembers.filter(person => person.is_active).map(person => <option key={person.id} value={person.id}>{person.full_name}</option>)}
                </select></label>}
                <label>Fecha<input type="date" value={date} onChange={e => setDate(e.target.value)} required/></label>
                <label>Hora de inicio<input type="time" value={startTime} onChange={e => setStartTime(e.target.value)} required/></label>
              </div>
              <label className="agenda-note-label">Nota (opcional)<textarea value={customerNote} onChange={e => setCustomerNote(e.target.value)} rows={2} maxLength={500} placeholder="Información adicional del turno"/></label>
              <p className="agenda-hint">El turno se guardará como <strong>confirmado</strong>. La duración se toma del servicio seleccionado.</p>
              <div className="service-form-actions"><button className="register-submit" type="submit" disabled={saving}>{saving ? "Guardando…" : "Guardar turno"}</button><button className="service-cancel" type="button" onClick={() => setShowForm(false)}>Cancelar</button></div>
            </>}
          </form>}
          {error && <p className="agenda-feedback agenda-error">{error}</p>}
          {message && <p className="agenda-feedback agenda-success">{message}</p>}
          {loading ? <div className="dashboard-message">Cargando agenda…</div> : viewMode==="month" ? <div className="agenda-month-view">
            <div className="agenda-month-weekdays">{["Lun","Mar","Mié","Jue","Vie","Sáb","Dom"].map(day=><span key={day}>{day}</span>)}</div>
            <div className="agenda-month-grid">{calendarDays.map(day=>{const dayValue=todayLocalDateString(day);const dayItems=visibleAppointments.filter(item=>todayLocalDateString(new Date(item.starts_at))===dayValue);return <button type="button" key={dayValue} className={"agenda-month-cell"+(day.getMonth()!==selectedDate.getMonth()?" outside":"")+(dayValue===todayLocal()?" today":"")+(dayValue===date?" chosen":"")} onClick={()=>{setDate(dayValue);setViewMode("week");}}>
              <strong>{day.getDate()}</strong><span className="agenda-month-count">{dayItems.length ? dayItems.length + (dayItems.length === 1 ? " reserva" : " reservas") : "0 reservas"}</span>
            </button>;})}</div><p className="agenda-month-hint">Seleccioná un día para abrir la semana correspondiente.</p>
          </div> : viewMode==="week" ? <div className="agenda-week-view-scroll" ref={weekViewRef}><div className="agenda-week-view">
            <div className="agenda-week-header"><div className="agenda-week-time-spacer"/>{weekDays.map(day=>{const dayValue=todayLocalDateString(day);const count=visibleAppointments.filter(item=>todayLocalDateString(new Date(item.starts_at))===dayValue).length;return <button type="button" key={dayValue} className={dayValue===todayLocal()?"current":""} onClick={()=>{setDate(dayValue);setViewMode("day");}}><span>{day.toLocaleDateString("es-UY",{weekday:"short"})}</span><strong>{day.getDate()}</strong><small>{count} {count===1?"reserva":"reservas"}</small></button>;})}</div>
            <div className="agenda-week-body" style={{height:timelineHeight}}><div className="agenda-week-hours">{hourTicks.map(hour=><span key={hour} style={{top:(hour-timelineStartHour)*60*pixelsPerMinute}}>{String(hour).padStart(2,"0")}:00</span>)}</div>
              <div className="agenda-week-columns">{weekDays.map(day=>{const dayValue=todayLocalDateString(day);return <div className="agenda-week-column" key={dayValue}>{hourTicks.map(hour=><i key={hour} style={{top:(hour-timelineStartHour)*60*pixelsPerMinute}}/>)}{visibleAppointments.filter(item=>todayLocalDateString(new Date(item.starts_at))===dayValue).map(item=>{const service=services.find(s=>s.id===item.service_id);const start=new Date(item.starts_at),end=new Date(item.ends_at);const top=((start.getHours()-timelineStartHour)*60+start.getMinutes())*pixelsPerMinute;const height=Math.max(34,(end.getTime()-start.getTime())/60000*pixelsPerMinute);const person=staffMembers.find(p=>p.id===item.staff_id);return <article className={"agenda-week-event event-"+item.status} key={item.id} style={{top,height,borderLeftColor:person?.color||"#16845c"}}><strong>{item.customer_name}</strong><span>{formatTime(item.starts_at)}–{formatTime(item.ends_at)}</span><small>{service?.name||"Servicio"}</small></article>;})}</div>;})}</div>
            </div><p className="agenda-month-hint">Seleccioná un día de la semana para abrir la agenda del profesional que lo atenderá.</p>
          </div></div> : <div className="agenda-day-view-scroll" ref={weekViewRef}><div className="agenda-day-view" style={{minWidth:teamMode?Math.max(720,staffMembers.filter(p=>p.is_active||visibleAppointments.some(a=>a.staff_id===p.id)).length*210+60):760}}>
            <div className="agenda-day-header" style={{gridTemplateColumns:"60px repeat("+(teamMode?Math.max(1,staffMembers.filter(p=>p.is_active||visibleAppointments.some(a=>a.staff_id===p.id)).length):1)+", minmax(190px, 1fr))"}}><div className="agenda-day-time-spacer">Hora</div>{(teamMode?staffMembers.filter(p=>p.is_active||visibleAppointments.some(a=>a.staff_id===p.id)).map(p=>({id:p.id,name:p.full_name,color:p.color})): [{id:"__general__",name:"Agenda general",color:"#16845c"}]).map(person=><div key={person.id}><i style={{background:person.color}}/>{person.name}</div>)}</div>
            <div className="agenda-day-body" style={{height:timelineHeight}}><div className="agenda-day-hours">{hourTicks.map(hour=><span key={hour} style={{top:(hour-timelineStartHour)*60*pixelsPerMinute}}>{String(hour).padStart(2,"0")}:00</span>)}</div>
              <div className="agenda-day-columns">{(teamMode?staffMembers.filter(p=>p.is_active||visibleAppointments.some(a=>a.staff_id===p.id)).map(p=>({id:p.id,name:p.full_name,color:p.color})): [{id:"__general__",name:"Agenda general",color:"#16845c"}]).map(person=><div className="agenda-day-column" key={person.id}>
                {hourTicks.map(hour=><i key={hour} style={{top:(hour-timelineStartHour)*60*pixelsPerMinute}}/>)}
                {visibleAppointments.filter(item=>teamMode?item.staff_id===person.id:!item.staff_id).map(item=>{const service=services.find(s=>s.id===item.service_id);const start=new Date(item.starts_at),end=new Date(item.ends_at);const top=((start.getHours()-timelineStartHour)*60+start.getMinutes())*pixelsPerMinute;const height=Math.max(26,(end.getTime()-start.getTime())/60000*pixelsPerMinute);return <article className={"agenda-day-event event-"+item.status} key={item.id} style={{top,height,borderLeftColor:person.color}}><strong>{item.customer_name}</strong><span>{formatTime(item.starts_at)}–{formatTime(item.ends_at)}</span><small>{service?.name||"Servicio"}</small><select aria-label={"Cambiar estado de "+item.customer_name} value={item.status} onChange={e=>changeStatus(item,e.target.value as AppointmentStatus)}>{Object.entries(statusLabels).map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></article>;})}
              </div>)}</div>
            </div>
          </div></div>}
          <div className="dashboard-footer">AgendaMax · Tu tiempo, organizado.</div>
        </div>
      </section>
    </main>
  );
}

function todayLocalDateString(date: Date) {
  const offset = date.getTimezoneOffset();
  return new Date(date.getTime() - offset * 60000).toISOString().slice(0, 10);
}

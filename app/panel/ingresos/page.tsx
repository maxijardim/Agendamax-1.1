"use client";

import { useEffect, useMemo, useState, type CSSProperties } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createClient, SupabaseClient } from "@supabase/supabase-js";

type Appointment = { id: string; service_id: string; starts_at: string; status: string };
type Service = { id: string; name: string; price: number };
const currentYear = new Date().getFullYear();
const years = Array.from({ length: 7 }, (_, i) => currentYear - 5 + i);
const monthNames = ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"];
const money = (value: number, currency: string) => new Intl.NumberFormat("es-UY", { style: "currency", currency, maximumFractionDigits: 0 }).format(value);

export default function IncomePage() {
  const router = useRouter();
  const [supabase, setSupabase] = useState<SupabaseClient | null>(null);
  const [businessName, setBusinessName] = useState("Mi negocio");
  const [currency, setCurrency] = useState("UYU");
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [services, setServices] = useState<Service[]>([]);
  const [year, setYear] = useState(currentYear);
  const [month, setMonth] = useState("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    if (!url || !key) { setError("Falta configurar la conexión con Supabase."); setLoading(false); return; }
    const client = createClient(url, key);
    setSupabase(client);
    async function load() {
      const { data: sessionData } = await client.auth.getSession();
      const user = sessionData.session?.user;
      if (!user) { router.replace("/ingresar"); return; }
      const { data: business, error: businessError } = await client.from("businesses")
        .select("id,name,currency_code").eq("owner_user_id", user.id).limit(1).maybeSingle();
      if (businessError || !business) {
        setError(businessError?.message || "No encontramos un negocio asociado a esta cuenta.");
        setLoading(false); return;
      }
      setBusinessName(business.name);
      setCurrency(business.currency_code || "UYU");
      const [serviceResult, ...appointmentPages] = await Promise.all([
        client.from("services").select("id,name,price").eq("business_id", business.id),
        ...Array.from({ length: 10 }, (_, page) => client.from("appointments")
          .select("id,service_id,starts_at,status").eq("business_id", business.id)
          .order("starts_at", { ascending: false }).range(page * 1000, page * 1000 + 999))
      ]);
      const failedPage = appointmentPages.find(result => result.error);
      if (failedPage?.error) setError("No pudimos cargar los turnos: " + failedPage.error.message);
      else setAppointments(appointmentPages.flatMap(result => result.data || []) as Appointment[]);
      if (serviceResult.error) setError("No pudimos cargar los servicios: " + serviceResult.error.message);
      else setServices((serviceResult.data || []) as Service[]);
      setLoading(false);
    }
    load();
  }, [router]);

  const serviceMap = useMemo(() => new Map(services.map(s => [s.id, s])), [services]);
  const yearAppointments = appointments.filter(a => new Date(a.starts_at).getFullYear() === year);
  const periodAppointments = yearAppointments.filter(a => month === "all" || new Date(a.starts_at).getMonth() === Number(month));
  const monthlyRevenue = Array.from({ length: 12 }, (_, i) => yearAppointments
    .filter(a => new Date(a.starts_at).getMonth() === i && a.status === "completed")
    .reduce((sum, a) => sum + Number(serviceMap.get(a.service_id)?.price || 0), 0));
  const annualRevenue = monthlyRevenue.reduce((sum, value) => sum + value, 0);
  const completed = periodAppointments.filter(a => a.status === "completed");
  const revenue = completed.reduce((sum, a) => sum + Number(serviceMap.get(a.service_id)?.price || 0), 0);
  const statuses = [
    { key: "completed", label: "Atendidos", color: "#16845c" },
    { key: "confirmed", label: "Confirmados", color: "#3978c5" },
    { key: "pending", label: "Pendientes", color: "#d18a25" },
    { key: "canceled", label: "Cancelados", color: "#bd6259" },
    { key: "rejected", label: "Rechazados", color: "#8b7aa8" }
  ].map(s => ({ ...s, count: periodAppointments.filter(a => a.status === s.key).length }));
  const serviceRevenue = services.map(service => ({
    name: service.name,
    total: completed.filter(a => a.service_id === service.id).reduce((sum, a) => sum + Number(service.price || 0), 0),
    count: completed.filter(a => a.service_id === service.id).length
  })).filter(s => s.count > 0).sort((a, b) => b.total - a.total);
  const maxMonth = Math.max(...monthlyRevenue, 1);
  const maxService = Math.max(...serviceRevenue.map(s => s.total), 1);
  const periodLabel = month === "all" ? "Todo el año" : new Date(year, Number(month), 1).toLocaleDateString("es-UY", { month: "long" });

  async function logout() {
    if (supabase) await supabase.auth.signOut();
    router.replace("/ingresar");
  }

  const panelStyle: CSSProperties = { background: "#fff", border: "1px solid #e1eae4", borderRadius: 14, padding: 18, minWidth: 0 };
  const muted: React.CSSProperties = { color: "#718278", fontSize: 12 };
  const barTrack: React.CSSProperties = { height: 10, borderRadius: 20, background: "#edf2ee", overflow: "hidden" };

  return (
    <main className="dashboard-page">
      <aside className="dashboard-sidebar">
        <Link href="/panel" className="dashboard-brand"><span className="brand-mark">A</span><span>AgendaMax<small>Panel de negocio</small></span></Link>
        <div className="sidebar-label">MENÚ PRINCIPAL</div>
        <Link className="sidebar-link" href="/panel">▦ Inicio</Link>
        <Link className="sidebar-link" href="/panel/agenda">▣ Agenda</Link>
        <Link className="sidebar-link" href="/panel/servicios">✳ Mis servicios</Link>
        <Link className="sidebar-link" href="/panel/horarios">◷ Horarios</Link>
        <Link className="sidebar-link" href="/panel/personal">♙ Personal y profesionales</Link>
        <Link className="sidebar-link" href="/panel/excepciones">▣ Excepciones y cierres</Link>
        <Link className="sidebar-link" href="/panel/clientes">♙ Clientes</Link>
        <Link className="sidebar-link active" href="/panel/ingresos">▤ Ingresos y contabilidad</Link>
        <div className="sidebar-bottom"><div className="sidebar-help">Tu espacio es privado.<br /><span>Solo tu negocio administra estos datos.</span></div><button className="logout-button" onClick={logout}>↪ Cerrar sesión</button></div>
      </aside>
      <section className="dashboard-main">
        <header className="dashboard-topbar"><div><span className="topbar-caption">ESPACIO DE TRABAJO</span><strong>{businessName}</strong></div><div className="user-avatar">A</div></header>
        <div className="dashboard-content">
          <div className="welcome-row"><div><span className="welcome-kicker">CONTROL DEL NEGOCIO</span><h1>Ingresos y contabilidad</h1><p>Visualizá el rendimiento de tu negocio y los turnos atendidos.</p></div><Link className="secondary-action" href="/panel">Volver al inicio</Link></div>
          {loading ? <div className="dashboard-message">Cargando información…</div> : error ? <div className="dashboard-error"><strong>No pudimos cargar los ingresos</strong><p>{error}</p></div> : <>
            <section style={{ ...panelStyle, display: "flex", flexWrap: "wrap", alignItems: "end", gap: 14, marginBottom: 18 }}>
              <label style={{ display: "grid", gap: 6, color: "#385444", fontSize: 12, fontWeight: 700 }}>Año
                <select value={year} onChange={e => setYear(Number(e.target.value))} style={{ minHeight: 40, minWidth: 120, border: "1px solid #d8e4dc", borderRadius: 8, padding: "8px 10px", background: "#fff" }}>
                  {years.map(y => <option key={y} value={y}>{y}</option>)}
                </select>
              </label>
              <label style={{ display: "grid", gap: 6, color: "#385444", fontSize: 12, fontWeight: 700 }}>Período
                <select value={month} onChange={e => setMonth(e.target.value)} style={{ minHeight: 40, minWidth: 150, border: "1px solid #d8e4dc", borderRadius: 8, padding: "8px 10px", background: "#fff" }}>
                  <option value="all">Todo el año</option>
                  {monthNames.map((m, i) => <option key={m} value={i}>{new Date(year, i, 1).toLocaleDateString("es-UY", { month: "long" })}</option>)}
                </select>
              </label>
              <span style={{ ...muted, marginLeft: "auto" }}>Resumen: {periodLabel} {year}</span>
            </section>
            <div className="stats-grid customer-stats">
              <article className="stat-card"><div className="stat-icon green">$</div><span>Ingresos estimados del período</span><strong>{money(revenue, currency)}</strong><small>Solo turnos marcados como atendidos</small></article>
              <article className="stat-card"><div className="stat-icon blue">▣</div><span>Turnos atendidos</span><strong>{completed.length}</strong><small>En el período seleccionado</small></article>
              <article className="stat-card"><div className="stat-icon orange">▤</div><span>Ingresos estimados del año</span><strong>{money(annualRevenue, currency)}</strong><small>{year}</small></article>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(min(100%,420px),1fr))", gap: 16, marginTop: 18 }}>
              <section style={panelStyle}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 10, marginBottom: 18 }}><div><h2 style={{ margin: 0, fontSize: 17 }}>Evolución de ingresos</h2><p style={muted}>Ingresos estimados por mes · {year}</p></div><strong style={{ fontSize: 14 }}>{money(annualRevenue, currency)}</strong></div>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(12,minmax(0,1fr))", gap: 7, alignItems: "end", height: 180 }}>
                  {monthlyRevenue.map((value, i) => <div key={i} title={monthNames[i] + ": " + money(value, currency)} style={{ display: "flex", flexDirection: "column", justifyContent: "end", alignItems: "center", gap: 7, height: "100%", minWidth: 0 }}>
                    <div style={{ width: "100%", height: Math.max(value > 0 ? 4 : 2, value / maxMonth * 132), background: value > 0 ? "#16845c" : "#edf2ee", borderRadius: "5px 5px 2px 2px" }} />
                    <span style={{ fontSize: 10, color: "#718278" }}>{monthNames[i]}</span>
                  </div>)}
                </div>
              </section>
              <section style={panelStyle}>
                <h2 style={{ margin: "0 0 4px", fontSize: 17 }}>Estado de los turnos</h2><p style={muted}>{periodLabel} {year}</p>
                <div style={{ display: "grid", gap: 15, marginTop: 20 }}>
                  {statuses.map(s => <div key={s.key}>
                    <div style={{ display: "flex", justifyContent: "space-between", gap: 10, marginBottom: 6, fontSize: 13 }}><span>{s.label}</span><strong>{s.count}</strong></div>
                    <div style={barTrack}><div style={{ height: "100%", width: (periodAppointments.length ? s.count / periodAppointments.length * 100 : 0) + "%", background: s.color, borderRadius: 20 }} /></div>
                  </div>)}
                  {!periodAppointments.length && <p style={muted}>No hay turnos para este período.</p>}
                </div>
              </section>
              <section style={{ ...panelStyle, gridColumn: "1 / -1" }}>
                <h2 style={{ margin: "0 0 4px", fontSize: 17 }}>Ingresos por servicio</h2><p style={muted}>Turnos atendidos · {periodLabel} {year}</p>
                {serviceRevenue.length ? <div style={{ display: "grid", gap: 15, marginTop: 18 }}>
                  {serviceRevenue.map(s => <div key={s.name}>
                    <div style={{ display: "flex", justifyContent: "space-between", gap: 12, marginBottom: 6, fontSize: 13 }}><span>{s.name} <small style={muted}>({s.count} turnos)</small></span><strong>{money(s.total, currency)}</strong></div>
                    <div style={barTrack}><div style={{ height: "100%", width: (s.total / maxService * 100) + "%", background: "#3978c5", borderRadius: 20 }} /></div>
                  </div>)}
                </div> : <p style={{ ...muted, marginTop: 18 }}>Todavía no hay turnos atendidos en este período.</p>}
              </section>
            </div>
            <p style={{ ...muted, marginTop: 18, lineHeight: 1.6 }}>Importante: estos valores son estimaciones calculadas con el precio actual de cada servicio y los turnos marcados como atendidos. No representan necesariamente pagos efectivamente cobrados. Para llevar una contabilidad exacta, incorporaremos un registro de pagos con importe, fecha, medio de pago y estado.</p>
          </>}
        </div>
      </section>
    </main>
  );
}

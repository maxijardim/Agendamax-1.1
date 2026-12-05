"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createClient, SupabaseClient } from "@supabase/supabase-js";

type Business = {
  id: string;
  name: string;
  slug: string;
  category: string;
  currency_code: string;
  trial_ends_at: string;
};

export default function PanelPage() {
  const router = useRouter();
  const [supabase, setSupabase] = useState<SupabaseClient | null>(null);
  const [business, setBusiness] = useState<Business | null>(null);
  const [servicesCount, setServicesCount] = useState(0);
  const [appointmentsCount, setAppointmentsCount] = useState(0);
  const [pendingCount, setPendingCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    if (!url || !key) {
      setError("Falta configurar la conexión con Supabase.");
      setLoading(false);
      return;
    }

    const client = createClient(url, key);
    setSupabase(client);

    async function loadPanel() {
      const { data: sessionData } = await client.auth.getSession();
      const user = sessionData.session?.user;
      if (!user) {
        router.replace("/ingresar");
        return;
      }

      const { data, error: businessError } = await client
        .from("businesses")
        .select("id, name, slug, category, currency_code, trial_ends_at")
        .eq("owner_user_id", user.id)
        .limit(1)
        .maybeSingle();

      if (businessError || !data) {
        setError(businessError?.message || "No encontramos un negocio asociado a esta cuenta.");
        setLoading(false);
        return;
      }

      setBusiness(data as Business);

      const [services, appointments, pending] = await Promise.all([
        client.from("services").select("id", { count: "exact", head: true }).eq("business_id", data.id),
        client.from("appointments").select("id", { count: "exact", head: true }).eq("business_id", data.id),
        client.from("appointments").select("id", { count: "exact", head: true }).eq("business_id", data.id).eq("status", "pending")
      ]);

      setServicesCount(services.count || 0);
      setAppointmentsCount(appointments.count || 0);
      setPendingCount(pending.count || 0);
      setLoading(false);
    }

    loadPanel();
  }, [router]);

  async function salir() {
    if (supabase) await supabase.auth.signOut();
    router.replace("/ingresar");
  }

  const trialDate = business?.trial_ends_at
    ? new Date(business.trial_ends_at).toLocaleDateString("es-UY")
    : "—";

  return (
    <main className="dashboard-page">
      <aside className="dashboard-sidebar">
        <Link href="/" className="dashboard-brand"><span className="brand-mark">A</span><span>AgendaMax<small>Panel de negocio</small></span></Link>
        <div className="sidebar-label">MENÚ PRINCIPAL</div>
        <a className="sidebar-link active" href="#inicio"><span>▦</span> Inicio</a>
        <Link className="sidebar-link" href="/panel/agenda"><span>▣</span> Agenda</Link>
        <Link className="sidebar-link" href="/panel/servicios"><span>✳</span> Mis servicios</Link>
        <Link className="sidebar-link" href="/panel/horarios"><span>◷</span> Horarios</Link>
        <Link className="sidebar-link" href="/panel/personal"><span>♙</span> Personal y profesionales</Link>
        <Link className="sidebar-link" href="/panel/excepciones"><span>▣</span> Excepciones y cierres</Link>
        <a className="sidebar-link" href="#clientes"><span>♙</span> Clientes <em>Próximamente</em></a>
        <a className="sidebar-link" href="#negocio"><span>⚙</span> Mi negocio</a>
        <div className="sidebar-bottom">
          <div className="sidebar-help">¿Necesitás ayuda?<br /><span>Estamos preparando el centro de ayuda.</span></div>
          <button className="logout-button" onClick={salir}>↪ Cerrar sesión</button>
        </div>
      </aside>

      <section className="dashboard-main" id="inicio">
        <header className="dashboard-topbar">
          <div><span className="topbar-caption">ESPACIO DE TRABAJO</span><strong>{business?.name || "Mi negocio"}</strong></div>
          <div className="user-avatar">N</div>
        </header>

        <div className="dashboard-content">
          {loading ? (
            <div className="dashboard-message">Estamos preparando tu panel…</div>
          ) : error ? (
            <div className="dashboard-error"><strong>No pudimos cargar el panel</strong><p>{error}</p><button onClick={() => router.push("/ingresar")}>Volver a ingresar</button></div>
          ) : business ? (
            <>
              <div className="welcome-row">
                <div><span className="welcome-kicker">RESUMEN GENERAL</span><h1>¡Hola! 👋</h1><p>Este es el estado actual de tu negocio.</p></div>
                <span className="trial-pill">Prueba gratuita · hasta {trialDate}</span>
              </div>

              <div className="stats-grid">
                <article className="stat-card"><div className="stat-icon green">▣</div><span>Reservas totales</span><strong>{appointmentsCount}</strong><small>Turnos registrados</small></article>
                <article className="stat-card"><div className="stat-icon orange">◷</div><span>Solicitudes pendientes</span><strong>{pendingCount}</strong><small>Esperando confirmación</small></article>
                <article className="stat-card"><div className="stat-icon blue">✳</div><span>Servicios activos</span><strong>{servicesCount}</strong><small>Servicios configurados</small></article>
              </div>

              <div className="dashboard-section-heading"><div><h2>Accesos rápidos</h2><p>Las herramientas principales de tu negocio.</p></div></div>
              <div className="quick-grid">
                <Link href="/panel/agenda" className="quick-card"><span className="quick-icon">▣</span><strong>Ver agenda</strong><p>Consultá y organizá tus turnos.</p><span className="quick-arrow">→</span></Link>
                <Link href="/panel/servicios" className="quick-card"><span className="quick-icon">✳</span><strong>Configurar servicios</strong><p>Agregá servicios, duración y precios.</p><span className="quick-arrow">→</span></Link>
                <Link href="/panel/horarios" className="quick-card"><span className="quick-icon">◷</span><strong>Definir horarios</strong><p>Establecé tus días y horas de atención.</p><span className="quick-arrow">→</span></Link>
                <Link href="/panel/personal" className="quick-card"><span className="quick-icon">♙</span><strong>Personal y profesionales</strong><p>Administrá tu equipo y sus horarios individuales.</p><span className="quick-arrow">→</span></Link>
                <Link href="/panel/excepciones" className="quick-card"><span className="quick-icon">▣</span><strong>Feriados y vacaciones</strong><p>Configurá cierres y horarios especiales.</p><span className="quick-arrow">→</span></Link>
              </div>

              <div className="dashboard-section-heading"><div><h2>Configuración de tu espacio</h2><p>Tu negocio ya está creado. Estos son los próximos pasos.</p></div></div>
              <div className="setup-card" id="negocio">
                <div className="setup-check">✓</div><div className="setup-copy"><strong>Perfil del negocio creado</strong><p>{business.name} · {business.category}</p></div><span className="setup-status">Completado</span>
              </div>
              <div className="setup-card" id="servicios">
                <div className="setup-number">2</div><div className="setup-copy"><strong>Agregar tus servicios</strong><p>Definí qué ofrecés, cuánto dura y cuál es su precio.</p></div><span className="coming-soon">En desarrollo</span>
              </div>
              <Link href="/panel/horarios" className="setup-card setup-card-link" id="horarios">
                <div className="setup-number">3</div><div className="setup-copy"><strong>Configurar horarios</strong><p>Indicá cuándo pueden reservar tus clientes.</p></div><span className="setup-status">Configurar</span>
              </Link>
              <Link href="/panel/agenda" className="setup-card setup-card-link" id="agenda">
                <div className="setup-number">4</div><div className="setup-copy"><strong>Administrar turnos</strong><p>Registrá turnos y actualizá sus estados.</p></div><span className="setup-status">Abrir agenda</span>
              </Link>
              <div className="dashboard-footer">AgendaMax · Tu tiempo, organizado.</div>
            </>
          ) : null}
        </div>
      </section>
    </main>
  );
}

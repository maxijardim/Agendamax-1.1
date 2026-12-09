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
  plan_code: "monthly" | "annual";
  subscription_status: string;
};

type SubscriptionInfo = {
  trial_started_at: string | null;
  trial_ends_at: string | null;
  subscription_started_at: string | null;
  subscription_ends_at: string | null;
  payment_status: "pending" | "paid" | "overdue" | "not_required";
};
type AccessInfo = { access_mode: "free" | "paid"; access_status: "enabled" | "suspended"; plan_code: "monthly" | "annual" };
type Announcement = { id: string; title: string; body: string; announcement_type: "update" | "maintenance" | "important"; published_at: string | null; created_at: string };

export default function PanelPage() {
  const router = useRouter();
  const [supabase, setSupabase] = useState<SupabaseClient | null>(null);
  const [business, setBusiness] = useState<Business | null>(null);
  const [subscriptionInfo, setSubscriptionInfo] = useState<SubscriptionInfo | null>(null);
  const [accessInfo, setAccessInfo] = useState<AccessInfo | null>(null);
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [readAnnouncementIds, setReadAnnouncementIds] = useState<string[]>([]);
  const [showInbox, setShowInbox] = useState(false);
  const [servicesCount, setServicesCount] = useState(0);
  const [appointmentsCount, setAppointmentsCount] = useState(0);
  const [pendingCount, setPendingCount] = useState(0);
  const [publicSlug, setPublicSlug] = useState("");
  const [publicPublished, setPublicPublished] = useState(false);
  const [savingPublic, setSavingPublic] = useState(false);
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
    let notificationChannel: ReturnType<typeof client.channel> | null = null;

    async function loadPanel() {
      const { data: sessionData } = await client.auth.getSession();
      const user = sessionData.session?.user;
      if (!user) {
        router.replace("/ingresar");
        return;
      }

      const { data, error: businessError } = await client
        .from("businesses")
        .select("id, name, slug, category, currency_code, trial_ends_at, plan_code, subscription_status")
        .eq("owner_user_id", user.id)
        .limit(1)
        .maybeSingle();

      if (businessError || !data) {
        setError(businessError?.message || "No encontramos un negocio asociado a esta cuenta.");
        setLoading(false);
        return;
      }

      setBusiness(data as Business);
      const [subscriptionResult, accessResult, announcementsResult, readsResult] = await Promise.all([
        client.from("business_subscription_details").select("trial_started_at,trial_ends_at,subscription_started_at,subscription_ends_at,payment_status").eq("business_id", data.id).maybeSingle(),
        client.from("business_access_control").select("access_mode,access_status,plan_code").eq("business_id", data.id).maybeSingle(),
        client.from("platform_announcements").select("id,title,body,announcement_type,published_at,created_at").eq("is_published", true).order("published_at", { ascending: false }).limit(8),
        client.from("business_announcement_reads").select("announcement_id").eq("business_id", data.id)
      ]);
      if (subscriptionResult.error || accessResult.error || announcementsResult.error || readsResult.error) {
        setError("No pudimos cargar los datos de tu plan: " + (subscriptionResult.error?.message || accessResult.error?.message || announcementsResult.error?.message || readsResult.error?.message));
        setLoading(false);
        return;
      }
      setSubscriptionInfo(subscriptionResult.data as SubscriptionInfo | null);
      setAccessInfo(accessResult.data as AccessInfo | null);
      setAnnouncements((announcementsResult.data || []) as Announcement[]);
      setReadAnnouncementIds((readsResult.data || []).map((item: { announcement_id: string }) => item.announcement_id));

      // Mantiene la campana y la casilla sincronizadas sin recargar el panel.
      notificationChannel = client
        .channel("business-notifications-" + data.id)
        .on("postgres_changes", { event: "*", schema: "public", table: "platform_announcements" }, async () => {
          const { data: latestAnnouncements, error: latestError } = await client
            .from("platform_announcements")
            .select("id,title,body,announcement_type,published_at,created_at")
            .eq("is_published", true)
            .order("published_at", { ascending: false })
            .limit(8);
          if (!latestError && latestAnnouncements) {
            setAnnouncements(latestAnnouncements as Announcement[]);
          }
        })
        .on("postgres_changes", { event: "INSERT", schema: "public", table: "business_announcement_reads", filter: "business_id=eq." + data.id }, (payload) => {
          const announcementId = (payload.new as { announcement_id?: string }).announcement_id;
          if (announcementId) {
            setReadAnnouncementIds(current => current.includes(announcementId) ? current : [...current, announcementId]);
          }
        })
        .subscribe();

      const { data: publicProfile, error: profileError } = await client
        .from("business_public_profiles")
        .select("slug,is_published")
        .eq("business_id", data.id)
        .maybeSingle();
      if (profileError) {
        setError("No pudimos cargar el enlace público: " + profileError.message);
        setLoading(false);
        return;
      }
      if (publicProfile) {
        setPublicSlug(publicProfile.slug);
        setPublicPublished(publicProfile.is_published);
      } else {
        const { data: createdProfile, error: createProfileError } = await client
          .from("business_public_profiles")
          .upsert({ business_id: data.id, slug: data.slug, display_name: data.name, category: data.category, currency_code: data.currency_code, is_published: false }, { onConflict: "business_id" })
          .select("slug,is_published")
          .single();
        if (createProfileError) {
          setError("No pudimos preparar el enlace público: " + createProfileError.message);
          setLoading(false);
          return;
        }
        setPublicSlug(createdProfile.slug);
        setPublicPublished(createdProfile.is_published);
      }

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
    return () => {
      if (notificationChannel) void client.removeChannel(notificationChannel);
    };
  }, [router]);

  async function togglePublicProfile() {
    if (!supabase || !business || !publicSlug) return;
    setSavingPublic(true);
    setError("");
    const { error: updateError } = await supabase
      .from("business_public_profiles")
      .update({ is_published: !publicPublished })
      .eq("business_id", business.id);
    if (updateError) setError("No pudimos actualizar la publicación: " + updateError.message);
    else setPublicPublished(!publicPublished);
    setSavingPublic(false);
  }

  async function salir() {
    if (supabase) await supabase.auth.signOut();
    router.replace("/ingresar");
  }

  async function markAnnouncementRead(item: Announcement) {
    if (!supabase || !business || readAnnouncementIds.includes(item.id)) return;
    const { error: readError } = await supabase.from("business_announcement_reads").insert({ business_id: business.id, announcement_id: item.id });
    if (readError) {
      setError("No pudimos marcar el mensaje como leído: " + readError.message);
      return;
    }
    setReadAnnouncementIds(current => [...current, item.id]);
  }

  const trialDate = business?.trial_ends_at
    ? new Date(business.trial_ends_at).toLocaleDateString("es-UY")
    : "—";

  return (
    <main className="dashboard-page">
      <aside className="dashboard-sidebar">
        <Link href="/panel" className="dashboard-brand"><span className="brand-mark">A</span><span>AgendaMax<small>Panel de negocio</small></span></Link>
        <div className="sidebar-label">MENÚ PRINCIPAL</div>
        <a className="sidebar-link active" href="#inicio"><span>▦</span> Inicio</a>
        <Link className="sidebar-link" href="/panel/agenda"><span>▣</span> Agenda</Link>
        <Link className="sidebar-link" href="/panel/servicios"><span>✳</span> Mis servicios</Link>
        <Link className="sidebar-link" href="/panel/horarios"><span>◷</span> Horarios</Link>
        <Link className="sidebar-link" href="/panel/personal"><span>♙</span> Personal y profesionales</Link>
        <Link className="sidebar-link" href="/panel/excepciones"><span>▣</span> Excepciones y cierres</Link>
        <Link className="sidebar-link" href="/panel/clientes"><span>♙</span> Clientes</Link>
        <Link className="sidebar-link" href="/panel/ingresos"><span>▤</span> Ingresos y contabilidad</Link>
        <a className="sidebar-link" href="#negocio"><span>⚙</span> Mi negocio</a>
        <Link className="sidebar-link" href="/panel/configuracion-reservas"><span>✓</span> Confirmación de reservas</Link>
        <div className="sidebar-bottom">
          <div className="sidebar-help">¿Necesitás ayuda?<br /><span>Estamos preparando el centro de ayuda.</span></div>
          <button className="logout-button" onClick={salir}>↪ Cerrar sesión</button>
        </div>
      </aside>

      <section className="dashboard-main" id="inicio">
        <header className="dashboard-topbar">
          <div><span className="topbar-caption">ESPACIO DE TRABAJO</span><strong>{business?.name || "Mi negocio"}</strong></div>
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <button type="button" onClick={() => setShowInbox(value => !value)} aria-label="Abrir casilla de mensajes" style={{ position: "relative", width: 44, height: 44, borderRadius: 14, border: "1px solid #e4e7ec", background: "white", color: "#344054", fontSize: 22, cursor: "pointer" }}>
              🔔
              {announcements.filter(item => !readAnnouncementIds.includes(item.id)).length > 0 && <span style={{ position: "absolute", top: -6, right: -6, minWidth: 20, height: 20, padding: "0 5px", borderRadius: 20, background: "#e5484d", color: "white", fontSize: 11, fontWeight: 800, display: "flex", alignItems: "center", justifyContent: "center", border: "2px solid white" }}>{announcements.filter(item => !readAnnouncementIds.includes(item.id)).length}</span>}
            </button>
            <div className="user-avatar">N</div>
          </div>
        </header>
        {showInbox && <div style={{ position: "fixed", inset: 0, zIndex: 1000, background: "rgba(16,24,40,.35)", display: "flex", justifyContent: "flex-end" }} onClick={() => setShowInbox(false)}>
          <section role="dialog" aria-modal="true" aria-label="Casilla de mensajes" onClick={event => event.stopPropagation()} style={{ width: "min(100%, 430px)", height: "100%", overflowY: "auto", background: "white", padding: 22, boxShadow: "-12px 0 35px rgba(16,24,40,.16)" }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, marginBottom: 8 }}>
              <div><span className="welcome-kicker">CENTRO DE NOTIFICACIONES</span><h2 style={{ margin: "5px 0 0" }}>Casilla de mensajes</h2></div>
              <button type="button" onClick={() => setShowInbox(false)} aria-label="Cerrar casilla" style={{ border: "1px solid #e4e7ec", background: "white", borderRadius: 10, width: 38, height: 38, fontSize: 20 }}>×</button>
            </div>
            <p style={{ color: "#667085", fontSize: 13, margin: "8px 0 18px" }}>{announcements.filter(item => !readAnnouncementIds.includes(item.id)).length} mensaje(s) sin leer.</p>
            {announcements.length ? <div style={{ display: "grid", gap: 12 }}>
              {announcements.map(item => {
                const isRead = readAnnouncementIds.includes(item.id);
                return <article key={item.id} style={{ border: "1px solid " + (isRead ? "#eaecf0" : "#b2ddff"), background: isRead ? "white" : "#f5faff", borderRadius: 13, padding: 14 }}>
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}><strong style={{ fontSize: 14 }}>{item.title}</strong>{!isRead && <span style={{ width: 8, height: 8, borderRadius: 10, background: "#1685d1", flexShrink: 0 }} />}</div>
                  <p style={{ fontSize: 13, lineHeight: 1.5, whiteSpace: "pre-wrap", margin: "8px 0" }}>{item.body}</p>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                    <small style={{ color: "#667085" }}>{new Date(item.published_at || item.created_at).toLocaleDateString("es-UY")}</small>
                    {isRead ? <small style={{ color: "#667085" }}>Leído</small> : <button type="button" onClick={() => void markAnnouncementRead(item)} style={{ border: 0, borderRadius: 8, background: "#eaf4ff", color: "#175cd3", padding: "7px 10px", fontWeight: 700, fontSize: 12 }}>Marcar como leído</button>}
                  </div>
                </article>;
              })}
            </div> : <div style={{ padding: 24, textAlign: "center", color: "#667085", border: "1px dashed #d0d5dd", borderRadius: 12 }}>Todavía no tenés mensajes.</div>}
          </section>
        </div>}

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

              <section className="public-profile-panel" style={{ marginTop: 20, marginBottom: 24 }}>
                <div style={{ width: "100%" }}>
                  <span className="welcome-kicker">CUENTA Y FACTURACIÓN</span>
                  <h2>Mi plan y suscripción</h2>
                  <p>Consultá el estado de tu cuenta y las fechas de tu plan.</p>
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(150px,1fr))", gap: 14, marginTop: 16 }}>
                    <div><small style={{ color: "#667085" }}>Plan</small><strong style={{ display: "block", marginTop: 4 }}>{accessInfo?.access_mode === "free" ? "Gratuito" : (accessInfo?.plan_code || business.plan_code) === "annual" ? "Anual" : "Mensual"}</strong></div>
                    <div><small style={{ color: "#667085" }}>Estado de la cuenta</small><strong style={{ display: "block", marginTop: 4 }}>{accessInfo?.access_status === "suspended" ? "Suspendida" : accessInfo?.access_mode === "free" ? "Acceso gratuito habilitado" : business.subscription_status === "trialing" ? "En período de prueba" : business.subscription_status === "past_due" ? "Pago pendiente" : business.subscription_status === "canceled" ? "Cancelada" : business.subscription_status === "suspended" ? "Suspendida" : "Activa"}</strong></div>
                    <div><small style={{ color: "#667085" }}>Estado del pago</small><strong style={{ display: "block", marginTop: 4 }}>{subscriptionInfo?.payment_status === "paid" ? "Al día" : subscriptionInfo?.payment_status === "overdue" ? "Vencido" : subscriptionInfo?.payment_status === "not_required" || accessInfo?.access_mode === "free" ? "No requiere pago" : "Pendiente"}</strong></div>
                    <div><small style={{ color: "#667085" }}>Fin del período de prueba</small><strong style={{ display: "block", marginTop: 4 }}>{subscriptionInfo?.trial_ends_at ? new Date(subscriptionInfo.trial_ends_at).toLocaleDateString("es-UY") : trialDate}</strong></div>
                    <div><small style={{ color: "#667085" }}>Inicio del plan</small><strong style={{ display: "block", marginTop: 4 }}>{subscriptionInfo?.subscription_started_at ? new Date(subscriptionInfo.subscription_started_at).toLocaleDateString("es-UY") : "—"}</strong></div>
                    <div><small style={{ color: "#667085" }}>Vencimiento del plan</small><strong style={{ display: "block", marginTop: 4 }}>{subscriptionInfo?.subscription_ends_at ? new Date(subscriptionInfo.subscription_ends_at).toLocaleDateString("es-UY") : "—"}</strong></div>
                  </div>
                  <p style={{ marginTop: 14, marginBottom: 0, fontSize: 12, color: "#667085" }}>Para modificar tu plan o consultar pagos, comunicate con el administrador de AgendaMax.</p>
                </div>
              </section>

              {(() => {
                const today = new Date();
                today.setHours(0, 0, 0, 0);
                const daysUntil = (value: string | null | undefined) => {
                  if (!value) return null;
                  const date = new Date(value);
                  date.setHours(0, 0, 0, 0);
                  return Math.ceil((date.getTime() - today.getTime()) / 86400000);
                };
                const trialDays = daysUntil(subscriptionInfo?.trial_ends_at || business.trial_ends_at);
                const planDays = daysUntil(subscriptionInfo?.subscription_ends_at);
                const alerts: { title: string; body: string; kind: "warning" | "danger" }[] = [];
                if (accessInfo?.access_status === "suspended" || business.subscription_status === "suspended") alerts.push({ title: "Cuenta suspendida", body: "Comunicate con administración de AgendaMax para revisar el acceso.", kind: "danger" });
                if (accessInfo?.access_mode !== "free" && subscriptionInfo?.payment_status === "overdue") alerts.push({ title: "Pago vencido", body: "Tu pago figura vencido. Contactá a administración para regularizarlo.", kind: "danger" });
                else if (accessInfo?.access_mode !== "free" && subscriptionInfo?.payment_status === "pending") alerts.push({ title: "Pago pendiente", body: "Tu cuenta registra un pago pendiente. Consultá con administración si necesitás asistencia.", kind: "warning" });
                if (accessInfo?.access_mode !== "free" && trialDays !== null && trialDays >= 0 && trialDays <= 7) alerts.push({ title: "Tu prueba está por finalizar", body: trialDays === 0 ? "Tu período de prueba finaliza hoy." : "Quedan " + trialDays + " días de prueba.", kind: "warning" });
                if (accessInfo?.access_mode !== "free" && trialDays !== null && trialDays < 0) alerts.push({ title: "Tu período de prueba finalizó", body: "Contactá a administración para conocer el estado de tu plan.", kind: "danger" });
                if (accessInfo?.access_mode !== "free" && planDays !== null && planDays >= 0 && planDays <= 7) alerts.push({ title: "Tu suscripción está por vencer", body: planDays === 0 ? "Tu plan vence hoy." : "Tu plan vence en " + planDays + " días.", kind: "warning" });
                if (accessInfo?.access_mode !== "free" && planDays !== null && planDays < 0) alerts.push({ title: "Tu suscripción está vencida", body: "Contactá a administración para renovar o revisar tu acceso.", kind: "danger" });
                return <section className="public-profile-panel" style={{ marginTop: 20, marginBottom: 24, display: "block" }}>
                  <span className="welcome-kicker">CENTRO DE NOTIFICACIONES</span>
                  <h2 style={{ marginTop: 6 }}>Avisos de tu cuenta</h2>
                  {alerts.length ? <div style={{ display: "grid", gap: 10, marginTop: 14 }}>
                    {alerts.map((alert, index) => <div key={index} style={{ padding: 14, borderRadius: 12, border: "1px solid " + (alert.kind === "danger" ? "#fecdca" : "#fedf89"), background: alert.kind === "danger" ? "#fff4f2" : "#fffaeb" }}>
                      <strong>{alert.title}</strong><p style={{ margin: "5px 0 0", fontSize: 13 }}>{alert.body}</p>
                    </div>)}
                  </div> : <p style={{ marginTop: 10, color: "#667085" }}>No tenés avisos pendientes sobre tu cuenta.</p>}
                  <div style={{ borderTop: "1px solid #eaecf0", marginTop: 18, paddingTop: 14 }}>
                    <span className="welcome-kicker">NOVEDADES Y ACTUALIZACIONES</span>
                    {announcements.length ? <div style={{ display: "grid", gap: 12, marginTop: 12 }}>
                      {announcements.map(item => <article key={item.id} style={{ padding: 14, border: "1px solid #eaecf0", borderRadius: 12 }}>
                        <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                          <strong>{item.title}</strong>
                          <span style={{ fontSize: 10, fontWeight: 700, color: item.announcement_type === "important" ? "#b42318" : item.announcement_type === "maintenance" ? "#9a6700" : "#16845c" }}>{item.announcement_type === "important" ? "IMPORTANTE" : item.announcement_type === "maintenance" ? "MANTENIMIENTO" : "ACTUALIZACIÓN"}</span>
                        </div>
                        <p style={{ margin: "7px 0 4px", fontSize: 13, whiteSpace: "pre-wrap" }}>{item.body}</p>
                        <small style={{ color: "#667085" }}>{new Date(item.published_at || item.created_at).toLocaleDateString("es-UY")}</small>
                      </article>)}
                    </div> : <p style={{ marginTop: 10, color: "#667085" }}>Todavía no hay novedades publicadas.</p>}
                  </div>
                </section>;
              })()}

              <div className="stats-grid">
                <article className="stat-card"><div className="stat-icon green">▣</div><span>Reservas totales</span><strong>{appointmentsCount}</strong><small>Turnos registrados</small></article>
                <article className="stat-card"><div className="stat-icon orange">◷</div><span>Solicitudes pendientes</span><strong>{pendingCount}</strong><small>Esperando confirmación</small></article>
                <article className="stat-card"><div className="stat-icon blue">✳</div><span>Servicios activos</span><strong>{servicesCount}</strong><small>Servicios configurados</small></article>
              </div>

              <div className="dashboard-section-heading"><div><h2>Accesos rápidos</h2><p>Las herramientas principales de tu negocio.</p></div></div>
              <div className="quick-grid">
                <Link href="/panel/agenda" className="quick-card"><span className="quick-icon">▣</span><strong>Ver agenda</strong><p>Consultá y organizá tus turnos.</p><span className="quick-arrow">→</span></Link>
                <Link href="/panel/clientes" className="quick-card"><span className="quick-icon">♙</span><strong>Clientes</strong><p>Consultá contactos, visitas e ingresos mensuales.</p><span className="quick-arrow">→</span></Link>
                <Link href="/panel/ingresos" className="quick-card"><span className="quick-icon">▤</span><strong>Ingresos y contabilidad</strong><p>Consultá ingresos estimados y el rendimiento de tus servicios.</p><span className="quick-arrow">→</span></Link>
                <Link href="/panel/servicios" className="quick-card"><span className="quick-icon">✳</span><strong>Configurar servicios</strong><p>Agregá servicios, duración y precios.</p><span className="quick-arrow">→</span></Link>
                <Link href="/panel/horarios" className="quick-card"><span className="quick-icon">◷</span><strong>Definir horarios</strong><p>Establecé tus días y horas de atención.</p><span className="quick-arrow">→</span></Link>
                <Link href="/panel/configuracion-reservas" className="quick-card"><span className="quick-icon">✓</span><strong>Confirmación de reservas</strong><p>Elegí si los turnos se confirman automáticamente o de forma manual.</p><span className="quick-arrow">→</span></Link>
                <Link href="/panel/personal" className="quick-card"><span className="quick-icon">♙</span><strong>Personal y profesionales</strong><p>Administrá tu equipo y sus horarios individuales.</p><span className="quick-arrow">→</span></Link>
                <Link href="/panel/excepciones" className="quick-card"><span className="quick-icon">▣</span><strong>Feriados y vacaciones</strong><p>Configurá cierres y horarios especiales.</p><span className="quick-arrow">→</span></Link>
              </div>

              <div className="dashboard-section-heading"><div><h2>Configuración de tu espacio</h2><p>Personalizá la página que verán tus clientes.</p></div></div>
              <Link href="/panel/apariencia" className="setup-card setup-card-link"><div className="setup-number">◈</div><div className="setup-copy"><strong>Personalizar página pública</strong><p>Elegí el estilo, los colores y las imágenes de tu negocio.</p></div><span className="setup-status">Configurar</span></Link>
              <section className="public-profile-panel">
                <div><span className="welcome-kicker">RESERVAS ONLINE</span><h2>Enlace público de tu negocio</h2><p>Compartí este enlace para que tus clientes consulten servicios y soliciten turnos.</p><a href={"/reservar/" + publicSlug} target="_blank" rel="noreferrer">agendamax-produccion.vercel.app/reservar/{publicSlug}</a><span className={"public-profile-state " + (publicPublished ? "published" : "")}>{publicPublished ? "Página publicada" : "Página no publicada"}</span></div>
                <div className="public-profile-actions"><Link className="secondary-action" href="/panel/apariencia">Personalizar diseño</Link><button type="button" onClick={togglePublicProfile} disabled={savingPublic || !publicSlug}>{savingPublic ? "Guardando…" : publicPublished ? "Despublicar página" : "Publicar página"}</button></div>
              </section>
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

"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createClient, SupabaseClient } from "@supabase/supabase-js";

type Mode = "manual" | "automatic";

export default function BookingSettingsPage() {
  const router = useRouter();
  const [client, setClient] = useState<SupabaseClient | null>(null);
  const [businessId, setBusinessId] = useState("");
  const [businessName, setBusinessName] = useState("Mi negocio");
  const [mode, setMode] = useState<Mode>("manual");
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
      const { data: business, error: businessError } = await supabase
        .from("businesses").select("id,name").eq("owner_user_id", user.id).limit(1).maybeSingle();
      if (businessError || !business) {
        setError(businessError?.message || "No encontramos tu negocio.");
        setLoading(false); return;
      }
      setBusinessId(business.id); setBusinessName(business.name);
      const { data: profile, error: profileError } = await supabase
        .from("business_public_profiles").select("confirmation_mode")
        .eq("business_id", business.id).maybeSingle();
      if (profileError) setError("No pudimos cargar la configuración: " + profileError.message);
      else setMode((profile?.confirmation_mode || "manual") as Mode);
      setLoading(false);
    }
    load();
  }, [router]);

  async function save() {
    if (!client || !businessId) return;
    setSaving(true); setError(""); setMessage("");
    const { error: saveError } = await client.from("business_public_profiles")
      .update({ confirmation_mode: mode }).eq("business_id", businessId);
    if (saveError) setError("No pudimos guardar la configuración: " + saveError.message);
    else setMessage("Configuración guardada. Se aplicará a las nuevas reservas.");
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
        <Link className="sidebar-link" href="/panel/agenda">▣ Agenda</Link>
        <Link className="sidebar-link" href="/panel/servicios">✳ Mis servicios</Link>
        <Link className="sidebar-link" href="/panel/horarios">◷ Horarios</Link>
        <Link className="sidebar-link" href="/panel/apariencia">◈ Apariencia pública</Link>
        <Link className="sidebar-link active" href="/panel/configuracion-reservas">⚙ Confirmación de reservas</Link>
        <div className="sidebar-bottom"><div className="sidebar-help">Definí cómo se confirman los turnos de tus clientes.</div><button className="logout-button" onClick={logout}>↪ Cerrar sesión</button></div>
      </aside>
      <section className="dashboard-main">
        <header className="dashboard-topbar"><div><span className="topbar-caption">CONFIGURACIÓN DE RESERVAS</span><strong>{businessName}</strong></div><div className="user-avatar">A</div></header>
        <div className="dashboard-content">
          <div className="welcome-row"><div><span className="welcome-kicker">GESTIÓN DE TURNOS</span><h1>Confirmación de reservas</h1><p>Elegí qué sucede cuando un cliente solicita un turno desde tu página pública.</p></div><Link className="secondary-action" href="/panel">Volver al panel</Link></div>
          {loading ? <div className="dashboard-message">Cargando configuración…</div> : (
            <section className="appearance-card" style={{ maxWidth: 760 }}>
              <h2>¿Cómo querés confirmar las nuevas agendas?</h2>
              <p>Esta preferencia se aplica únicamente a las nuevas reservas de tu negocio. Los turnos existentes conservan su estado.</p>
              <div className="appearance-style-options">
                <button type="button" className={mode === "manual" ? "selected" : ""} onClick={() => { setMode("manual"); setMessage(""); }}>
                  <strong>Confirmación manual</strong>
                  <small>La solicitud queda pendiente. Revisás el turno y lo confirmás o cancelás desde tu agenda.</small>
                </button>
                <button type="button" className={mode === "automatic" ? "selected" : ""} onClick={() => { setMode("automatic"); setMessage(""); }}>
                  <strong>Confirmación automática</strong>
                  <small>Al finalizar la reserva, el turno queda confirmado automáticamente y ocupa el horario.</small>
                </button>
              </div>
              {error && <p className="agenda-feedback agenda-error">{error}</p>}
              {message && <p className="agenda-feedback agenda-success">{message}</p>}
              <button type="button" className="register-submit appearance-save" onClick={save} disabled={saving || loading}>{saving ? "Guardando…" : "Guardar configuración"}</button>
            </section>
          )}
        </div>
      </section>
    </main>
  );
}

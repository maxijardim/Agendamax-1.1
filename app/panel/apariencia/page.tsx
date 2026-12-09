"use client";

import { ChangeEvent, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createClient, SupabaseClient } from "@supabase/supabase-js";

type Appearance = {
  theme_style: "minimal" | "classic" | "visual";
  font_family: "modern" | "elegant" | "rounded" | "classic" | "system" | "mono" | "editorial" | "humanist" | "geometric" | "book" | "serif" | "clean";
  logo_position: "left" | "center" | "right";
  primary_color: string;
  secondary_color: string;
  background_color: string;
  logo_url: string;
  cover_url: string;
  display_name: string;
  category: string;
  description: string;
};
const defaults: Appearance = {
  theme_style: "classic", font_family: "modern", logo_position: "center", primary_color: "#16845c", secondary_color: "#e5f3eb",
  background_color: "#f2f7f4", logo_url: "", cover_url: "", display_name: "Mi negocio",
  category: "Servicios", description: ""
};

export default function PublicAppearancePage() {
  const router = useRouter();
  const [client, setClient] = useState<SupabaseClient | null>(null);
  const [businessId, setBusinessId] = useState("");
  const [businessName, setBusinessName] = useState("Mi negocio");
  const [appearance, setAppearance] = useState<Appearance>(defaults);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState<"logo" | "cover" | "">("");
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
      const { data: business, error: businessError } = await supabase.from("businesses")
        .select("id,name").eq("owner_user_id", user.id).limit(1).maybeSingle();
      if (businessError || !business) { setError(businessError?.message || "No encontramos tu negocio."); setLoading(false); return; }
      setBusinessId(business.id); setBusinessName(business.name);
      const { data: profile, error: profileError } = await supabase.from("business_public_profiles")
        .select("theme_style,font_family,logo_position,primary_color,secondary_color,background_color,logo_url,cover_url,display_name,category,description")
        .eq("business_id", business.id).maybeSingle();
      if (profileError) setError("No pudimos cargar la apariencia: " + profileError.message);
      else if (profile) setAppearance({
        theme_style: profile.theme_style || "classic",
        font_family: profile.font_family || "modern",
        logo_position: profile.logo_position || "center",
        primary_color: profile.primary_color || defaults.primary_color,
        secondary_color: profile.secondary_color || defaults.secondary_color,
        background_color: profile.background_color || defaults.background_color,
        logo_url: profile.logo_url || "", cover_url: profile.cover_url || "",
        display_name: profile.display_name || business.name,
        category: profile.category || "Servicios", description: profile.description || ""
      });
      setLoading(false);
    }
    load();
  }, [router]);

  function change<K extends keyof Appearance>(key: K, value: Appearance[K]) {
    setAppearance(current => ({ ...current, [key]: value }));
  }

  async function uploadImage(kind: "logo" | "cover", event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!client || !businessId || !file) return;
    if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) {
      setError("Usá una imagen PNG, JPG o WEBP."); event.target.value = ""; return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setError("La imagen no puede superar los 5 MB."); event.target.value = ""; return;
    }
    setUploading(kind); setError(""); setMessage("");
    const extension = file.name.split(".").pop()?.toLowerCase() || "jpg";
    const path = businessId + "/" + kind + "-" + Date.now() + "." + extension;
    const { error: uploadError } = await client.storage.from("agendamax-business-assets").upload(path, file, { upsert: true, contentType: file.type });
    if (uploadError) setError("No pudimos subir la imagen: " + uploadError.message);
    else {
      const { data } = client.storage.from("agendamax-business-assets").getPublicUrl(path);
      change(kind === "logo" ? "logo_url" : "cover_url", data.publicUrl);
      setMessage(kind === "logo" ? "Logo cargado. Guardá los cambios para publicarlo." : "Portada cargada. Guardá los cambios para publicarla.");
    }
    setUploading("");
    event.target.value = "";
  }

  async function save() {
    if (!client || !businessId) return;
    setSaving(true); setError(""); setMessage("");
    const { error: saveError } = await client.from("business_public_profiles").update({
      theme_style: appearance.theme_style,
      font_family: appearance.font_family,
      logo_position: appearance.logo_position,
      primary_color: appearance.primary_color,
      secondary_color: appearance.secondary_color,
      background_color: appearance.background_color,
      logo_url: appearance.logo_url || null,
      cover_url: appearance.cover_url || null
    }).eq("business_id", businessId);
    if (saveError) setError("No pudimos guardar los cambios: " + saveError.message);
    else setMessage("Apariencia guardada. La página pública ya tiene los nuevos ajustes.");
    setSaving(false);
  }

  async function logout() {
    if (client) await client.auth.signOut();
    router.replace("/ingresar");
  }

  const fontStacks: Record<Appearance["font_family"], string> = { modern: "Arial, Helvetica, sans-serif", elegant: "Georgia, serif", rounded: "'Trebuchet MS', Arial, sans-serif", classic: "Verdana, Geneva, sans-serif", system: "system-ui, sans-serif", mono: "'Courier New', monospace", editorial: "'Palatino Linotype', Palatino, serif", humanist: "Tahoma, Geneva, sans-serif", geometric: "'Century Gothic', Futura, sans-serif", book: "'Book Antiqua', Palatino, serif", serif: "'Times New Roman', Times, serif", clean: "Inter, 'Segoe UI', sans-serif" };
  const previewStyle = {
    "--preview-font-family": fontStacks[appearance.font_family],
    "--preview-primary": appearance.primary_color,
    "--preview-secondary": appearance.secondary_color,
    "--preview-background": appearance.background_color
  } as React.CSSProperties;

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
        <Link className="sidebar-link active" href="/panel/apariencia">◈ Apariencia pública</Link>
        <div className="sidebar-bottom"><div className="sidebar-help">Personalizá la página que ven tus clientes.</div><button className="logout-button" onClick={logout}>↪ Cerrar sesión</button></div>
      </aside>
      <section className="dashboard-main">
        <header className="dashboard-topbar"><div><span className="topbar-caption">CONFIGURACIÓN DEL ESPACIO PÚBLICO</span><strong>{businessName}</strong></div><div className="user-avatar">A</div></header>
        <div className="dashboard-content">
          <div className="welcome-row"><div><span className="welcome-kicker">IDENTIDAD DEL NEGOCIO</span><h1>Apariencia pública</h1><p>Creá una identidad visual profesional para cualquier rubro: servicios, salud, belleza, deporte, comercios y más.</p></div><Link className="secondary-action" href="/panel">Volver al panel</Link></div>
          {loading ? <div className="dashboard-message">Cargando configuración…</div> : <>
            <div className="appearance-layout">
              <section className="appearance-settings">
                <div className="appearance-card">
                  <h2>Estilo de la página</h2>
                  <p>Elegí cómo querés presentar tu negocio a los clientes.</p>
                  <div className="appearance-style-options">
                    <button type="button" className={appearance.theme_style === "minimal" ? "selected" : ""} onClick={() => change("theme_style", "minimal")}><strong>Minimalista</strong><small>Limpio, simple y con pocos elementos.</small></button>
                    <button type="button" className={appearance.theme_style === "classic" ? "selected" : ""} onClick={() => change("theme_style", "classic")}><strong>Clásico</strong><small>Equilibrado y profesional.</small></button>
                    <button type="button" className={appearance.theme_style === "visual" ? "selected" : ""} onClick={() => change("theme_style", "visual")}><strong>Visual</strong><small>Más protagonismo para imágenes y colores.</small></button>
                  </div>
                </div>
                <div className="appearance-card">
                  <h2>Tipo de letra</h2>
                  <p>Elegí la tipografía que mejor represente la identidad de tu negocio.</p>
                  <label className="appearance-font-picker">Familia tipográfica
                    <select value={appearance.font_family} onChange={e => change("font_family", e.target.value as Appearance["font_family"])}>
                      <option value="modern">Moderna — Arial</option>
                      <option value="elegant">Elegante — Georgia</option>
                      <option value="rounded">Amigable — Trebuchet MS</option>
                      <option value="classic">Clásica — Verdana</option>
                      <option value="system">Sistema — System UI</option>
                      <option value="mono">Técnica — Courier New</option>
                      <option value="editorial">Editorial — Palatino</option>
                      <option value="humanist">Humanista — Tahoma</option>
                      <option value="geometric">Geométrica — Century Gothic</option>
                      <option value="book">Libro — Book Antiqua</option>
                      <option value="serif">Tradicional — Times New Roman</option>
                      <option value="clean">Limpia — Inter / Segoe UI</option>
                    </select>
                  </label>
                </div>
                <div className="appearance-card">
                  <h2>Ubicación del logo</h2>
                  <p>El dueño del negocio decide cómo se presenta su marca en la portada pública.</p>
                  <div className="appearance-style-options appearance-logo-options">
                    <button type="button" className={appearance.logo_position === "left" ? "selected" : ""} onClick={() => change("logo_position", "left")}><strong>Izquierda</strong><small>Logo alineado a la izquierda.</small></button>
                    <button type="button" className={appearance.logo_position === "center" ? "selected" : ""} onClick={() => change("logo_position", "center")}><strong>Centro</strong><small>Logo centrado y protagonista.</small></button>
                    <button type="button" className={appearance.logo_position === "right" ? "selected" : ""} onClick={() => change("logo_position", "right")}><strong>Derecha</strong><small>Logo alineado a la derecha.</small></button>
                  </div>
                </div>
                <div className="appearance-card">
                  <h2>Colores</h2>
                  <p>Seleccioná los colores principales de tu página.</p>
                  <div className="appearance-color-grid">
                    <label>Color principal<input type="color" value={appearance.primary_color} onChange={e => change("primary_color", e.target.value)} /><small>{appearance.primary_color}</small></label>
                    <label>Color secundario<input type="color" value={appearance.secondary_color} onChange={e => change("secondary_color", e.target.value)} /><small>{appearance.secondary_color}</small></label>
                    <label>Fondo<input type="color" value={appearance.background_color} onChange={e => change("background_color", e.target.value)} /><small>{appearance.background_color}</small></label>
                  </div>
                </div>
                <div className="appearance-card">
                  <h2>Imágenes del negocio</h2>
                  <p>Subí imágenes propias en formato PNG, JPG o WEBP (máximo 5 MB).</p>
                  <div className="appearance-upload-grid">
                    <label className="appearance-upload">Logo del negocio{appearance.logo_url && <img src={appearance.logo_url} alt="Logo actual" />}<input type="file" accept="image/png,image/jpeg,image/webp" onChange={e => uploadImage("logo", e)} disabled={!!uploading} /><small>{uploading === "logo" ? "Subiendo…" : "Elegir logo"}</small></label>
                    <label className="appearance-upload">Imagen de portada{appearance.cover_url && <img className="cover-thumb" src={appearance.cover_url} alt="Portada actual" />}<input type="file" accept="image/png,image/jpeg,image/webp" onChange={e => uploadImage("cover", e)} disabled={!!uploading} /><small>{uploading === "cover" ? "Subiendo…" : "Elegir portada"}</small></label>
                  </div>
                  {appearance.logo_url && <button className="appearance-remove" type="button" onClick={() => change("logo_url", "")}>Quitar logo</button>}
                  {appearance.cover_url && <button className="appearance-remove" type="button" onClick={() => change("cover_url", "")}>Quitar portada</button>}
                </div>
                {error && <p className="agenda-feedback agenda-error">{error}</p>}
                {message && <p className="agenda-feedback agenda-success">{message}</p>}
                <button type="button" className="register-submit appearance-save" onClick={save} disabled={saving || !!uploading}>{saving ? "Guardando…" : "Guardar apariencia"}</button>
              </section>
              <section className="appearance-preview-wrap">
                <div className="appearance-preview-heading"><h2>Vista previa</h2><span>Ejemplo aproximado</span></div>
                <div className={"appearance-preview theme-" + appearance.theme_style} style={previewStyle}>
                  {appearance.cover_url && <img className="appearance-preview-cover" src={appearance.cover_url} alt="Portada de vista previa" />}
                  <div className={"appearance-preview-brand logo-" + appearance.logo_position}>{appearance.logo_url ? <img src={appearance.logo_url} alt="Logo" /> : <span>A</span>}<strong>{appearance.display_name}</strong></div>
                  <div className="appearance-preview-content"><small>{appearance.category}</small><h3>{appearance.display_name}</h3><p>{appearance.description || "Una breve presentación de tu negocio aparecerá aquí."}</p><div className="appearance-preview-service"><strong>Servicio de ejemplo</strong><span>$ 1.200</span></div><button type="button">Solicitar reserva</button></div>
                </div>
              </section>
            </div>
          </>}
          <div className="dashboard-footer">AgendaMax · Tu tiempo, organizado.</div>
        </div>
      </section>
    </main>
  );
}

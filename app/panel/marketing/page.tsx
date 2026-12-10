"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createClient, SupabaseClient } from "@supabase/supabase-js";
import QRCode from "qrcode";

type Campaign = {
  id: string; title: string; description: string | null; campaign_type: "post" | "promotion";
  image_url: string | null; discount_type: "percent" | "amount" | null; discount_value: number | null;
  promo_code: string | null; starts_at: string | null; ends_at: string | null;
  max_redemptions: number | null; redeemed_count: number; is_published: boolean; created_at: string;
};

export default function MarketingPage() {
  const router = useRouter();
  const [client, setClient] = useState<SupabaseClient | null>(null);
  const [businessId, setBusinessId] = useState("");
  const [businessName, setBusinessName] = useState("");
  const [category, setCategory] = useState("");
  const [slug, setSlug] = useState("");
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [type, setType] = useState<"post" | "promotion">("promotion");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [prompt, setPrompt] = useState("");
  const [imageUrl, setImageUrl] = useState("");
  const [discountType, setDiscountType] = useState<"percent" | "amount">("percent");
  const [discountValue, setDiscountValue] = useState("10");
  const [promoCode, setPromoCode] = useState("");
  const [startsAt, setStartsAt] = useState("");
  const [endsAt, setEndsAt] = useState("");
  const [maxRedemptions, setMaxRedemptions] = useState("");
  const [usedToday, setUsedToday] = useState(0);
  const [dailyLimit, setDailyLimit] = useState(5);
  const [qr, setQr] = useState<{ url: string; title: string; code: string } | null>(null);
  const [qrData, setQrData] = useState("");
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  useEffect(() => {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    if (!url || !key) { setError("Falta configurar Supabase."); setLoading(false); return; }
    const supabase = createClient(url, key);
    setClient(supabase);
    async function load() {
      const { data: session } = await supabase.auth.getSession();
      const user = session.session?.user;
      if (!user) { router.replace("/ingresar"); return; }
      const { data: business, error: businessError } = await supabase.from("businesses")
        .select("id,name,category").eq("owner_user_id", user.id).limit(1).maybeSingle();
      if (businessError || !business) { setError(businessError?.message || "No encontramos tu negocio."); setLoading(false); return; }
      setBusinessId(business.id); setBusinessName(business.name); setCategory(business.category || "");
      const [{ data: profile }, { data: rows, error: rowsError }, { count }] = await Promise.all([
        supabase.from("business_public_profiles").select("slug").eq("business_id", business.id).maybeSingle(),
        supabase.from("marketing_campaigns").select("*").eq("business_id", business.id).order("created_at", { ascending: false }),
        supabase.from("marketing_ai_usage").select("id", { count: "exact", head: true }).eq("business_id", business.id).gte("generated_at", new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), new Date().getUTCDate())).toISOString())
      ]);
      if (rowsError) setError("No pudimos cargar tus publicaciones: " + rowsError.message);
      setSlug(profile?.slug || "");
      setCampaigns((rows || []) as Campaign[]);
      setUsedToday(count || 0);
      setLoading(false);
    }
    load();
  }, [router]);

  async function generateImage() {
    if (!client || !businessId || prompt.trim().length < 8) { setError("Describí qué imagen querés crear (al menos 8 caracteres)."); return; }
    setGenerating(true); setError(""); setMessage("");
    const { data: sessionData } = await client.auth.getSession();
    const token = sessionData.session?.access_token;
    if (!token) { setError("Tu sesión expiró. Volvé a ingresar."); setGenerating(false); return; }
    try {
      const response = await fetch("/api/marketing/generate-image", {
        method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
        body: JSON.stringify({ businessId, prompt, category })
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "No se pudo generar la imagen.");
      setImageUrl(result.imageUrl); setUsedToday(result.usedToday); setDailyLimit(result.dailyLimit);
      setMessage("Imagen creada y guardada. Ahora podés preparar tu publicación.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo generar la imagen.");
    }
    setGenerating(false);
  }

  function resetForm() {
    setTitle(""); setDescription(""); setPrompt(""); setImageUrl(""); setType("promotion");
    setDiscountType("percent"); setDiscountValue("10"); setPromoCode(""); setStartsAt(""); setEndsAt(""); setMaxRedemptions("");
  }

  async function saveCampaign() {
    if (!client || !businessId) return;
    if (!title.trim()) { setError("Ingresá un título para la publicación."); return; }
    if (type === "promotion" && (!promoCode.trim() || Number(discountValue) <= 0)) { setError("Ingresá un código y un descuento válido."); return; }
    setSaving(true); setError(""); setMessage("");
    const payload = {
      business_id: businessId, title: title.trim(), description: description.trim() || null,
      campaign_type: type, image_url: imageUrl || null,
      discount_type: type === "promotion" ? discountType : null,
      discount_value: type === "promotion" ? Number(discountValue) : null,
      promo_code: type === "promotion" ? promoCode.trim().toUpperCase() : null,
      starts_at: type === "promotion" && startsAt ? new Date(startsAt).toISOString() : null,
      ends_at: type === "promotion" && endsAt ? new Date(endsAt).toISOString() : null,
      max_redemptions: type === "promotion" && maxRedemptions ? Number(maxRedemptions) : null
    };
    const { data, error: saveError } = await client.from("marketing_campaigns").insert(payload).select("*").single();
    if (saveError) setError("No pudimos guardar la publicación: " + saveError.message);
    else { setCampaigns(current => [data as Campaign, ...current]); setMessage("Publicación guardada."); resetForm(); }
    setSaving(false);
  }

  async function togglePublished(item: Campaign) {
    if (!client) return;
    const { error: updateError } = await client.from("marketing_campaigns").update({ is_published: !item.is_published }).eq("id", item.id).eq("business_id", businessId);
    if (updateError) setError("No se pudo actualizar: " + updateError.message);
    else setCampaigns(current => current.map(row => row.id === item.id ? { ...row, is_published: !row.is_published } : row));
  }

  async function deleteCampaign(item: Campaign) {
    if (!client || !window.confirm("¿Querés eliminar esta publicación?")) return;
    const { error: deleteError } = await client.from("marketing_campaigns").delete().eq("id", item.id).eq("business_id", businessId);
    if (deleteError) setError("No se pudo eliminar: " + deleteError.message);
    else setCampaigns(current => current.filter(row => row.id !== item.id));
  }

  async function showQr(item: Campaign) {
    if (!slug || !item.promo_code) return;
    const url = window.location.origin + "/reservar/" + slug + "?promo=" + encodeURIComponent(item.promo_code);
    try {
      const data = await QRCode.toDataURL(url, { width: 320, margin: 2, errorCorrectionLevel: "H" });
      setQr({ url, title: item.title, code: item.promo_code }); setQrData(data);
    } catch { setError("No pudimos crear el código QR."); }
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
        <Link className="sidebar-link" href="/panel/personal">♙ Personal y profesionales</Link>
        <Link className="sidebar-link" href="/panel/excepciones">▣ Excepciones y cierres</Link>
        <Link className="sidebar-link" href="/panel/clientes">♙ Clientes</Link>
        <Link className="sidebar-link" href="/panel/apariencia">◈ Apariencia pública</Link>
        <Link className="sidebar-link active" href="/panel/marketing">✦ Marketing y promociones</Link>
        <div className="sidebar-bottom"><div className="sidebar-help">Creá publicaciones y ofertas para tus clientes.</div><button className="logout-button" onClick={logout}>↪ Cerrar sesión</button></div>
      </aside>

      <section className="dashboard-main">
        <header className="dashboard-topbar"><div><span className="topbar-caption">PUBLICIDAD Y DIFUSIÓN</span><strong>{businessName || "Mi negocio"}</strong></div><div className="user-avatar">M</div></header>
        <div className="dashboard-content">
          <div className="welcome-row"><div><span className="welcome-kicker">HACÉ CRECER TU NEGOCIO</span><h1>Marketing y promociones</h1><p>Creá publicaciones, generá imágenes con IA y prepará descuentos para compartir.</p></div><Link className="secondary-action" href="/panel">Volver al panel</Link></div>

          {loading ? <div className="dashboard-message">Cargando marketing…</div> : <>
            <section className="public-profile-panel" style={{ display: "block", marginTop: 18 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
                <div><span className="welcome-kicker">GENERACIÓN CON INTELIGENCIA ARTIFICIAL</span><h2 style={{ margin: "6px 0" }}>Diseñá una imagen promocional</h2><p style={{ margin: 0 }}>La IA crea la imagen sin textos deformados. Después podés agregar el título y el descuento en tu publicación.</p></div>
                <div style={{ borderRadius: 12, background: "#eef8f2", color: "#14734d", padding: "10px 13px", fontWeight: 700, fontSize: 13 }}>Hoy: {usedToday} / {dailyLimit} imágenes</div>
              </div>
              <label style={{ display: "block", marginTop: 18, fontWeight: 650, fontSize: 13 }}>Describí la imagen que querés generar
                <textarea value={prompt} onChange={e => setPrompt(e.target.value)} rows={3} maxLength={700} placeholder="Ej.: una escena elegante de peluquería moderna, tonos beige y verde, una clienta disfrutando de un tratamiento capilar…" style={{ display: "block", width: "100%", marginTop: 7, padding: 12, border: "1px solid #d0d5dd", borderRadius: 10, font: "inherit", resize: "vertical" }} />
              </label>
              <button type="button" className="register-submit" onClick={generateImage} disabled={generating || usedToday >= dailyLimit} style={{ marginTop: 12, maxWidth: 280 }}>{generating ? "Generando imagen…" : usedToday >= dailyLimit ? "Límite diario alcanzado" : "✦ Generar imagen con IA"}</button>
              {imageUrl && <div style={{ marginTop: 16, maxWidth: 480 }}><img src={imageUrl} alt="Imagen promocional generada por IA" style={{ width: "100%", borderRadius: 14, display: "block" }} /></div>}
            </section>

            <section className="public-profile-panel" style={{ display: "block", marginTop: 18 }}>
              <span className="welcome-kicker">NUEVA PUBLICACIÓN</span><h2 style={{ margin: "6px 0" }}>Prepará tu contenido</h2>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(220px,1fr))", gap: 14, marginTop: 14 }}>
                <label style={{ fontSize: 13, fontWeight: 650 }}>Tipo de publicación<select value={type} onChange={e => setType(e.target.value as "post" | "promotion")} style={fieldStyle}><option value="promotion">Promoción / descuento</option><option value="post">Publicación informativa</option></select></label>
                <label style={{ fontSize: 13, fontWeight: 650 }}>Título<input value={title} onChange={e => setTitle(e.target.value)} placeholder="Ej.: 20% de descuento esta semana" style={fieldStyle} maxLength={100} /></label>
              </div>
              <label style={{ display: "block", fontSize: 13, fontWeight: 650, marginTop: 12 }}>Descripción<textarea value={description} onChange={e => setDescription(e.target.value)} rows={3} placeholder="Contale a tus clientes de qué se trata…" style={{ ...fieldStyle, resize: "vertical" }} maxLength={1000} /></label>
              {type === "promotion" && <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(150px,1fr))", gap: 12, marginTop: 12 }}>
                <label style={{ fontSize: 13, fontWeight: 650 }}>Tipo de descuento<select value={discountType} onChange={e => setDiscountType(e.target.value as "percent" | "amount")} style={fieldStyle}><option value="percent">Porcentaje (%)</option><option value="amount">Importe fijo</option></select></label>
                <label style={{ fontSize: 13, fontWeight: 650 }}>Descuento<input type="number" min="0.01" step="0.01" value={discountValue} onChange={e => setDiscountValue(e.target.value)} style={fieldStyle} /></label>
                <label style={{ fontSize: 13, fontWeight: 650 }}>Código promocional<input value={promoCode} onChange={e => setPromoCode(e.target.value.toUpperCase().replace(/[^A-Z0-9-]/g, ""))} placeholder="BIENVENIDO10" style={fieldStyle} maxLength={24} /></label>
                <label style={{ fontSize: 13, fontWeight: 650 }}>Válida desde<input type="date" value={startsAt} onChange={e => setStartsAt(e.target.value)} style={fieldStyle} /></label>
                <label style={{ fontSize: 13, fontWeight: 650 }}>Válida hasta<input type="date" value={endsAt} onChange={e => setEndsAt(e.target.value)} style={fieldStyle} /></label>
                <label style={{ fontSize: 13, fontWeight: 650 }}>Usos máximos (opcional)<input type="number" min="1" value={maxRedemptions} onChange={e => setMaxRedemptions(e.target.value)} placeholder="Sin límite" style={fieldStyle} /></label>
              </div>}
              {imageUrl && <div style={{ marginTop: 14, display: "flex", gap: 14, alignItems: "center", flexWrap: "wrap" }}><img src={imageUrl} alt="Vista previa" style={{ width: 112, height: 112, objectFit: "cover", borderRadius: 12 }} /><span style={{ fontSize: 13, color: "#475467" }}>Esta imagen se asociará a la publicación.</span></div>}
              <button type="button" className="register-submit" onClick={saveCampaign} disabled={saving} style={{ marginTop: 16, maxWidth: 240 }}>{saving ? "Guardando…" : "Guardar publicación"}</button>
            </section>

            {error && <p className="agenda-feedback agenda-error">{error}</p>}
            {message && <p className="agenda-feedback agenda-success">{message}</p>}

            <div className="dashboard-section-heading" style={{ marginTop: 26 }}><div><h2>Tus publicaciones</h2><p>Administrá las publicaciones y promociones de este negocio.</p></div></div>
            {campaigns.length ? <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(260px,1fr))", gap: 16 }}>
              {campaigns.map(item => <article key={item.id} className="public-profile-panel" style={{ display: "block", padding: 16 }}>
                {item.image_url && <img src={item.image_url} alt={item.title} style={{ width: "100%", aspectRatio: "16/9", objectFit: "cover", borderRadius: 10, marginBottom: 12 }} />}
                <span className="welcome-kicker">{item.campaign_type === "promotion" ? "PROMOCIÓN" : "PUBLICACIÓN"}</span><h3 style={{ margin: "6px 0" }}>{item.title}</h3><p style={{ fontSize: 13, color: "#667085", whiteSpace: "pre-wrap" }}>{item.description}</p>
                {item.campaign_type === "promotion" && <div style={{ border: "1px dashed #16845c", borderRadius: 10, padding: 10, margin: "10px 0" }}><strong>{item.discount_type === "percent" ? item.discount_value + "% de descuento" : "Descuento de " + item.discount_value}</strong><div style={{ fontSize: 13, marginTop: 4 }}>Código: <b>{item.promo_code}</b></div><small style={{ color: "#667085" }}>Usos: {item.redeemed_count}{item.max_redemptions ? " / " + item.max_redemptions : ""}</small></div>}
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 12 }}>
                  <button type="button" className="secondary-action" onClick={() => void togglePublished(item)}>{item.is_published ? "Despublicar" : "Publicar"}</button>
                  {item.campaign_type === "promotion" && <button type="button" className="secondary-action" onClick={() => void showQr(item)}>Ver código QR</button>}
                  <button type="button" onClick={() => void deleteCampaign(item)} style={{ border: "1px solid #fda29b", color: "#b42318", background: "white", borderRadius: 9, padding: "8px 10px" }}>Eliminar</button>
                </div>
              </article>)}
            </div> : <div className="public-profile-panel" style={{ display: "block", textAlign: "center", color: "#667085" }}>Todavía no creaste publicaciones ni promociones.</div>}
          </>}
          <div className="dashboard-footer">AgendaMax · Tu tiempo, organizado.</div>
        </div>
      </section>

      {qr && <div role="dialog" aria-modal="true" aria-label="Código QR de promoción" onClick={() => setQr(null)} style={{ position: "fixed", inset: 0, zIndex: 1200, background: "rgba(16,24,40,.55)", display: "grid", placeItems: "center", padding: 18 }}>
        <section onClick={e => e.stopPropagation()} style={{ background: "white", borderRadius: 18, padding: 22, width: "min(100%,380px)", textAlign: "center" }}>
          <h2 style={{ marginTop: 0 }}>Código QR</h2><p style={{ color: "#667085", fontSize: 13 }}>{qr.title}</p>
          {qrData && <img src={qrData} alt="Código QR de la promoción" style={{ width: 240, height: 240, maxWidth: "100%" }} />}
          <p><strong>{qr.code}</strong></p>
          <a href={qrData} download={"QR-" + qr.code + ".png"} className="secondary-action" style={{ display: "inline-block", textDecoration: "none" }}>Descargar QR</a>
          <p style={{ fontSize: 11, color: "#667085", overflowWrap: "anywhere" }}>{qr.url}</p>
          <button type="button" onClick={() => setQr(null)} className="register-submit">Cerrar</button>
        </section>
      </div>}
    </main>
  );
}

const fieldStyle: React.CSSProperties = {
  display: "block", width: "100%", marginTop: 7, padding: "11px 12px",
  border: "1px solid #d0d5dd", borderRadius: 10, background: "white", font: "inherit"
};

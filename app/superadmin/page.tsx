"use client";

import { useCallback, useEffect, useState } from "react";
import { createClient, SupabaseClient } from "@supabase/supabase-js";

type Business = {
  id: string;
  name: string;
  email: string;
  category: string;
  plan_code: "monthly" | "annual";
  subscription_status: string;
  created_at: string;
};
type Access = {
  business_id: string;
  access_mode: "free" | "paid";
  access_status: "enabled" | "suspended";
  plan_code: "monthly" | "annual";
  admin_note: string | null;
};
type SubscriptionDetail = {
  business_id: string;
  trial_started_at: string;
  trial_ends_at: string;
  subscription_started_at: string;
  subscription_ends_at: string;
  payment_status: "pending" | "paid" | "overdue" | "not_required";
  admin_note: string;
};
type Payment = {
  id: string;
  business_id: string;
  amount: number;
  currency_code: "UYU" | "USD" | "EUR";
  payment_status: "pending" | "paid" | "failed" | "refunded";
  payment_method: "cash" | "bank_transfer" | "mercado_pago" | "other";
  paid_at: string | null;
  reference: string | null;
  created_at: string;
};
type Announcement = { id: string; title: string; body: string; announcement_type: "update" | "maintenance" | "important"; is_published: boolean; published_at: string | null; created_at: string };
type BillingSettings = {
  monthly_price: number;
  annual_price: number;
  currency_code: "UYU" | "USD" | "EUR";
  trial_days: number;
};

export default function SuperadminPage() {
  const [client, setClient] = useState<SupabaseClient | null>(null);
  const [businesses, setBusinesses] = useState<Business[]>([]);
  const [access, setAccess] = useState<Record<string, Access>>({});
  const [subscriptions, setSubscriptions] = useState<Record<string, SubscriptionDetail>>({});
  const [payments, setPayments] = useState<Record<string, Payment[]>>({});
  const [paymentDrafts, setPaymentDrafts] = useState<Record<string, { amount: string; method: Payment["payment_method"]; reference: string }>>({});
  const [savingSubscription, setSavingSubscription] = useState("");
  const [savingPayment, setSavingPayment] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [billing, setBilling] = useState<BillingSettings>({ monthly_price: 0, annual_price: 0, currency_code: "UYU", trial_days: 10 });
  const [savingBilling, setSavingBilling] = useState(false);
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [announcementTitle, setAnnouncementTitle] = useState("");
  const [announcementBody, setAnnouncementBody] = useState("");
  const [announcementType, setAnnouncementType] = useState<Announcement["announcement_type"]>("update");
  const [savingAnnouncement, setSavingAnnouncement] = useState(false);
  const [editingAnnouncementId, setEditingAnnouncementId] = useState<string | null>(null);
  const [editAnnouncementTitle, setEditAnnouncementTitle] = useState("");
  const [editAnnouncementBody, setEditAnnouncementBody] = useState("");
  const [editAnnouncementType, setEditAnnouncementType] = useState<Announcement["announcement_type"]>("update");
  const [savingAnnouncementEdit, setSavingAnnouncementEdit] = useState(false);

  const load = useCallback(async (supabase: SupabaseClient) => {
    setLoading(true);
    setError("");
    const { data: auth } = await supabase.auth.getUser();
    if (!auth.user) {
      window.location.href = "/ingresar?destino=admin";
      return;
    }
    const role = auth.user.app_metadata?.role;
    if (role !== "superadmin") {
      setError("Esta cuenta no tiene permisos de superadministrador.");
      setLoading(false);
      return;
    }
    const [businessResult, accessResult, settingsResult, detailsResult, paymentsResult, announcementsResult] = await Promise.all([
      supabase.from("businesses").select("id,name,email,category,plan_code,subscription_status,created_at").order("created_at", { ascending: false }),
      supabase.from("business_access_control").select("business_id,access_mode,access_status,plan_code,admin_note"),
      supabase.from("subscription_settings").select("monthly_price,annual_price,currency_code,trial_days").eq("id", 1).maybeSingle(),
      supabase.from("business_subscription_details").select("business_id,trial_started_at,trial_ends_at,subscription_started_at,subscription_ends_at,payment_status,admin_note"),
      supabase.from("subscription_payments").select("id,business_id,amount,currency_code,payment_status,payment_method,paid_at,reference,created_at").order("created_at", { ascending: false }),
      supabase.from("platform_announcements").select("id,title,body,announcement_type,is_published,published_at,created_at").order("created_at", { ascending: false }).limit(30)
    ]);
    if (businessResult.error || accessResult.error || settingsResult.error || detailsResult.error || paymentsResult.error || announcementsResult.error) {
      setError("No pudimos cargar la administración: " + (businessResult.error?.message || accessResult.error?.message || settingsResult.error?.message || detailsResult.error?.message || paymentsResult.error?.message || announcementsResult.error?.message));
      setLoading(false);
      return;
    }
    setBusinesses((businessResult.data || []) as Business[]);
    const map: Record<string, Access> = {};
    (accessResult.data || []).forEach((item: Access) => { map[item.business_id] = item; });
    setAccess(map);
    const detailMap: Record<string, SubscriptionDetail> = {};
    (detailsResult.data || []).forEach((d: any) => {
      detailMap[d.business_id] = {
        business_id: d.business_id,
        trial_started_at: d.trial_started_at ? d.trial_started_at.slice(0, 10) : "",
        trial_ends_at: d.trial_ends_at ? d.trial_ends_at.slice(0, 10) : "",
        subscription_started_at: d.subscription_started_at ? d.subscription_started_at.slice(0, 10) : "",
        subscription_ends_at: d.subscription_ends_at ? d.subscription_ends_at.slice(0, 10) : "",
        payment_status: d.payment_status,
        admin_note: d.admin_note || ""
      };
    });
    setSubscriptions(detailMap);
    const paymentMap: Record<string, Payment[]> = {};
    (paymentsResult.data || []).forEach((p: Payment) => {
      paymentMap[p.business_id] = [...(paymentMap[p.business_id] || []), p];
    });
    setPayments(paymentMap);
    setAnnouncements((announcementsResult.data || []) as Announcement[]);
    if (settingsResult.data) setBilling({
      monthly_price: Number(settingsResult.data.monthly_price || 0),
      annual_price: Number(settingsResult.data.annual_price || 0),
      currency_code: settingsResult.data.currency_code,
      trial_days: Number(settingsResult.data.trial_days ?? 10)
    });
    setLoading(false);
  }, []);

  useEffect(() => {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    if (!url || !key) { setError("Falta configurar Supabase."); setLoading(false); return; }
    const supabase = createClient(url, key);
    setClient(supabase);
    void load(supabase);
  }, [load]);

  function change(id: string, patch: Partial<Access>) {
    setAccess(current => ({
      ...current,
      [id]: Object.assign(
        {
          business_id: id,
          access_mode: "paid" as const,
          access_status: "enabled" as const,
          plan_code: "monthly" as const,
          admin_note: ""
        },
        current[id] || {},
        patch,
        { business_id: id }
      )
    }));
  }

  async function save(id: string) {
    if (!client) return;
    const value = access[id] || { business_id: id, access_mode: "paid", access_status: "enabled", plan_code: "monthly", admin_note: "" };
    setSaving(id); setError(""); setMessage("");
    const { data: auth } = await client.auth.getUser();
    const { error: saveError } = await client.from("business_access_control").upsert({
      ...value,
      updated_by: auth.user?.id || null,
      updated_at: new Date().toISOString()
    }, { onConflict: "business_id" });
    if (saveError) setError("No se pudo guardar: " + saveError.message);
    else setMessage("Configuración guardada para " + (businesses.find(b => b.id === id)?.name || "el negocio") + ".");
    setSaving("");
  }

  function changeSubscription(id: string, patch: Partial<SubscriptionDetail>) {
    setSubscriptions(current => ({
      ...current,
      [id]: Object.assign(
        {
          business_id: id,
          trial_started_at: "",
          trial_ends_at: "",
          subscription_started_at: "",
          subscription_ends_at: "",
          payment_status: "pending" as const,
          admin_note: ""
        },
        current[id] || {},
        patch,
        { business_id: id }
      )
    }));
  }

  async function saveSubscription(id: string) {
    if (!client) return;
    const value = subscriptions[id] || {
      business_id: id, trial_started_at: "", trial_ends_at: "",
      subscription_started_at: "", subscription_ends_at: "",
      payment_status: "pending" as const, admin_note: ""
    };
    setSavingSubscription(id); setError(""); setMessage("");
    const { data: auth } = await client.auth.getUser();
    const toIso = (date: string) => date ? new Date(date + "T12:00:00").toISOString() : null;
    const { error: saveError } = await client.from("business_subscription_details").upsert({
      business_id: id,
      trial_started_at: toIso(value.trial_started_at),
      trial_ends_at: toIso(value.trial_ends_at),
      subscription_started_at: toIso(value.subscription_started_at),
      subscription_ends_at: toIso(value.subscription_ends_at),
      payment_status: value.payment_status,
      admin_note: value.admin_note,
      updated_by: auth.user?.id || null,
      updated_at: new Date().toISOString()
    }, { onConflict: "business_id" });
    if (saveError) setError("No se pudo guardar la suscripción: " + saveError.message);
    else setMessage("Suscripción actualizada para " + (businesses.find(b => b.id === id)?.name || "el negocio") + ".");
    setSavingSubscription("");
  }

  async function recordPayment(id: string) {
    if (!client) return;
    const draft = paymentDrafts[id] || { amount: "", method: "other" as const, reference: "" };
    const amount = Number(draft.amount);
    if (!draft.amount || !Number.isFinite(amount) || amount <= 0) {
      setError("Ingresá un importe de pago válido.");
      return;
    }
    setSavingPayment(id); setError(""); setMessage("");
    const { data: auth } = await client.auth.getUser();
    const { data, error: paymentError } = await client.from("subscription_payments").insert({
      business_id: id,
      amount,
      currency_code: billing.currency_code,
      payment_status: "paid",
      payment_method: draft.method,
      paid_at: new Date().toISOString(),
      reference: draft.reference.trim() || null,
      recorded_by: auth.user?.id || null
    }).select("id,business_id,amount,currency_code,payment_status,payment_method,paid_at,reference,created_at").single();
    if (paymentError) setError("No se pudo registrar el pago: " + paymentError.message);
    else {
      setPayments(current => ({ ...current, [id]: [data as Payment, ...(current[id] || [])] }));
      changeSubscription(id, { payment_status: "paid" });
      await client.from("business_subscription_details").upsert({
        business_id: id, payment_status: "paid", last_payment_at: new Date().toISOString(),
        updated_by: auth.user?.id || null, updated_at: new Date().toISOString()
      }, { onConflict: "business_id" });
      setPaymentDrafts(current => ({ ...current, [id]: { amount: "", method: "other", reference: "" } }));
      setMessage("Pago registrado para " + (businesses.find(b => b.id === id)?.name || "el negocio") + ".");
    }
    setSavingPayment("");
  }

  async function publishAnnouncement() {
    if (!client) return;
    const title = announcementTitle.trim();
    const body = announcementBody.trim();
    if (!title || !body) { setError("Completá el título y el contenido de la novedad."); return; }
    setSavingAnnouncement(true); setError(""); setMessage("");
    const { data: auth } = await client.auth.getUser();
    const { data, error: insertError } = await client.from("platform_announcements").insert({
      title, body, announcement_type: announcementType, is_published: true,
      published_at: new Date().toISOString(), created_by: auth.user?.id || null
    }).select("id,title,body,announcement_type,is_published,published_at,created_at").single();
    if (insertError) setError("No se pudo publicar la novedad: " + insertError.message);
    else {
      setAnnouncements(current => [data as Announcement, ...current]);
      setAnnouncementTitle(""); setAnnouncementBody("");
      setMessage("Novedad publicada. Ya aparece en los paneles de los negocios.");
    }
    setSavingAnnouncement(false);
  }

  function startAnnouncementEdit(item: Announcement) {
    setEditingAnnouncementId(item.id); setEditAnnouncementTitle(item.title); setEditAnnouncementBody(item.body); setEditAnnouncementType(item.announcement_type); setError(""); setMessage("");
  }
  async function saveAnnouncementEdit(id: string) {
    if (!client) return;
    const title = editAnnouncementTitle.trim(); const body = editAnnouncementBody.trim();
    if (!title || !body) { setError("Completá el título y el contenido de la novedad."); return; }
    setSavingAnnouncementEdit(true); setError(""); setMessage("");
    const { data, error: updateError } = await client.from("platform_announcements").update({ title, body, announcement_type: editAnnouncementType }).eq("id", id).select("id,title,body,announcement_type,is_published,published_at,created_at").single();
    if (updateError) setError("No se pudo guardar la edición: " + updateError.message);
    else { setAnnouncements(current => current.map(item => item.id === id ? data as Announcement : item)); setEditingAnnouncementId(null); setMessage("Novedad actualizada correctamente."); }
    setSavingAnnouncementEdit(false);
  }
  async function toggleAnnouncementPublication(item: Announcement) {
    if (!client) return;
    setError(""); setMessage(""); const nextPublished = !item.is_published;
    const { data, error: updateError } = await client.from("platform_announcements").update({ is_published: nextPublished, published_at: nextPublished ? new Date().toISOString() : null }).eq("id", item.id).select("id,title,body,announcement_type,is_published,published_at,created_at").single();
    if (updateError) setError("No se pudo cambiar la publicación: " + updateError.message);
    else { setAnnouncements(current => current.map(entry => entry.id === item.id ? data as Announcement : entry)); setMessage(nextPublished ? "Novedad publicada nuevamente." : "Novedad despublicada. Ya no aparecerá en los paneles de los negocios."); }
  }
  async function deleteAnnouncement(item: Announcement) {
    if (!client || !window.confirm('¿Eliminar definitivamente la novedad "' + item.title + '"? Esta acción no se puede deshacer.')) return;
    setError(""); setMessage("");
    const { error: deleteError } = await client.from("platform_announcements").delete().eq("id", item.id);
    if (deleteError) setError("No se pudo eliminar la novedad: " + deleteError.message);
    else { setAnnouncements(current => current.filter(entry => entry.id !== item.id)); if (editingAnnouncementId === item.id) setEditingAnnouncementId(null); setMessage("Novedad eliminada definitivamente."); }
  }

  async function saveBilling() {
    if (!client) return;
    setSavingBilling(true); setError(""); setMessage("");
    const { data: auth } = await client.auth.getUser();
    const { error: saveError } = await client.from("subscription_settings").upsert({
      id: 1,
      ...billing,
      updated_by: auth.user?.id || null,
      updated_at: new Date().toISOString()
    }, { onConflict: "id" });
    if (saveError) setError("No se pudo guardar la configuración de planes: " + saveError.message);
    else setMessage("Configuración de planes guardada correctamente.");
    setSavingBilling(false);
  }

  async function logout() {
    if (client) await client.auth.signOut();
    window.location.href = "/ingresar";
  }

  return (
    <main style={{ minHeight: "100vh", background: "#f4f6f8", padding: "28px 16px", color: "#17212b" }}>
      <div style={{ maxWidth: 1080, margin: "0 auto" }}>
        <header style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap", marginBottom: 24 }}>
          <div><div style={{ color: "#16845c", fontWeight: 800, letterSpacing: 1, fontSize: 12 }}>AGENDAMAX · ADMINISTRACIÓN</div><h1 style={{ margin: "6px 0", fontSize: 30 }}>Superadministrador</h1><p style={{ margin: 0, color: "#667085" }}>Controlá el acceso y la modalidad comercial de cada negocio.</p></div>
          <button onClick={logout} style={{ border: "1px solid #d0d5dd", borderRadius: 10, padding: "10px 14px", background: "white" }}>Cerrar sesión</button>
        </header>
        {loading ? <p>Cargando negocios…</p> : error ? <div role="alert" style={{ background: "#fff1f0", padding: 16, borderRadius: 12 }}>{error}</div> : <>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(160px,1fr))", gap: 12, marginBottom: 20 }}>
            <div style={{ background: "white", borderRadius: 14, padding: 18 }}><div style={{ color: "#667085", fontSize: 13 }}>Negocios registrados</div><strong style={{ fontSize: 28 }}>{businesses.length}</strong></div>
            <div style={{ background: "white", borderRadius: 14, padding: 18 }}><div style={{ color: "#667085", fontSize: 13 }}>Acceso gratuito</div><strong style={{ fontSize: 28 }}>{businesses.filter(b => access[b.id]?.access_mode === "free").length}</strong></div>
            <div style={{ background: "white", borderRadius: 14, padding: 18 }}><div style={{ color: "#667085", fontSize: 13 }}>Acceso pago</div><strong style={{ fontSize: 28 }}>{businesses.filter(b => (access[b.id]?.access_mode || "paid") === "paid").length}</strong></div>
          </div>
          {message && <p role="status" style={{ background: "#e9f7ef", padding: 12, borderRadius: 10 }}>{message}</p>}
          {error && <p role="alert" style={{ background: "#fff1f0", padding: 12, borderRadius: 10 }}>{error}</p>}
          <section style={{ background: "white", border: "1px solid #e4e7ec", borderRadius: 16, padding: 18, marginBottom: 18 }}>
            <h2 style={{ margin: "0 0 6px", fontSize: 20 }}>Novedades y actualizaciones</h2>
            <p style={{ margin: "0 0 14px", color: "#667085", fontSize: 13 }}>Publicá avisos que aparecerán en el centro de notificaciones de todos los negocios.</p>
            <div style={{ display: "grid", gap: 10 }}>
              <label style={{ display: "grid", gap: 6, fontSize: 13, fontWeight: 600 }}>Título
                <input value={announcementTitle} onChange={e => setAnnouncementTitle(e.target.value)} maxLength={100} placeholder="Ej. Nueva función disponible" style={{ padding: 11, border: "1px solid #d0d5dd", borderRadius: 9 }} />
              </label>
              <label style={{ display: "grid", gap: 6, fontSize: 13, fontWeight: 600 }}>Mensaje
                <textarea value={announcementBody} onChange={e => setAnnouncementBody(e.target.value)} rows={4} maxLength={1500} placeholder="Contá qué cambió o qué deben saber los negocios." style={{ padding: 11, border: "1px solid #d0d5dd", borderRadius: 9, resize: "vertical" }} />
              </label>
              <label style={{ display: "grid", gap: 6, fontSize: 13, fontWeight: 600 }}>Tipo de aviso
                <select value={announcementType} onChange={e => setAnnouncementType(e.target.value as Announcement["announcement_type"])} style={{ padding: 11, border: "1px solid #d0d5dd", borderRadius: 9, background: "white" }}>
                  <option value="update">Actualización</option><option value="maintenance">Mantenimiento</option><option value="important">Importante</option>
                </select>
              </label>
              <div style={{ display: "flex", justifyContent: "flex-end" }}><button onClick={() => void publishAnnouncement()} disabled={savingAnnouncement} style={{ border: 0, borderRadius: 10, padding: "11px 16px", background: "#16845c", color: "white", fontWeight: 700 }}>{savingAnnouncement ? "Publicando…" : "Publicar novedad"}</button></div>
            </div>
            <div style={{ borderTop: "1px solid #eaecf0", marginTop: 16, paddingTop: 12 }}>
              <strong style={{ fontSize: 14 }}>Últimas publicaciones</strong>
              {announcements.length ? announcements.map(item => <div key={item.id} style={{ padding: "12px 0", borderBottom: "1px solid #f0f1f3", fontSize: 13 }}>
                {editingAnnouncementId === item.id ? <div style={{ display: "grid", gap: 9 }}>
                  <input value={editAnnouncementTitle} onChange={e => setEditAnnouncementTitle(e.target.value)} maxLength={100} aria-label="Título de la novedad" style={{ padding: 10, border: "1px solid #d0d5dd", borderRadius: 9 }} />
                  <textarea value={editAnnouncementBody} onChange={e => setEditAnnouncementBody(e.target.value)} rows={4} maxLength={1500} aria-label="Mensaje de la novedad" style={{ padding: 10, border: "1px solid #d0d5dd", borderRadius: 9 }} />
                  <select value={editAnnouncementType} onChange={e => setEditAnnouncementType(e.target.value as Announcement["announcement_type"])} style={{ padding: 10, border: "1px solid #d0d5dd", borderRadius: 9, background: "white" }}><option value="update">Actualización</option><option value="maintenance">Mantenimiento</option><option value="important">Importante</option></select>
                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap", justifyContent: "flex-end" }}><button onClick={() => setEditingAnnouncementId(null)} style={{ padding: "8px 11px", border: "1px solid #d0d5dd", borderRadius: 8, background: "white" }}>Cancelar</button><button onClick={() => void saveAnnouncementEdit(item.id)} disabled={savingAnnouncementEdit} style={{ padding: "8px 11px", border: 0, borderRadius: 8, background: "#16845c", color: "white", fontWeight: 700 }}>{savingAnnouncementEdit ? "Guardando…" : "Guardar edición"}</button></div>
                </div> : <>
                  <div style={{ display: "flex", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}><span><strong>{item.title}</strong><br /><small style={{ color: "#667085" }}>{item.announcement_type === "important" ? "Importante" : item.announcement_type === "maintenance" ? "Mantenimiento" : "Actualización"} · {new Date(item.published_at || item.created_at).toLocaleDateString("es-UY")}</small></span><span style={{ color: item.is_published ? "#16845c" : "#b42318", fontWeight: 700 }}>{item.is_published ? "Publicada" : "Despublicada"}</span></div>
                  <p style={{ margin: "8px 0", color: "#475467", whiteSpace: "pre-wrap" }}>{item.body}</p>
                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}><button onClick={() => startAnnouncementEdit(item)} style={{ padding: "7px 10px", border: "1px solid #d0d5dd", borderRadius: 8, background: "white" }}>Editar</button><button onClick={() => void toggleAnnouncementPublication(item)} style={{ padding: "7px 10px", border: "1px solid #d0d5dd", borderRadius: 8, background: "white" }}>{item.is_published ? "Despublicar" : "Volver a publicar"}</button><button onClick={() => void deleteAnnouncement(item)} style={{ padding: "7px 10px", border: "1px solid #fecdca", borderRadius: 8, background: "#fff4f2", color: "#b42318" }}>Eliminar</button></div>
                </>}
              </div>) : <p style={{ color: "#667085", fontSize: 12 }}>Todavía no hay novedades.</p>}
            </div>
            <div style={{ height: 1, background: "#eaecf0", margin: "18px 0" }} />
            <h2 style={{ margin: "0 0 6px", fontSize: 20 }}>Planes y suscripciones</h2>
            <p style={{ margin: "0 0 16px", color: "#667085", fontSize: 13 }}>Configurá los precios de referencia y la duración del período de prueba. Todavía no se realizan cobros automáticos.</p>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(170px,1fr))", gap: 12 }}>
              <label style={{ display: "grid", gap: 6, fontSize: 13, fontWeight: 600 }}>Precio mensual
                <input type="number" min="0" step="0.01" value={billing.monthly_price} onChange={e => setBilling(v => ({ ...v, monthly_price: Math.max(0, Number(e.target.value)) }))} style={{ padding: 11, border: "1px solid #d0d5dd", borderRadius: 9 }} />
              </label>
              <label style={{ display: "grid", gap: 6, fontSize: 13, fontWeight: 600 }}>Precio anual
                <input type="number" min="0" step="0.01" value={billing.annual_price} onChange={e => setBilling(v => ({ ...v, annual_price: Math.max(0, Number(e.target.value)) }))} style={{ padding: 11, border: "1px solid #d0d5dd", borderRadius: 9 }} />
              </label>
              <label style={{ display: "grid", gap: 6, fontSize: 13, fontWeight: 600 }}>Moneda
                <select value={billing.currency_code} onChange={e => setBilling(v => ({ ...v, currency_code: e.target.value as BillingSettings["currency_code"] }))} style={{ padding: 11, border: "1px solid #d0d5dd", borderRadius: 9, background: "white" }}>
                  <option value="UYU">Pesos uruguayos (UYU)</option><option value="USD">Dólares (USD)</option><option value="EUR">Euros (EUR)</option>
                </select>
              </label>
              <label style={{ display: "grid", gap: 6, fontSize: 13, fontWeight: 600 }}>Días de prueba
                <input type="number" min="0" max="365" step="1" value={billing.trial_days} onChange={e => setBilling(v => ({ ...v, trial_days: Math.min(365, Math.max(0, Math.floor(Number(e.target.value)))) }))} style={{ padding: 11, border: "1px solid #d0d5dd", borderRadius: 9 }} />
              </label>
            </div>
            <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 14 }}>
              <button onClick={() => void saveBilling()} disabled={savingBilling} style={{ border: 0, borderRadius: 10, padding: "11px 16px", background: "#17212b", color: "white", fontWeight: 700 }}>{savingBilling ? "Guardando…" : "Guardar planes"}</button>
            </div>
          </section>
          <section style={{ display: "grid", gap: 14 }}>
            {businesses.map(business => {
              const item = access[business.id] || { business_id: business.id, access_mode: "paid" as const, access_status: "enabled" as const, plan_code: business.plan_code, admin_note: "" };
              return <article key={business.id} style={{ background: "white", border: "1px solid #e4e7ec", borderRadius: 16, padding: 18 }}>
                <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap", marginBottom: 14 }}>
                  <div><h2 style={{ margin: "0 0 4px", fontSize: 19 }}>{business.name}</h2><div style={{ color: "#667085", fontSize: 13 }}>{business.email} · {business.category}</div><div style={{ color: "#98a2b3", fontSize: 12, marginTop: 5 }}>Registrado: {new Date(business.created_at).toLocaleDateString("es-UY")}</div></div>
                  <span style={{ alignSelf: "flex-start", background: item.access_status === "enabled" ? "#e9f7ef" : "#fff1f0", color: item.access_status === "enabled" ? "#18794e" : "#b42318", borderRadius: 20, padding: "5px 10px", fontSize: 12, fontWeight: 700 }}>{item.access_status === "enabled" ? "Acceso habilitado" : "Suspendido"}</span>
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(180px,1fr))", gap: 12 }}>
                  <label style={{ display: "grid", gap: 6, fontSize: 13, fontWeight: 600 }}>Modalidad de acceso<select value={item.access_mode} onChange={e => change(business.id, { access_mode: e.target.value as Access["access_mode"] })} style={{ padding: 11, border: "1px solid #d0d5dd", borderRadius: 9, background: "white" }}><option value="free">Gratuito</option><option value="paid">Pago</option></select></label>
                  <label style={{ display: "grid", gap: 6, fontSize: 13, fontWeight: 600 }}>Estado del acceso<select value={item.access_status} onChange={e => change(business.id, { access_status: e.target.value as Access["access_status"] })} style={{ padding: 11, border: "1px solid #d0d5dd", borderRadius: 9, background: "white" }}><option value="enabled">Habilitado</option><option value="suspended">Suspendido</option></select></label>
                  <label style={{ display: "grid", gap: 6, fontSize: 13, fontWeight: 600 }}>Plan<select value={item.plan_code} onChange={e => change(business.id, { plan_code: e.target.value as Access["plan_code"] })} style={{ padding: 11, border: "1px solid #d0d5dd", borderRadius: 9, background: "white" }}><option value="monthly">Mensual</option><option value="annual">Anual</option></select></label>
                </div>
                <label style={{ display: "grid", gap: 6, fontSize: 13, fontWeight: 600, marginTop: 12 }}>Nota administrativa (opcional)<input value={item.admin_note || ""} onChange={e => change(business.id, { admin_note: e.target.value })} placeholder="Ej. cortesía comercial hasta diciembre" style={{ padding: 11, border: "1px solid #d0d5dd", borderRadius: 9 }} /></label>
                <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 14 }}><button onClick={() => void save(business.id)} disabled={saving === business.id} style={{ border: 0, borderRadius: 10, padding: "11px 16px", background: "#16845c", color: "white", fontWeight: 700 }}>{saving === business.id ? "Guardando…" : "Guardar cambios"}</button></div>
                <section style={{ borderTop: "1px solid #eaecf0", marginTop: 18, paddingTop: 16 }}>
                  <h3 style={{ margin: "0 0 12px", fontSize: 17 }}>Seguimiento de suscripción</h3>
                  {(() => {
                    const sub = subscriptions[business.id] || { business_id: business.id, trial_started_at: "", trial_ends_at: "", subscription_started_at: "", subscription_ends_at: "", payment_status: "pending" as const, admin_note: "" };
                    const fieldStyle = { padding: 10, border: "1px solid #d0d5dd", borderRadius: 9, minWidth: 0, width: "100%" };
                    const labelStyle = { display: "grid", gap: 6, fontSize: 12, fontWeight: 600 as const };
                    return <>
                      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(145px,1fr))", gap: 10 }}>
                        <label style={labelStyle}>Inicio de prueba<input type="date" value={sub.trial_started_at} onChange={e => changeSubscription(business.id, { trial_started_at: e.target.value })} style={fieldStyle} /></label>
                        <label style={labelStyle}>Fin de prueba<input type="date" value={sub.trial_ends_at} onChange={e => changeSubscription(business.id, { trial_ends_at: e.target.value })} style={fieldStyle} /></label>
                        <label style={labelStyle}>Inicio del plan<input type="date" value={sub.subscription_started_at} onChange={e => changeSubscription(business.id, { subscription_started_at: e.target.value })} style={fieldStyle} /></label>
                        <label style={labelStyle}>Vencimiento del plan<input type="date" value={sub.subscription_ends_at} onChange={e => changeSubscription(business.id, { subscription_ends_at: e.target.value })} style={fieldStyle} /></label>
                        <label style={labelStyle}>Estado del pago<select value={sub.payment_status} onChange={e => changeSubscription(business.id, { payment_status: e.target.value as SubscriptionDetail["payment_status"] })} style={fieldStyle}><option value="pending">Pendiente</option><option value="paid">Al día</option><option value="overdue">Vencido</option><option value="not_required">No requiere pago</option></select></label>
                      </div>
                      <label style={{ ...labelStyle, marginTop: 10 }}>Nota de suscripción<input value={sub.admin_note} onChange={e => changeSubscription(business.id, { admin_note: e.target.value })} placeholder="Observaciones sobre el plan o vencimiento" style={fieldStyle} /></label>
                      <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 10 }}><button onClick={() => void saveSubscription(business.id)} disabled={savingSubscription === business.id} style={{ border: 0, borderRadius: 9, padding: "10px 14px", background: "#344054", color: "white", fontWeight: 700 }}>{savingSubscription === business.id ? "Guardando…" : "Guardar suscripción"}</button></div>
                      <div style={{ borderTop: "1px solid #eaecf0", marginTop: 16, paddingTop: 14 }}>
                        <h4 style={{ margin: "0 0 10px", fontSize: 14 }}>Registrar un pago manual</h4>
                        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(135px,1fr))", gap: 9 }}>
                          <label style={labelStyle}>Importe<input type="number" min="0.01" step="0.01" value={paymentDrafts[business.id]?.amount || ""} onChange={e => setPaymentDrafts(v => ({ ...v, [business.id]: { amount: e.target.value, method: v[business.id]?.method || "other", reference: v[business.id]?.reference || "" } }))} placeholder="Ej. 640" style={fieldStyle} /></label>
                          <label style={labelStyle}>Medio<select value={paymentDrafts[business.id]?.method || "other"} onChange={e => setPaymentDrafts(v => ({ ...v, [business.id]: { amount: v[business.id]?.amount || "", method: e.target.value as Payment["payment_method"], reference: v[business.id]?.reference || "" } }))} style={fieldStyle}><option value="cash">Efectivo</option><option value="bank_transfer">Transferencia</option><option value="mercado_pago">Mercado Pago</option><option value="other">Otro</option></select></label>
                          <label style={labelStyle}>Referencia<input value={paymentDrafts[business.id]?.reference || ""} onChange={e => setPaymentDrafts(v => ({ ...v, [business.id]: { amount: v[business.id]?.amount || "", method: v[business.id]?.method || "other", reference: e.target.value } }))} placeholder="Opcional" style={fieldStyle} /></label>
                        </div>
                        <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 10 }}><button onClick={() => void recordPayment(business.id)} disabled={savingPayment === business.id} style={{ border: 0, borderRadius: 9, padding: "10px 14px", background: "#16845c", color: "white", fontWeight: 700 }}>{savingPayment === business.id ? "Registrando…" : "Registrar pago"}</button></div>
                        <h4 style={{ margin: "16px 0 8px", fontSize: 14 }}>Historial de pagos</h4>
                        {(payments[business.id] || []).length ? (payments[business.id] || []).map(p => <div key={p.id} style={{ display: "flex", justifyContent: "space-between", gap: 10, borderTop: "1px solid #f0f1f3", padding: "9px 0", fontSize: 12 }}><span>{p.paid_at ? new Date(p.paid_at).toLocaleDateString("es-UY") : new Date(p.created_at).toLocaleDateString("es-UY")} · {p.payment_method === "cash" ? "Efectivo" : p.payment_method === "bank_transfer" ? "Transferencia" : p.payment_method === "mercado_pago" ? "Mercado Pago" : "Otro"}{p.reference ? " · " + p.reference : ""}</span><strong>{p.amount.toLocaleString("es-UY", { style: "currency", currency: p.currency_code })}</strong></div>) : <p style={{ color: "#667085", fontSize: 12, margin: 0 }}>Todavía no hay pagos registrados.</p>}
                      </div>
                    </>;
                  })()}
                </section>
              </article>;
            })}
            {!businesses.length && <p>No hay negocios registrados todavía.</p>}
          </section>
        </>}
      </div>
    </main>
  );
}

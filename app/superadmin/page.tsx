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
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [billing, setBilling] = useState<BillingSettings>({ monthly_price: 0, annual_price: 0, currency_code: "UYU", trial_days: 10 });
  const [savingBilling, setSavingBilling] = useState(false);

  const load = useCallback(async (supabase: SupabaseClient) => {
    setLoading(true);
    setError("");
    const { data: auth } = await supabase.auth.getUser();
    if (!auth.user) {
      window.location.href = "/ingresar";
      return;
    }
    const role = auth.user.app_metadata?.role;
    if (role !== "superadmin") {
      setError("Esta cuenta no tiene permisos de superadministrador.");
      setLoading(false);
      return;
    }
    const [businessResult, accessResult, settingsResult] = await Promise.all([
      supabase.from("businesses").select("id,name,email,category,plan_code,subscription_status,created_at").order("created_at", { ascending: false }),
      supabase.from("business_access_control").select("business_id,access_mode,access_status,plan_code,admin_note"),
      supabase.from("subscription_settings").select("monthly_price,annual_price,currency_code,trial_days").eq("id", 1).maybeSingle()
    ]);
    if (businessResult.error || accessResult.error || settingsResult.error) {
      setError("No pudimos cargar la administración: " + (businessResult.error?.message || accessResult.error?.message || settingsResult.error?.message));
      setLoading(false);
      return;
    }
    setBusinesses((businessResult.data || []) as Business[]);
    const map: Record<string, Access> = {};
    (accessResult.data || []).forEach((item: Access) => { map[item.business_id] = item; });
    setAccess(map);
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
              </article>;
            })}
            {!businesses.length && <p>No hay negocios registrados todavía.</p>}
          </section>
        </>}
      </div>
    </main>
  );
}

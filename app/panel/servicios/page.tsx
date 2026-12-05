"use client";

import { FormEvent, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createClient, SupabaseClient } from "@supabase/supabase-js";

type Service = {
  id: string;
  name: string;
  description: string | null;
  duration_minutes: number;
  price: number;
  is_active: boolean;
};

export default function ServicesPage() {
  const router = useRouter();
  const [client, setClient] = useState<SupabaseClient | null>(null);
  const [businessId, setBusinessId] = useState("");
  const [businessName, setBusinessName] = useState("");
  const [services, setServices] = useState<Service[]>([]);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [duration, setDuration] = useState("30");
  const [price, setPrice] = useState("0");
  const [editingId, setEditingId] = useState<string | null>(null);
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

    async function load() {
      const { data: sessionData } = await supabase.auth.getSession();
      const user = sessionData.session?.user;
      if (!user) {
        router.replace("/ingresar");
        return;
      }
      const { data: business, error: businessError } = await supabase
        .from("businesses")
        .select("id,name")
        .eq("owner_user_id", user.id)
        .limit(1)
        .maybeSingle();
      if (businessError || !business) {
        setError(businessError?.message || "No encontramos un negocio asociado a esta cuenta.");
        setLoading(false);
        return;
      }
      setBusinessId(business.id);
      setBusinessName(business.name);
      const { data, error: servicesError } = await supabase
        .from("services")
        .select("id,name,description,duration_minutes,price,is_active")
        .eq("business_id", business.id)
        .order("created_at", { ascending: false });
      if (servicesError) setError(servicesError.message);
      else setServices((data || []) as Service[]);
      setLoading(false);
    }
    load();
  }, [router]);

  function resetForm() {
    setName("");
    setDescription("");
    setDuration("30");
    setPrice("0");
    setEditingId(null);
  }

  async function saveService(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!client || !businessId) return;
    const durationValue = Number(duration);
    const priceValue = Number(price);
    if (!name.trim() || !Number.isInteger(durationValue) || durationValue <= 0 || !Number.isFinite(priceValue) || priceValue < 0) {
      setError("Revisá el nombre, la duración y el precio.");
      return;
    }
    setSaving(true);
    setError("");
    setMessage("");
    const values = {
      name: name.trim(),
      description: description.trim() || null,
      duration_minutes: durationValue,
      price: priceValue,
      business_id: businessId
    };
    const result = editingId
      ? await client.from("services").update(values).eq("id", editingId).eq("business_id", businessId)
      : await client.from("services").insert(values);
    if (result.error) {
      setError("No pudimos guardar el servicio: " + result.error.message);
    } else {
      setMessage(editingId ? "Servicio actualizado." : "Servicio agregado.");
      resetForm();
      const { data } = await client.from("services").select("id,name,description,duration_minutes,price,is_active").eq("business_id", businessId).order("created_at", { ascending: false });
      setServices((data || []) as Service[]);
    }
    setSaving(false);
  }

  function editService(service: Service) {
    setEditingId(service.id);
    setName(service.name);
    setDescription(service.description || "");
    setDuration(String(service.duration_minutes));
    setPrice(String(service.price));
    setError("");
    setMessage("");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function toggleService(service: Service) {
    if (!client || !businessId) return;
    const { error: updateError } = await client.from("services").update({ is_active: !service.is_active }).eq("id", service.id).eq("business_id", businessId);
    if (updateError) setError(updateError.message);
    else setServices(current => current.map(item => item.id === service.id ? { ...item, is_active: !item.is_active } : item));
  }

  async function deleteService(service: Service) {
    if (!client || !businessId) return;
    if (!window.confirm('¿Querés eliminar el servicio "' + service.name + '"?')) return;
    const { error: deleteError } = await client.from("services").delete().eq("id", service.id).eq("business_id", businessId);
    if (deleteError) setError("No se pudo eliminar. Si ya tiene reservas asociadas, primero deberá conservarse para el historial.");
    else setServices(current => current.filter(item => item.id !== service.id));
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
        <Link className="sidebar-link active" href="/panel/servicios">✳ Mis servicios</Link>
        <a className="sidebar-link" href="/panel#agenda">▣ Agenda</a>
        <a className="sidebar-link" href="/panel#horarios">◷ Horarios</a>
        <div className="sidebar-bottom"><div className="sidebar-help">Tu espacio es privado.<br/><span>Solo tu negocio administra estos servicios.</span></div><button className="logout-button" onClick={logout}>↪ Cerrar sesión</button></div>
      </aside>
      <section className="dashboard-main">
        <header className="dashboard-topbar"><div><span className="topbar-caption">ESPACIO DE TRABAJO</span><strong>{businessName || "Mi negocio"}</strong></div><div className="user-avatar">A</div></header>
        <div className="dashboard-content">
          <div className="welcome-row"><div><span className="welcome-kicker">CONFIGURACIÓN DEL NEGOCIO</span><h1>Mis servicios</h1><p>Cargá manualmente los servicios que ofrece tu negocio.</p></div><Link className="services-back-link" href="/panel">Volver al panel</Link></div>
          {loading ? <div className="dashboard-message">Cargando tus servicios…</div> : error && !businessId ? <div className="dashboard-error">{error}</div> : <>
            <form className="service-form" onSubmit={saveService}>
              <h2>{editingId ? "Editar servicio" : "Agregar un servicio"}</h2>
              <label>Nombre del servicio<input value={name} onChange={e => setName(e.target.value)} placeholder="Ej.: Corte de cabello" required maxLength={100}/></label>
              <label>Descripción (opcional)<textarea value={description} onChange={e => setDescription(e.target.value)} placeholder="Contá brevemente en qué consiste" rows={3}/></label>
              <div className="service-form-row">
                <label>Duración (minutos)<input type="number" min="1" step="1" value={duration} onChange={e => setDuration(e.target.value)} required/></label>
                <label>Precio<input type="number" min="0" step="0.01" value={price} onChange={e => setPrice(e.target.value)} required/></label>
              </div>
              <div className="service-form-actions"><button className="register-submit" type="submit" disabled={saving}>{saving ? "Guardando…" : editingId ? "Guardar cambios" : "Agregar servicio"}</button>{editingId && <button type="button" className="service-cancel" onClick={resetForm}>Cancelar</button>}</div>
              {error && <p className="service-error">{error}</p>}{message && <p className="service-success">{message}</p>}
            </form>
            <div className="dashboard-section-heading"><div><h2>Servicios de {businessName}</h2><p>Estos datos pertenecen únicamente a tu negocio.</p></div></div>
            {services.length === 0 ? <div className="service-empty"><strong>Todavía no agregaste servicios</strong><p>Completá el formulario para cargar el primero.</p></div> : <div className="service-list">{services.map(service => <article className="service-item" key={service.id}><div className="service-item-main"><strong>{service.name}</strong>{service.description && <p>{service.description}</p>}<small>{service.duration_minutes} minutos · {Number(service.price).toLocaleString("es-UY", {minimumFractionDigits: 2})}</small></div><span className={service.is_active ? "service-active" : "service-inactive"}>{service.is_active ? "Activo" : "Inactivo"}</span><div className="service-item-actions"><button type="button" onClick={() => editService(service)}>Editar</button><button type="button" onClick={() => toggleService(service)}>{service.is_active ? "Desactivar" : "Activar"}</button><button type="button" className="service-delete" onClick={() => deleteService(service)}>Eliminar</button></div></article>)}</div>}
          </>}
          <div className="dashboard-footer">AgendaMax · Tu tiempo, organizado.</div>
        </div>
      </section>
    </main>
  );
}

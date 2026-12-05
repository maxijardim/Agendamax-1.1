"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createClient, SupabaseClient } from "@supabase/supabase-js";

type ExceptionRow = {
  id: string;
  title: string;
  start_date: string;
  end_date: string;
  is_closed: boolean;
  open_time: string | null;
  close_time: string | null;
};

const blankForm = {
  title: "",
  start_date: "",
  end_date: "",
  is_closed: true,
  open_time: "09:00",
  close_time: "18:00"
};

export default function ExceptionsPage() {
  const router = useRouter();
  const [client, setClient] = useState<SupabaseClient | null>(null);
  const [businessId, setBusinessId] = useState("");
  const [businessName, setBusinessName] = useState("");
  const [items, setItems] = useState<ExceptionRow[]>([]);
  const [form, setForm] = useState(blankForm);
  const [editingId, setEditingId] = useState("");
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
      const { data, error: listError } = await supabase
        .from("business_special_days")
        .select("id,title,start_date,end_date,is_closed,open_time,close_time")
        .eq("business_id", business.id)
        .order("start_date", { ascending: true });
      if (listError) {
        setError("No pudimos cargar las excepciones: " + listError.message);
      } else {
        setItems((data || []) as ExceptionRow[]);
      }
      setLoading(false);
    }
    load();
  }, [router]);

  function resetForm() {
    setForm(blankForm);
    setEditingId("");
    setError("");
    setMessage("");
  }

  function startEdit(item: ExceptionRow) {
    setEditingId(item.id);
    setForm({
      title: item.title,
      start_date: item.start_date,
      end_date: item.end_date,
      is_closed: item.is_closed,
      open_time: item.open_time ? item.open_time.slice(0, 5) : "09:00",
      close_time: item.close_time ? item.close_time.slice(0, 5) : "18:00"
    });
    setError("");
    setMessage("");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function saveException(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!client || !businessId) return;
    if (!form.title.trim() || !form.start_date || !form.end_date) {
      setError("Completá el nombre y las fechas.");
      return;
    }
    if (form.end_date < form.start_date) {
      setError("La fecha final no puede ser anterior a la fecha inicial.");
      return;
    }
    if (!form.is_closed && (!form.open_time || !form.close_time || form.close_time <= form.open_time)) {
      setError("El horario especial debe tener un cierre posterior a la apertura.");
      return;
    }

    setSaving(true);
    setError("");
    setMessage("");
    const payload = {
      business_id: businessId,
      title: form.title.trim(),
      start_date: form.start_date,
      end_date: form.end_date,
      is_closed: form.is_closed,
      open_time: form.is_closed ? null : form.open_time,
      close_time: form.is_closed ? null : form.close_time
    };

    const result = editingId
      ? await client.from("business_special_days").update(payload).eq("id", editingId).eq("business_id", businessId)
      : await client.from("business_special_days").insert(payload);

    if (result.error) {
      setError("No pudimos guardar la excepción: " + result.error.message);
      setSaving(false);
      return;
    }

    const { data, error: refreshError } = await client
      .from("business_special_days")
      .select("id,title,start_date,end_date,is_closed,open_time,close_time")
      .eq("business_id", businessId)
      .order("start_date", { ascending: true });
    if (refreshError) {
      setError("Se guardó, pero no pudimos actualizar la lista: " + refreshError.message);
    } else {
      setItems((data || []) as ExceptionRow[]);
      setMessage(editingId ? "Excepción actualizada correctamente." : "Excepción agregada correctamente.");
      resetForm();
    }
    setSaving(false);
  }

  async function deleteException(id: string) {
    if (!client || !businessId) return;
    if (!window.confirm("¿Querés eliminar esta excepción?")) return;
    const { error: deleteError } = await client
      .from("business_special_days")
      .delete()
      .eq("id", id)
      .eq("business_id", businessId);
    if (deleteError) {
      setError("No pudimos eliminar la excepción: " + deleteError.message);
      return;
    }
    setItems(current => current.filter(item => item.id !== id));
    if (editingId === id) resetForm();
    setMessage("Excepción eliminada.");
    setError("");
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
        <Link className="sidebar-link" href="/panel/servicios">✳ Mis servicios</Link>
        <Link className="sidebar-link" href="/panel/horarios">◷ Horarios</Link>
        <Link className="sidebar-link active" href="/panel/excepciones">▣ Excepciones y cierres</Link>
        <a className="sidebar-link" href="/panel#agenda">▣ Agenda</a>
        <div className="sidebar-bottom"><div className="sidebar-help">Tu espacio es privado.<br/><span>Solo tu negocio administra estas fechas.</span></div><button className="logout-button" onClick={logout}>↪ Cerrar sesión</button></div>
      </aside>
      <section className="dashboard-main">
        <header className="dashboard-topbar"><div><span className="topbar-caption">ESPACIO DE TRABAJO</span><strong>{businessName || "Mi negocio"}</strong></div><div className="user-avatar">A</div></header>
        <div className="dashboard-content">
          <div className="welcome-row"><div><span className="welcome-kicker">CALENDARIO DEL NEGOCIO</span><h1>Excepciones y cierres</h1><p>Administrá feriados, vacaciones, licencias y horarios especiales.</p></div><Link className="services-back-link" href="/panel">Volver al panel</Link></div>
          {loading ? <div className="dashboard-message">Cargando excepciones…</div> : error && !businessId ? <div className="dashboard-error">{error}</div> : <>
            <form className="service-form exception-form" onSubmit={saveException}>
              <h2>{editingId ? "Editar excepción" : "Agregar una excepción"}</h2>
              <label>Nombre o motivo<input value={form.title} onChange={e => setForm({ ...form, title: e.target.value })} placeholder="Ej.: Feriado, vacaciones, licencia" required /></label>
              <div className="service-form-row">
                <label>Desde<input type="date" value={form.start_date} onChange={e => setForm({ ...form, start_date: e.target.value })} required /></label>
                <label>Hasta<input type="date" value={form.end_date} min={form.start_date || undefined} onChange={e => setForm({ ...form, end_date: e.target.value })} required /></label>
              </div>
              <label className="exception-check"><input type="checkbox" checked={form.is_closed} onChange={e => setForm({ ...form, is_closed: e.target.checked })} /> El negocio permanecerá cerrado durante estas fechas</label>
              {!form.is_closed && <div className="service-form-row">
                <label>Abre a las<input type="time" value={form.open_time} onChange={e => setForm({ ...form, open_time: e.target.value })} required /></label>
                <label>Cierra a las<input type="time" value={form.close_time} onChange={e => setForm({ ...form, close_time: e.target.value })} required /></label>
              </div>}
              {error && <p className="service-error">{error}</p>}
              {message && <p className="service-success">{message}</p>}
              <div className="service-form-actions">
                <button className="register-submit" type="submit" disabled={saving}>{saving ? "Guardando…" : editingId ? "Guardar cambios" : "Agregar excepción"}</button>
                {editingId && <button className="service-cancel" type="button" onClick={resetForm} disabled={saving}>Cancelar</button>}
              </div>
            </form>

            <div className="dashboard-section-heading"><div><h2>Fechas especiales registradas</h2><p>Estas fechas se administran por separado del horario semanal.</p></div></div>
            {items.length === 0 ? <div className="service-empty"><strong>Todavía no hay excepciones.</strong><p>Cuando agregues un feriado, licencia o vacaciones, aparecerá acá.</p></div> :
              <div className="exception-list">{items.map(item => <article className="exception-item" key={item.id}>
                <div className="exception-item-main"><strong>{item.title}</strong><p>{item.start_date === item.end_date ? item.start_date : item.start_date + " al " + item.end_date}</p><small>{item.is_closed ? "Negocio cerrado" : "Horario especial: " + String(item.open_time).slice(0,5) + " a " + String(item.close_time).slice(0,5)}</small></div>
                <div className="service-item-actions"><button type="button" onClick={() => startEdit(item)}>Editar</button><button type="button" className="service-delete" onClick={() => deleteException(item.id)}>Eliminar</button></div>
              </article>)}</div>}
          </>}
          <div className="dashboard-footer">AgendaMax · Tu tiempo, organizado.</div>
        </div>
      </section>
    </main>
  );
}

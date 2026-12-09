"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createClient, SupabaseClient } from "@supabase/supabase-js";

type Appointment = {
  id: string;
  customer_name: string;
  customer_phone: string;
  starts_at: string;
  status: string;
  service_id: string;
};
type Service = { id: string; name: string; price: number };
type Customer = {
  key: string;
  name: string;
  phone: string;
  visits: number;
  revenue: number;
  lastVisit: string;
  services: string[];
};
const monthValue = () => {
  const now = new Date();
  return now.getFullYear() + "-" + String(now.getMonth() + 1).padStart(2, "0");
};
const money = (value: number, currency: string) =>
  new Intl.NumberFormat("es-UY", { style: "currency", currency }).format(value);
const phoneKey = (value: string) => value.replace(/\D/g, "");
const whatsappNumber = (value: string) => {
  let digits = phoneKey(value);
  if (digits.startsWith("00")) digits = digits.slice(2);
  if (digits.startsWith("598")) return digits;
  if (digits.startsWith("0")) digits = digits.slice(1);
  return digits.length <= 9 ? "598" + digits : digits;
};

export default function CustomersPage() {
  const router = useRouter();
  const [client, setClient] = useState<SupabaseClient | null>(null);
  const [businessName, setBusinessName] = useState("Mi negocio");
  const [currency, setCurrency] = useState("UYU");
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [services, setServices] = useState<Service[]>([]);
  const [month, setMonth] = useState(monthValue);
  const [search, setSearch] = useState("");
  const [selectedCustomerKey, setSelectedCustomerKey] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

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
        .from("businesses").select("id,name,currency_code").eq("owner_user_id", user.id).limit(1).maybeSingle();
      if (businessError || !business) {
        setError(businessError?.message || "No encontramos un negocio asociado a esta cuenta.");
        setLoading(false); return;
      }
      setBusinessName(business.name);
      setCurrency(business.currency_code || "UYU");
      const [appointmentResult, serviceResult] = await Promise.all([
        supabase.from("appointments")
          .select("id,customer_name,customer_phone,starts_at,status,service_id")
          .eq("business_id", business.id).order("starts_at", { ascending: false }).limit(10000),
        supabase.from("services").select("id,name,price").eq("business_id", business.id)
      ]);
      if (appointmentResult.error) setError("No pudimos cargar los clientes: " + appointmentResult.error.message);
      else setAppointments((appointmentResult.data || []) as Appointment[]);
      if (serviceResult.error) setError("No pudimos cargar los servicios: " + serviceResult.error.message);
      else setServices((serviceResult.data || []) as Service[]);
      setLoading(false);
    }
    load();
  }, [router]);

  const serviceMap = useMemo(() => new Map(services.map(service => [service.id, service])), [services]);
  const monthlyCustomers = useMemo(() => {
    const [year, monthNumber] = month.split("-").map(Number);
    const groups = new Map<string, Customer>();
    appointments.forEach(appointment => {
      const phone = phoneKey(appointment.customer_phone || "");
      const key = phone || appointment.customer_name.trim().toLocaleLowerCase();
      if (!key) return;
      const service = serviceMap.get(appointment.service_id);
      const visitDate = new Date(appointment.starts_at);
      const inMonth = visitDate.getFullYear() === year && visitDate.getMonth() + 1 === monthNumber;
      const earns = appointment.status === "completed";
      const existing = groups.get(key) || {
        key, name: appointment.customer_name, phone: appointment.customer_phone,
        visits: 0, revenue: 0, lastVisit: appointment.starts_at, services: []
      };
      if (new Date(appointment.starts_at).getTime() > new Date(existing.lastVisit).getTime()) {
        existing.name = appointment.customer_name;
        existing.phone = appointment.customer_phone;
        existing.lastVisit = appointment.starts_at;
      }
      if (inMonth && earns) {
        existing.visits += 1;
        existing.revenue += Number(service?.price || 0);
        if (service?.name && !existing.services.includes(service.name)) existing.services.push(service.name);
      }
      groups.set(key, existing);
    });
    return Array.from(groups.values()).sort((a, b) => b.revenue - a.revenue || b.visits - a.visits || a.name.localeCompare(b.name));
  }, [appointments, month, serviceMap]);

  const filtered = monthlyCustomers.filter(customer =>
    (customer.name + " " + customer.phone).toLocaleLowerCase().includes(search.toLocaleLowerCase())
  );
  const selectedCustomer = monthlyCustomers.find(customer => customer.key === selectedCustomerKey) || null;
  const selectedHistory = selectedCustomer
    ? appointments
        .filter(appointment => {
          const phone = phoneKey(appointment.customer_phone || "");
          const key = phone || appointment.customer_name.trim().toLocaleLowerCase();
          return key === selectedCustomer.key;
        })
        .sort((a, b) => new Date(b.starts_at).getTime() - new Date(a.starts_at).getTime())
    : [];
  const totalVisits = monthlyCustomers.reduce((sum, customer) => sum + customer.visits, 0);
  const totalRevenue = monthlyCustomers.reduce((sum, customer) => sum + customer.revenue, 0);
  const customerCount = monthlyCustomers.filter(customer => customer.visits > 0).length;
  const monthLabel = new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 1, 1)
    .toLocaleDateString("es-UY", { month: "long", year: "numeric" });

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
        <Link className="sidebar-link active" href="/panel/clientes">♙ Clientes</Link>
        <div className="sidebar-bottom"><div className="sidebar-help">Tu espacio es privado.<br /><span>Solo tu negocio administra estos datos.</span></div><button className="logout-button" onClick={logout}>↪ Cerrar sesión</button></div>
      </aside>
      <section className="dashboard-main">
        <header className="dashboard-topbar"><div><span className="topbar-caption">ESPACIO DE TRABAJO</span><strong>{businessName}</strong></div><div className="user-avatar">A</div></header>
        <div className="dashboard-content">
          <div className="welcome-row"><div><span className="welcome-kicker">RELACIÓN CON CLIENTES</span><h1>Clientes</h1><p>Contactos registrados automáticamente a partir de las reservas.</p></div><Link className="secondary-action" href="/panel/agenda">Volver a la agenda</Link></div>
          {loading ? <div className="dashboard-message">Cargando clientes…</div> : error ? <div className="dashboard-error"><strong>No pudimos cargar los clientes</strong><p>{error}</p></div> : <>
            <section className="customer-month-toolbar">
              <label>Consultar mes<input type="month" value={month} onChange={event => setMonth(event.target.value)} /></label>
              <span>Resumen de {monthLabel}</span>
            </section>
            <div className="stats-grid customer-stats">
              <article className="stat-card"><div className="stat-icon blue">♙</div><span>Clientes atendidos</span><strong>{customerCount}</strong><small>Con al menos una visita marcada como atendida</small></article>
              <article className="stat-card"><div className="stat-icon green">▣</div><span>Visitas del mes</span><strong>{totalVisits}</strong><small>Turnos marcados como atendidos</small></article>
              <article className="stat-card"><div className="stat-icon orange">$</div><span>Ingresos del mes</span><strong>{money(totalRevenue, currency)}</strong><small>Según el precio actual de cada servicio</small></article>
            </div>
            <div className="customer-list-heading"><div><h2>Listado de clientes</h2><p>{monthlyCustomers.length} contactos encontrados · ordenados por ingreso mensual</p></div><input aria-label="Buscar cliente" placeholder="Buscar por nombre o WhatsApp" value={search} onChange={event => setSearch(event.target.value)} /></div>
            {filtered.length === 0 ? <div className="public-booking-empty">{monthlyCustomers.length ? "No encontramos clientes con esa búsqueda." : "Todavía no hay clientes registrados mediante reservas."}</div> : (
              <div className="customer-table-wrap"><table className="customer-table"><thead><tr><th>Cliente</th><th>WhatsApp</th><th>Visitas del mes</th><th>Ingreso del mes</th><th>Última reserva</th></tr></thead><tbody>
                {filtered.map(customer => {
                  const digits = whatsappNumber(customer.phone);
                  return <tr key={customer.key}>
                    <td><button type="button" onClick={() => setSelectedCustomerKey(customer.key)} style={{ border: 0, background: "transparent", padding: 0, textAlign: "left", color: "#175cd3", cursor: "pointer", fontWeight: 750 }}>{customer.name}</button><small>{customer.services.length ? customer.services.join(", ") : "Sin visitas este mes"}</small></td>
                    <td>{customer.phone ? <a href={digits ? "https://wa.me/" + digits : undefined} target="_blank" rel="noreferrer">{customer.phone}</a> : "—"}</td>
                    <td>{customer.visits}</td><td>{money(customer.revenue, currency)}</td><td>{new Date(customer.lastVisit).toLocaleDateString("es-UY")}</td>
                  </tr>;
                })}
              </tbody></table></div>
            )}
            {selectedCustomer && <section className="public-profile-panel" style={{ marginTop: 20, display: "block" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
                <div><span className="welcome-kicker">FICHA DEL CLIENTE</span><h2 style={{ margin: "5px 0" }}>{selectedCustomer.name}</h2><p style={{ margin: 0, color: "#667085" }}>{selectedCustomer.phone || "Sin teléfono registrado"}</p></div>
                <button type="button" className="secondary-action" onClick={() => setSelectedCustomerKey(null)}>Cerrar ficha</button>
              </div>
              <div className="stats-grid" style={{ marginTop: 16 }}>
                <article className="stat-card"><span>Visitas atendidas en {monthLabel}</span><strong>{selectedCustomer.visits}</strong></article>
                <article className="stat-card"><span>Ingresos del mes</span><strong>{money(selectedCustomer.revenue, currency)}</strong></article>
                <article className="stat-card"><span>Reservas en el historial</span><strong>{selectedHistory.length}</strong></article>
              </div>
              <h3 style={{ margin: "22px 0 10px" }}>Historial de reservas</h3>
              {selectedHistory.length ? <div className="customer-table-wrap"><table className="customer-table"><thead><tr><th>Fecha</th><th>Servicio</th><th>Estado</th><th>Teléfono</th></tr></thead><tbody>
                {selectedHistory.map(item => <tr key={item.id}><td>{new Date(item.starts_at).toLocaleString("es-UY", { dateStyle: "short", timeStyle: "short" })}</td><td>{serviceMap.get(item.service_id)?.name || "Servicio"}</td><td>{item.status === "completed" ? "Atendido" : item.status === "confirmed" ? "Confirmado" : item.status === "pending" ? "Pendiente" : item.status === "canceled" ? "Cancelado" : item.status === "rejected" ? "Rechazado" : item.status}</td><td>{item.customer_phone || "—"}</td></tr>)}
              </tbody></table></div> : <p style={{ color: "#667085" }}>Este cliente todavía no tiene reservas en el historial.</p>}
            </section>}
            <p className="customer-note">Los ingresos se calculan con los precios configurados actualmente en los servicios y solo cuentan turnos marcados como atendidos.</p>
          </>}
        </div>
      </section>
    </main>
  );
}

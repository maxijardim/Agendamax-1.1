"use client";

import { FormEvent, useState } from "react";
import Link from "next/link";
import { createClient } from "@supabase/supabase-js";

const rubros = [
  "Peluquerías y barberías",
  "Estética y belleza",
  "Clínicas y consultorios",
  "Psicología y odontología",
  "Veterinarias",
  "Talleres mecánicos",
  "Fotografía",
  "Gimnasios y clases",
  "Servicios técnicos",
  "Otros negocios",
];

export default function RegistroPage() {
  const [mensaje, setMensaje] = useState("");
  const [moneda, setMoneda] = useState("UYU");
  const [enviando, setEnviando] = useState(false);

  const precioMensual =
    moneda === "UYU" ? "640 UYU por mes" :
    moneda === "USD" ? "Precio en USD a configurar" :
    "Precio en EUR a configurar";

  async function enviarFormulario(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMensaje("");
    setEnviando(true);

    const form = new FormData(event.currentTarget);
    const negocio = String(form.get("negocio") || "").trim();
    const rubro = String(form.get("rubro") || "");
    const contacto = String(form.get("contacto") || "").trim();
    const email = String(form.get("email") || "").trim();
    const telefono = String(form.get("telefono") || "").trim();
    const pais = String(form.get("pais") || "UY");
    const plan = String(form.get("plan") || "mensual");

    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

    if (!supabaseUrl || !supabaseKey) {
      setMensaje("Falta configurar la conexión con Supabase en Vercel. Revisá las variables NEXT_PUBLIC_SUPABASE_URL y NEXT_PUBLIC_SUPABASE_ANON_KEY.");
      setEnviando(false);
      return;
    }

    const supabase = createClient(supabaseUrl, supabaseKey);
    const { data, error } = await supabase.auth.signUp({
      email,
      password: String(form.get("password") || ""),
      options: {
        data: {
          business_name: negocio,
          business_category: rubro,
          contact_name: contacto,
          phone: telefono,
          country_code: pais,
          currency_code: pais === "UY" ? "UYU" : pais === "EU" ? "EUR" : "USD",
          plan_code: plan === "anual" ? "annual" : "monthly",
        },
      },
    });

    if (error) {
      setMensaje(error.message);
      setEnviando(false);
      return;
    }

    if (!data.user) {
      setMensaje("No se pudo crear la cuenta. Revisá los datos e intentá nuevamente.");
      setEnviando(false);
      return;
    }

    if (!data.session) {
      setMensaje("La cuenta fue creada. Confirmá tu correo desde el mensaje de Supabase. Después volvé a AgendaMax e ingresá desde «Ya tengo una cuenta» para completar el alta del negocio.");
      setEnviando(false);
      return;
    }

    const slugBase = negocio
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "");
    const slug = `${slugBase || "negocio"}-${crypto.randomUUID().slice(0, 6)}`;

    const { error: businessError } = await supabase.from("businesses").insert({
      owner_user_id: data.user.id,
      name: negocio,
      slug,
      category: rubro,
      contact_name: contacto,
      email,
      phone: telefono,
      country_code: pais,
      currency_code: pais === "UY" ? "UYU" : pais === "EU" ? "EUR" : "USD",
      plan_code: plan === "anual" ? "annual" : "monthly",
    });

    if (businessError) {
      setMensaje(`La cuenta se creó, pero no pudimos guardar el negocio: ${businessError.message}. Iniciá sesión y contactá soporte para completar el alta.`);
      setEnviando(false);
      return;
    }

    setMensaje("¡Cuenta y negocio creados! Tu espacio privado quedó registrado. Próximamente podrás completar la configuración de servicios y horarios.");
    setEnviando(false);
  }

  return (
    <main className="register-page">
      <div className="register-wrap">
        <Link className="register-back" href="/">← Volver a AgendaMax</Link>
        <section className="register-card">
          <h1>Registrá tu negocio</h1>
          <p className="register-intro">
            Creá tu cuenta y tu espacio privado en AgendaMax para administrar tus turnos,
            clientes y servicios desde un solo lugar.
          </p>
          <form className="register-form" onSubmit={enviarFormulario}>
            <label>Nombre del negocio
              <input name="negocio" placeholder="Ej. Peluquería Central" required />
            </label>
            <label>Rubro
              <select name="rubro" defaultValue="" required>
                <option value="" disabled>Seleccioná el rubro</option>
                {rubros.map((rubro) => <option key={rubro} value={rubro}>{rubro}</option>)}
              </select>
            </label>
            <label>Nombre de contacto
              <input name="contacto" placeholder="Tu nombre" required />
            </label>
            <label>Correo electrónico
              <input name="email" type="email" placeholder="nombre@correo.com" required />
            </label>
            <label>Contraseña
              <input name="password" type="password" minLength={8} autoComplete="new-password" placeholder="Mínimo 8 caracteres" required />
            </label>
            <label>Teléfono
              <input name="telefono" type="tel" placeholder="099 123 456" required />
            </label>
            <label>País del negocio
              <select name="pais" defaultValue="UY" onChange={(event) => {
                const pais = event.target.value;
                setMoneda(pais === "UY" ? "UYU" : pais === "EU" ? "EUR" : "USD");
              }} required>
                <option value="UY">Uruguay</option>
                <option value="US">Estados Unidos</option>
                <option value="EU">España / Unión Europea</option>
                <option value="OT">Otros países (USD, sujeto a disponibilidad)</option>
              </select>
            </label>
            <label>Moneda de facturación
              <input name="moneda" value={moneda} readOnly />
            </label>
            <label>Elegí tu plan
              <select name="plan" defaultValue="mensual" required>
                <option value="mensual">Mensual — {precioMensual}</option>
                <option value="anual">Anual — precio a configurar</option>
              </select>
            </label>
            <p className="register-note">
              El precio internacional en USD o EUR será definido y publicado desde la administración de AgendaMax antes de habilitar la contratación.
            </p>
            <div className="register-note">
              <strong>Prueba gratuita de 10 días.</strong> Al registrarte comenzará tu prueba.
              Si cancelás antes de que termine, no se realizará ningún cobro.
            </div>
            <div className="register-note">
              <strong>Medio de pago:</strong> la asociación se realizará mediante Mercado Pago
              cuando la integración esté habilitada. No ingreses datos de tarjeta en este formulario.
            </div>
            <label className="payment-consent">
              <input name="autorizacion" type="checkbox" required />
              <span>Autorizo el cobro del plan seleccionado al finalizar los 10 días de prueba si no cancelo antes, y sus renovaciones posteriores.</span>
            </label>
            <button className="register-submit" type="submit" disabled={enviando}>
              {enviando ? "Creando cuenta..." : "Crear cuenta y negocio"}
            </button>
          </form>
          {mensaje && <p className="register-message" role="status">{mensaje}</p>}
          <p className="register-note">
            ¿Ya creaste tu cuenta? <Link href="/ingresar">Ingresá aquí</Link>.
          </p>
          <p className="register-note">
            <strong>Privacidad:</strong> cada negocio tendrá su propio espacio. Sus clientes,
            horarios y reservas estarán separados de los demás negocios.
          </p>
        </section>
      </div>
    </main>
  );
}

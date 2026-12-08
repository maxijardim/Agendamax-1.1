"use client";

import { FormEvent, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createClient } from "@supabase/supabase-js";

export default function IngresarPage() {
  const router = useRouter();
  const [mensaje, setMensaje] = useState("");
  const [enviando, setEnviando] = useState(false);

  async function ingresar(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMensaje("");
    setEnviando(true);

    const form = new FormData(event.currentTarget);
    const email = String(form.get("email") || "").trim();
    const password = String(form.get("password") || "");
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

    if (!supabaseUrl || !supabaseKey) {
      setMensaje("Falta configurar la conexión con Supabase en Vercel.");
      setEnviando(false);
      return;
    }

    const supabase = createClient(supabaseUrl, supabaseKey);
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });

    if (error || !data.user) {
      setMensaje(error?.message || "No se pudo iniciar sesión. Revisá el correo y la contraseña.");
      setEnviando(false);
      return;
    }

    // Confirmamos que el cliente tenga guardada la sesión que acaba de iniciar.
    const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
    const sessionUser = sessionData.session?.user;

    if (sessionError || !sessionUser) {
      setMensaje("El inicio de sesión fue aceptado, pero no quedó disponible la sesión para guardar el negocio. Volvé a ingresar.");
      setEnviando(false);
      return;
    }

    if (sessionUser.id !== data.user.id) {
      setMensaje("La sesión autenticada no coincide con la cuenta ingresada. Cerrá esta página y volvé a ingresar.");
      setEnviando(false);
      return;
    }

    const user = sessionUser;

    // El destino depende del acceso elegido en la portada.
    const destino = new URLSearchParams(window.location.search).get("destino");
    if (destino === "admin") {
      if (user.app_metadata?.role !== "superadmin") {
        setMensaje("Esta cuenta no tiene permisos de superadministrador.");
        setEnviando(false);
        return;
      }
      setMensaje("¡Bienvenido/a! Abriendo el panel de superadministrador…");
      router.replace("/superadmin");
      setEnviando(false);
      return;
    }
    const { data: existingBusiness, error: lookupError } = await supabase
      .from("businesses")
      .select("id, name, slug")
      .eq("owner_user_id", user.id)
      .limit(1)
      .maybeSingle();

    if (lookupError) {
      setMensaje("Iniciaste sesión, pero no pudimos consultar tu negocio: " + lookupError.message);
      setEnviando(false);
      return;
    }

    if (existingBusiness) {
      setMensaje("¡Bienvenido/a! Tu negocio «" + existingBusiness.name + "» está listo. ");
      router.push("/panel");
      setEnviando(false);
      return;
    }

    const metadata = user.user_metadata || {};
    const negocio = String(metadata.business_name || "").trim();
    const rubro = String(metadata.business_category || "");
    const contacto = String(metadata.contact_name || "");
    const telefono = String(metadata.phone || "");
    const pais = String(metadata.country_code || "UY");
    const moneda = String(metadata.currency_code || (pais === "UY" ? "UYU" : pais === "EU" ? "EUR" : "USD"));
    const plan = String(metadata.plan_code || "monthly");

    if (!negocio || !rubro) {
      setMensaje("Iniciaste sesión, pero no encontramos los datos del negocio asociados a esta cuenta. No crees otra cuenta; necesitaremos revisar el registro.");
      setEnviando(false);
      return;
    }

    const slugBase = negocio.normalize("NFD").replace(/[\\u0300-\\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
    const slug = (slugBase || "negocio") + "-" + crypto.randomUUID().slice(0, 6);

    // No solicitamos una respuesta SELECT en el mismo INSERT. La lectura se realiza
    // por separado, después de que el trigger haya asociado al propietario como miembro.
    const { error: businessError } = await supabase
      .from("businesses")
      .insert({
        owner_user_id: user.id,
        name: negocio,
        slug,
        category: rubro,
        contact_name: contacto,
        email: user.email || email,
        phone: telefono,
        country_code: pais,
        currency_code: moneda,
        plan_code: plan
      });

    if (businessError) {
      setMensaje("La sesión está activa, pero Supabase rechazó la creación del negocio. Detalle: " + businessError.message + " (código " + (businessError.code || "sin código") + "). No crees otra cuenta.");
      setEnviando(false);
      return;
    }

    setMensaje("¡Listo! Se creó tu negocio. Abriendo el panel…");
    router.push("/panel");
    setEnviando(false);
  }

  return (
    <main className="register-page">
      <div className="register-wrap">
        <Link className="register-back" href="/">← Volver a AgendaMax</Link>
        <section className="register-card">
          <h1>Ingresá a AgendaMax</h1>
          <p className="register-intro">Usá el mismo correo y contraseña con los que creaste tu cuenta y confirmaste tu email.</p>
          <form className="register-form" onSubmit={ingresar}>
            <label>Correo electrónico
              <input name="email" type="email" autoComplete="email" required />
            </label>
            <label>Contraseña
              <input name="password" type="password" autoComplete="current-password" required />
            </label>
            <button className="register-submit" type="submit" disabled={enviando}>
              {enviando ? "Ingresando..." : "Ingresar"}
            </button>
          </form>
          {mensaje && <p className="register-message" role="status">{mensaje}</p>}
          <p className="register-note">¿Todavía no tenés una cuenta? <Link href="/registro">Registrá tu negocio</Link>.</p>
        </section>
      </div>
    </main>
  );
}

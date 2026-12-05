"use client";

import { FormEvent, useState } from "react";
import Link from "next/link";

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

  const precioMensual =
    moneda === "UYU" ? "640 UYU por mes" :
    moneda === "USD" ? "Precio en USD a configurar" :
    "Precio en EUR a configurar";

  function enviarFormulario(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMensaje(
      "La selección del plan y la autorización quedaron preparadas en esta demostración. Todavía no se creó una cuenta ni se asoció un medio de pago. El próximo paso será conectar el registro seguro y Mercado Pago."
    );
  }

  return (
    <main className="register-page">
      <div className="register-wrap">
        <Link className="register-back" href="/">← Volver a AgendaMax</Link>
        <section className="register-card">
          <h1>Registrá tu negocio</h1>
          <p className="register-intro">
            Creá tu espacio privado en AgendaMax para administrar tus turnos,
            clientes y servicios desde un solo lugar.
          </p>
          <form className="register-form" onSubmit={enviarFormulario}>
            <label>
              Nombre del negocio
              <input name="negocio" placeholder="Ej. Peluquería Central" required />
            </label>
            <label>
              Rubro
              <select name="rubro" defaultValue="" required>
                <option value="" disabled>Seleccioná el rubro</option>
                {rubros.map((rubro) => <option key={rubro} value={rubro}>{rubro}</option>)}
              </select>
            </label>
            <label>
              Nombre de contacto
              <input name="contacto" placeholder="Tu nombre" required />
            </label>
            <label>
              Correo electrónico
              <input name="email" type="email" placeholder="nombre@correo.com" required />
            </label>
            <label>
              Teléfono
              <input name="telefono" type="tel" placeholder="099 123 456" required />
            </label>
            <label>
              País del negocio
              <select
                name="pais"
                defaultValue="UY"
                onChange={(event) => {
                  const pais = event.target.value;
                  setMoneda(pais === "UY" ? "UYU" : pais === "EU" ? "EUR" : "USD");
                }}
                required
              >
                <option value="UY">Uruguay</option>
                <option value="US">Estados Unidos</option>
                <option value="EU">España / Unión Europea</option>
                <option value="OT">Otros países (USD, sujeto a disponibilidad)</option>
              </select>
            </label>
            <label>
              Moneda de facturación
              <input name="moneda" value={moneda} readOnly />
            </label>
            <label>
              Elegí tu plan
              <select name="plan" defaultValue="mensual" required>
                <option value="mensual">Mensual — {precioMensual}</option>
                <option value="anual">Anual — precio a configurar</option>
              </select>
            </label>
            <p className="register-note">
              El precio internacional en USD o EUR será definido y publicado
              desde la administración de AgendaMax antes de habilitar la contratación.
              La moneda y los medios de pago disponibles dependerán del país.
            </p>
            <div className="register-note">
              <strong>Prueba gratuita de 10 días.</strong> Al registrarte comenzará
              tu prueba. Si cancelás antes de que termine, no se realizará ningún
              cobro. Si continuás, se cobrará el plan elegido y luego se renovará
              según su periodicidad.
            </div>
            <div className="register-note">
              <strong>Medio de pago:</strong> utilizaremos Mercado Pago para asociar
              tu medio de pago de forma segura. No ingreses datos de tarjeta en este
              formulario; la asociación se realizará en Mercado Pago cuando la
              integración esté habilitada.
            </div>
            <label className="payment-consent">
              <input name="autorizacion" type="checkbox" required />
              <span>Autorizo el cobro del plan seleccionado al finalizar los 10 días de prueba si no cancelo antes, y sus renovaciones posteriores.</span>
            </label>
            <button className="register-submit" type="submit">Continuar con el registro</button>
          </form>
          {mensaje && <p className="register-message" role="status">{mensaje}</p>}
          <p className="register-note">
            <strong>Privacidad:</strong> cada negocio tendrá su propio espacio.
            Sus clientes, horarios y reservas estarán separados de los demás negocios.
          </p>
        </section>
      </div>
    </main>
  );
}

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
              Elegí tu plan
              <select name="plan" defaultValue="mensual" required>
                <option value="mensual">Mensual — 640 UYU por mes</option>
                <option value="anual">Anual — precio a confirmar</option>
              </select>
            </label>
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

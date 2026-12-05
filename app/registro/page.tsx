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
      "¡Perfecto! El formulario está preparado. El registro de cuentas se activará cuando conectemos la base de datos segura de AgendaMax. Todavía no se creó una cuenta."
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
              Contraseña
              <input name="password" type="password" minLength={8} placeholder="Mínimo 8 caracteres" required />
            </label>
            <button className="register-submit" type="submit">Crear mi espacio</button>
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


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

export default function Home() {
  return (
    <main>
      <header className="header">
        <h2>🟢 AgendaMax</h2>
        <span>Tu tiempo, organizado.</span>
      </header>

      <section className="hero">
        <div className="hero-content">
          <p className="eyebrow">LA AGENDA DIGITAL PARA TU NEGOCIO</p>
          <h1>
            Tu negocio.
            <br />
            <span>Tu tiempo, organizado.</span>
          </h1>
          <p className="description">
            Organizá tus turnos, administrá tus clientes
            y permití que las personas reserven online
            de manera fácil y rápida.
          </p>

          <div className="actions">
            <a href="/registro" className="primary-button">
              Registrá tu negocio
            </a>
            <a href="/ingresar" className="secondary-button">
              Ya tengo una cuenta
            </a>
            <a href="/superadmin" className="secondary-button">
              Acceso superadministrador
            </a>
            <a href="#reservar" className="secondary-button">
              Ya tengo el enlace de mi negocio
            </a>
          </div>
        </div>
      </section>

      <section className="benefits">
        <h2>Todo tu negocio en un solo lugar</h2>
        <div className="benefit-grid">
          <article>
            <h3>📅 Agenda organizada</h3>
            <p>Administrá tus horarios y reservas.</p>
          </article>
          <article>
            <h3>👥 Tus clientes</h3>
            <p>Tené toda la información organizada.</p>
          </article>
          <article>
            <h3>💰 Control de ingresos</h3>
            <p>Consultá tus movimientos y ganancias.</p>
          </article>
        </div>
      </section>

      <section className="categories">
        <h2>Un espacio para cada negocio</h2>
        <p>AgendaMax se adapta a diferentes actividades.</p>
        <div className="grid">
          {rubros.map((rubro) => (
            <article key={rubro}>{rubro}</article>
          ))}
        </div>
      </section>

      <section className="join" id="registro">
        <h2>¿Tenés un negocio?</h2>
        <p>
          Sumate a AgendaMax y comenzá a organizar
          tus reservas desde un solo lugar.
        </p>
        <a href="/registro" className="primary-button">
          Registrá tu negocio
        </a>
      </section>

      <section className="join customer" id="reservar">
        <h2>¿Querés reservar un turno?</h2>
        <p>
          Entrá desde el enlace que te compartió el negocio.
          Vas a ver directamente sus servicios, precios y horarios
          para solicitar tu reserva.
        </p>
        <p>
          Cada negocio tiene su propia página de reservas dentro de AgendaMax.
        </p>
      </section>

      <footer>
        AgendaMax © 2026 · Tu tiempo, organizado.
      </footer>
    </main>
  );
}

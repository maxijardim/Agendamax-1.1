const rubros = [
  "Peluquerías y barberías",
  "Estética y belleza",
  "Clínicas y consultorios",
  "Psicología y odontología",
  "Veterinarias",
  "Talleres mecánicos",
  "Fotografía",
  "Gimnasios y clases",
  "Servicios técnicos"
];

export default function Home() {
  return (
    <main>
      <header>
        <h2>🟢 AgendaMax</h2>
        <span>Tu tiempo, organizado.</span>
      </header>

      <section className="hero">
        <h1>Tu negocio.<br />
          <span>Tu tiempo, organizado.</span>
        </h1>
        <p>
          Una plataforma para que tus clientes reserven online
          y vos administres tus turnos desde un solo lugar.
        </p>
        <a href="#rubros">Conocer AgendaMax</a>
      </section>

      <section id="rubros">
        <h2>Un espacio para cada negocio</h2>
        <p>AgendaMax se adapta a diferentes actividades.</p>
        <div className="grid">
          {rubros.map((rubro) => (
            <article key={rubro}>{rubro}</article>
          ))}
        </div>
      </section>

      <footer>AgendaMax © 2026 · Tu tiempo, organizado.</footer>
    </main>
  );
}

import { PressableSurface } from "./PressableCard.jsx";
import { FLOWS, hrefOf } from "./routes.js";

const STEPS = [
  {
    n: "01",
    when: "Al empezar el día",
    time: "1 minuto",
    title: "Mira cuánto te queda",
    text: "Abre Hoy. Solo lee el número grande y lo próximo que viene. No hace falta tocar nada.",
    go: { label: "Abrir Hoy", path: "/hoy" },
  },
  {
    n: "02",
    when: "Cada vez que gastas",
    time: "10 segundos",
    title: "Anota el monto y listo",
    text: "Gasto rápido: monto y Guardar. Concepto y categoría son opcionales; si no los pones, queda en Pendientes para después.",
    go: { label: "Anotar un gasto", path: "/hoy/anotar" },
  },
  {
    n: "03",
    when: "Al cerrar el día",
    time: "30 segundos",
    title: "Cierre: ¿cómo fueron tus gastos?",
    text: "Marca planeados, impulsivos o ambos, y si quieres una nota. Esto es tu diario: con los días ves tu patrón sin hacer cuentas.",
    go: { label: "Hacer el cierre", path: "/hoy/cierre" },
  },
  {
    n: "04",
    when: "Una vez por semana",
    time: "10 a 15 minutos",
    title: "Organiza y mira lo que viene",
    text: "En Presupuesto: registra lo que falte de un tirón, revisa el presupuesto, asigna los pendientes y mira tus deudas. Después pasa a Metas: aparta para lo que viene.",
    go: { label: "Abrir Presupuesto", path: "/plan" },
    then: { label: "Luego Metas", path: "/metas" },
  },
];

export default function Rutina() {
  return (
    <div className="s-stack s-routine">
      <section className="s-card s-soft">
        <p className="s-eyebrow">Tu rutina</p>
        <h2 className="s-routine-lead">Cuatro momentos. Si solo haces el 02, ya vas bien.</h2>
        <p className="s-muted">
          La app está pensada para no tener que decidir por dónde empezar: cada flujo abre en su primera pestaña y
          cada momento del día tiene un solo lugar.
        </p>
      </section>

      <ol className="s-flow-map">
        {STEPS.map((step) => (
          <PressableSurface as="li" key={step.n} className="s-flow-step" action={()=>{window.location.hash=hrefOf(step.go.path)}}>
            <span className="s-flow-n" aria-hidden="true">{step.n}</span>
            <div className="s-flow-body">
              <p className="s-eyebrow">{step.when} · {step.time}</p>
              <h3>{step.title}</h3>
              <p>{step.text}</p>
              <p className="s-flow-links">
                <a className="s-link" href={hrefOf(step.go.path)}>{step.go.label} →</a>
                {step.then ? <a className="s-link" href={hrefOf(step.then.path)}>{step.then.label} →</a> : null}
              </p>
            </div>
          </PressableSurface>
        ))}
      </ol>

      <div className="s-grid-2">
        <section className="s-card">
          <h3>Si hoy no puedes revisar</h3>
          <p className="s-muted">
            Anota solo el monto. Todo lo que quede sin categoría espera en Presupuesto → Pendientes hasta tu revisión
            semanal. No se pierde nada.
          </p>
        </section>
        <section className="s-card">
          <h3>Planeado no es pagado</h3>
          <p className="s-muted">
            Lo que pones en Metas no cuenta como gasto. Apartar tampoco mueve dinero: solo anota cuánto separaste.
            Cuando lo pagas, lo marcas y entra a tus movimientos.
          </p>
        </section>
      </div>

      <section className="s-card">
        <h3>Cómo está ordenado</h3>
        <ul className="s-map-list">
          {FLOWS.map((flow) => (
            <li key={flow.id}>
              <strong>{flow.label}</strong> <span className="s-muted">· {flow.hint}</span>
              <span className="s-map-tabs">
                {flow.tabs.map((tab) => (
                  <a key={tab.id} href={hrefOf(tab.path)} className="s-tag">{tab.label}</a>
                ))}
              </span>
            </li>
          ))}
        </ul>
        <p className="s-muted">
          Categorías, ajustes y guía están en{" "}
          <a className="s-link" href={hrefOf("/herramientas/ajustes")}>Herramientas</a> (en el teléfono, dentro de <a className="s-link" href={hrefOf("/mas")}>Más</a>)
          y se abren aquí mismo. Etapas vive en Metas, Simulador en Deudas y Panorama en Patrimonio. El panel completo sigue disponible desde el enlace del pie.
        </p>
      </section>
    </div>
  );
}

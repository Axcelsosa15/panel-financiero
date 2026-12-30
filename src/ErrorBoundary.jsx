import { Component } from "react";
import "./errorBoundary.css";
import { errorSummary } from "./errorSummary.js";
import { anotarError } from "./registroErrores.js";
import { salidaDelError } from "./salidaDelError.js";

/**
 * Si una pantalla falla al pintarse, React desmonta todo y la app queda en
 * blanco. Este borde atrapa ese error y enseña qué pasó, con tres salidas:
 * volver a intentar, ir a Hoy (o a Ajustes si lo que falló es Hoy) o recargar. No toca el modelo: un error al
 * pintar no cambia lo guardado.
 *
 * Al cambiar de ruta (hashchange) se limpia solo, así que basta con ir a otra
 * pestaña para seguir.
 *
 * El evento PROBAR_ERROR_EVENT existe para la prueba de navegador: provoca un
 * error de verdad dentro del borde sin tocar datos.
 */
export const PROBAR_ERROR_EVENT = "panel-financiero:probar-error";

function Bomba() {
  throw new Error("Error de prueba del borde de errores");
}

export default class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { error: null, probar: false };
    this.reset = () => this.setState({ error: null, probar: false });
    this.onHash = () => { if (this.state.error) this.reset(); };
    this.onProbar = () => this.setState({ probar: true });
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error, info) {
    console.error("[panel] error al pintar la pantalla", error, info?.componentStack || "");
    anotarError(error, "pantalla");
  }

  componentDidMount() {
    window.addEventListener("hashchange", this.onHash);
    window.addEventListener(PROBAR_ERROR_EVENT, this.onProbar);
  }

  componentWillUnmount() {
    window.removeEventListener("hashchange", this.onHash);
    window.removeEventListener(PROBAR_ERROR_EVENT, this.onProbar);
  }

  render() {
    const { error, probar } = this.state;
    if (!error) {
      return <>{this.props.children}{probar ? <Bomba /> : null}</>;
    }
    const salida = salidaDelError(window.location.hash);
    return (
      <main className="error-boundary" role="alert" aria-labelledby="error-boundary-title">
        <h1 id="error-boundary-title">Esta pantalla tuvo un error</h1>
        <p>Un error al mostrar la pantalla no cambia tus datos guardados. Puedes intentar otra vez o ir a otra pestaña.</p>
        <p className="error-boundary-detail"><span>Detalle:</span> {errorSummary(error)}</p>
        <div className="error-boundary-actions">
          <button type="button" className="error-boundary-primary" onClick={this.reset}>Volver a intentar</button>
          <button type="button" onClick={() => { window.location.hash = salida.hash; this.reset(); }}>{salida.label}</button>
          <button type="button" onClick={() => window.location.reload()}>Recargar la app</button>
        </div>
      </main>
    );
  }
}

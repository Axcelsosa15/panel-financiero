import { Component } from "react";
import "./errorBoundary.css";
import { errorSummary } from "./errorSummary.js";
import { anotarError } from "./registroErrores.js";
import { salidaDelError } from "./salidaDelError.js";

/**
 * Los bordes interiores contienen un fallo de contenido sin desmontar la
 * navegación; el borde raíz sigue siendo la última protección del cascarón.
 * Cada borde enseña qué pasó, con tres salidas:
 * volver a intentar, ir a Hoy (o a Ajustes si lo que falló es Hoy) o recargar. No toca el modelo: un error al
 * pintar no cambia lo guardado.
 *
 * El borde interior se limpia al cambiar de ruta (no al saltar entre anclas
 * de la misma pantalla). El raíz escucha hashchange como última salida.
 *
 * El evento PROBAR_ERROR_EVENT existe para la prueba de navegador: provoca un
 * error de verdad dentro del borde sin tocar datos.
 */
export const PROBAR_ERROR_EVENT = "panel-financiero:probar-error";
export const PROBAR_ERROR_PANTALLA_EVENT = "panel-financiero:probar-error-pantalla";

function Bomba({ screen }) {
  throw new Error(screen ? "Error de prueba del contenido de pantalla" : "Error de prueba del borde de errores");
}

export default class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { error: null, probar: false, route: props.route };
    this.reset = () => this.setState({ error: null, probar: false });
    this.onHash = () => { if (this.state.error) this.reset(); };
    this.onProbar = () => this.setState({ probar: true });
  }

  static getDerivedStateFromProps(props, state) {
    if (props.screen && props.route !== state.route) return { error: null, probar: false, route: props.route };
    return null;
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error, info) {
    console.error("[panel] error al pintar la pantalla", error, info?.componentStack || "");
    anotarError(error, "pantalla");
    if (this.props.screen) this.props.onPageReady?.(this.props.route);
  }

  componentDidMount() {
    if (!this.props.screen) window.addEventListener("hashchange", this.onHash);
    window.addEventListener(this.props.screen ? PROBAR_ERROR_PANTALLA_EVENT : PROBAR_ERROR_EVENT, this.onProbar);
  }

  componentWillUnmount() {
    if (!this.props.screen) window.removeEventListener("hashchange", this.onHash);
    window.removeEventListener(this.props.screen ? PROBAR_ERROR_PANTALLA_EVENT : PROBAR_ERROR_EVENT, this.onProbar);
  }

  render() {
    const { error, probar } = this.state;
    const { screen, hasPageHeading } = this.props;
    if (!error) {
      return <>{this.props.children}{probar ? <Bomba screen={screen} /> : null}</>;
    }
    const salida = salidaDelError(window.location.hash);
    const Container = screen ? "section" : "main";
    const Heading = screen && hasPageHeading ? "h2" : "h1";
    const titleId = screen ? "screen-error-boundary-title" : "error-boundary-title";
    return (
      <Container className={screen ? "error-boundary error-boundary--screen" : "error-boundary"} role="alert" aria-labelledby={titleId}>
        <Heading id={titleId}>Esta pantalla tuvo un error</Heading>
        <p>Un error al mostrar la pantalla no cambia tus datos guardados. Puedes intentar otra vez o ir a otra pestaña.</p>
        <p className="error-boundary-detail"><span>Detalle:</span> {errorSummary(error)}</p>
        <div className="error-boundary-actions">
          <button type="button" className="error-boundary-primary" onClick={this.reset}>Volver a intentar</button>
          <button type="button" onClick={() => { window.location.hash = salida.hash; if (!screen) this.reset(); }}>{salida.label}</button>
          <button type="button" onClick={() => window.location.reload()}>Recargar la app</button>
        </div>
      </Container>
    );
  }
}

/**
 * Atajos de «Más» en el teléfono (arquitectura de información, cambio F, 19 dic 2026).
 *
 * Tres cosas útiles que vivían hondas: Liquidez diaria (dentro del Mapa
 * financiero, dentro de Cuentas), el fondo de emergencia y tus datos
 * (respaldo, descargar e importar: desde el 22 dic, en Ajustes › Tus datos;
 * Guía sigue teniendo los mismos botones). Cada atajo abre su pantalla de
 * siempre: no hay pantalla nueva ni copia de nada. La ruta sale de
 * `src/lienzos.js`, así que si una pantalla cambia de ruta el atajo la sigue.
 */
import { lienzo } from "../lienzos.js";

const BASE = [
  { id: "liquidez", label: "Liquidez diaria", hint: "Tu saldo día por día, en el Mapa financiero", lienzo: "mapa-financiero" },
  { id: "fondo", label: "Fondo de emergencia", hint: "Cuánto tienes y cuántos días cubre", lienzo: "resumen-metas" },
  { id: "datos", label: "Tus datos", hint: "Respaldo, descargar JSON o Excel e importar, en Ajustes", lienzo: "ajustes" },
];

export const ATAJOS = BASE.map((atajo) => ({ ...atajo, path: lienzo(atajo.lienzo)?.simple || null }));

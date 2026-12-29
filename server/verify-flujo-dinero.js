/**
 * Patrimonio › Flujo. Lo que más importa: que lo que entró, lo que salió y lo
 * que quedó sean los mismos números que Mes, que las transferencias no cuenten
 * y que el diagrama mida lo mismo a los dos lados.
 */
import assert from "node:assert/strict";
import { compute } from "./finance.js";
import { initialData } from "./initial.js";
import { seedToModel } from "../src/clientStore.js";
import { diagramaFlujo, flujoDelMes, historialFlujo, mesesConFlujo } from "../src/simple/flujoDinero.js";

const HOY = new Date(2026, 11, 24);
const base = seedToModel(initialData(HOY));

/** txns: [ym, section, name, amount, day, extra]; `ym` con «h» al final es Historial. */
function estado(txns) {
  const m = structuredClone(base);
  m.debts = [];
  m.settings.monthChoice = "AUTO";
  const claves = [...new Set(["2026-12", ...txns.map(([ym]) => ym)])];
  m.months = claves.map((ym, i) => {
    const [year, month] = ym.replace("h", "").split("-").map(Number);
    return { id: i + 1, label: ym, year, month, kind: ym.endsWith("h") ? "history" : "plan", sortOrder: i + 1 };
  });
  m.budgetLines = [];
  m.txns = txns.map(([ym, section, name, amount, day, extra], i) => ({
    id: i + 1, monthId: claves.indexOf(ym) + 1, section, name, amount,
    week: Math.min(4, Math.ceil(day / 7)), date: `${ym.replace("h", "")}-${String(day).padStart(2, "0")}`,
    paid: 1, sortOrder: i + 1, accountId: null, transferGroupId: null, transferLeg: null, ...extra,
  }));
  return compute(m, HOY);
}

// Un mes normal: dos fuentes, cuatro grupos, una transferencia que no cuenta.
{
  const s = estado([
    ["2026-12", "ingreso", "Amazon", 1800, 4], ["2026-12", "ingreso", "Amazon", 1800.5, 18], ["2026-12", "ingreso", "Trading", 400, 10],
    ["2026-12", "fijo", "Seguro", 210, 3], ["2026-12", "variable", "Comida", 300.25, 6], ["2026-12", "variable", "Gasolina", 120, 9],
    ["2026-12", "ahorro", "Fondo", 500, 5], ["2026-12", "deuda", "Tarjeta", 250, 12],
    ["2026-12", "transferencia", "A ahorros", 999, 7],
    ["2026-12", "variable", "Movida", 75, 8, { transferGroupId: 7 }],
  ]);
  const f = flujoDelMes(s);
  const mes = s.ledger.find((row) => row.month.year === 2026 && row.month.month === 12);
  assert.equal(f.ingreso / 100, mes.ingreso, "Entró es el mismo número que Mes");
  assert.equal(f.salio / 100, mes.fijo + mes.variable + mes.ahorro + mes.deuda, "Salió es la suma de los cuatro grupos de Mes");
  assert.equal(f.queda / 100, mes.flow, "el sobrante es el mismo de Mes");
  assert.deepEqual(f.entradas, [{ nombre: "Amazon", centavos: 360050 }, { nombre: "Trading", centavos: 40000 }], "Amazon junta sus dos cheques");
  assert.deepEqual(f.grupos.map((g) => [g.id, g.centavos]), [["fijo", 21000], ["variable", 42025], ["ahorro", 50000], ["deuda", 25000]], "la transferencia y el gasto con grupo de transferencia no cuentan");
  assert.equal(f.etiqueta, "Diciembre 2026");
  assert.equal(f.vacio, false);

  const d = diagramaFlujo(f);
  const ladoIzq = d.bandas.filter((b) => b.lado === "izq").reduce((t, b) => t + b.grosorCentro, 0);
  const ladoDer = d.bandas.filter((b) => b.lado === "der").reduce((t, b) => t + b.grosorCentro, 0);
  assert.ok(Math.abs(ladoIzq - d.centro.h) < 1e-6 && Math.abs(ladoDer - d.centro.h) < 1e-6, "las dos orillas llenan la barra del centro");
  assert.deepEqual(d.derecha.map((n) => n.id), ["g:fijo", "g:variable", "g:ahorro", "g:deuda", "queda"], "lo que sobra sale como «Te quedó»");
  assert.ok(d.izquierda.every((n) => n.h >= 3) && d.derecha.every((n) => n.h >= 3), "ninguna caja desaparece");
}

// Más de cinco categorías: cuatro con nombre y el resto junto.
{
  const s = estado(["A", "B", "C", "D", "E", "F", "G"].map((n, i) => ["2026-12", "variable", n, 70 - i * 10, 3 + i]).concat([["2026-12", "ingreso", "Sueldo", 100, 2]]));
  const variable = flujoDelMes(s).grupos.find((g) => g.id === "variable");
  assert.deepEqual(variable.categorias, [
    { nombre: "A", centavos: 7000 }, { nombre: "B", centavos: 6000 }, { nombre: "C", centavos: 5000 }, { nombre: "D", centavos: 4000 },
    { nombre: "Otras", centavos: 6000, junta: 3 },
  ]);
  assert.deepEqual(variable.agrupadas,["E","F","G"],"la fila agrupada contiene exclusivamente estas categorías");
  const d = diagramaFlujo(flujoDelMes(s));
  assert.equal(d.izquierda.at(-1).id, "falto", "si salió más de lo que entró, la diferencia sale a la izquierda");
  assert.equal(d.izquierda.at(-1).centavos, 18000);
  assert.ok(!d.derecha.some((n) => n.id === "queda"));
}

// Mes sin nada: vacío, sin diagrama.
{
  const s = estado([["2026-10h", "ingreso", "Sueldo", 900, 2]]);
  const f = flujoDelMes(s);
  assert.equal(f.vacio, true);
  assert.equal(diagramaFlujo(f), null);
  assert.deepEqual(mesesConFlujo(s).map((m) => [m.year, m.month]), [[2026, 12], [2026, 10]], "los meses con renglón, del más nuevo al más viejo");
}

// Historial: seis meses, el más reciente primero, con el ahorro y su parte.
{
  const s = estado([
    ["2026-12", "ingreso", "Sueldo", 2000, 2], ["2026-12", "variable", "Comida", 500, 3], ["2026-12", "ahorro", "Fondo", 300, 4],
    ["2026-11h", "ingreso", "Sueldo", 1000, 2], ["2026-11h", "fijo", "Renta", 1200, 3],
  ]);
  const h = historialFlujo(s);
  assert.equal(h.length, 6);
  assert.deepEqual(h.slice(0, 2).map(({ year, month, ingreso, gastos, ahorro, queda, tasaAhorro, sinDatos }) => ({ year, month, ingreso, gastos, ahorro, queda, tasaAhorro, sinDatos })), [
    { year: 2026, month: 12, ingreso: 200000, gastos: 50000, ahorro: 30000, queda: 120000, tasaAhorro: 15, sinDatos: false },
    { year: 2026, month: 11, ingreso: 100000, gastos: 120000, ahorro: 0, queda: -20000, tasaAhorro: 0, sinDatos: false },
  ]);
  assert.ok(h.slice(2).every((row) => row.sinDatos), "los meses sin renglón dicen que no hay datos");
  assert.deepEqual(h.map((row) => row.etiqueta).slice(0, 3), ["Dic 2026", "Nov 2026", "Oct 2026"]);
  // Un mes viejo también se puede abrir.
  assert.equal(flujoDelMes(s, { year: 2026, month: 11 }).queda, -20000);
}

// El mes equilibrado y el cero explícito no son lo mismo que un mes vacío.
{
  const s=estado([["2026-12","ingreso","Sueldo",0,3]]);
  const f=flujoDelMes(s);
  assert.equal(f.vacio,false);assert.equal(f.incompleto,false);
  assert.equal(f.queda,0);assert.equal(diagramaFlujo(f),null);
  assert.equal(historialFlujo(s)[0].sinDatos,false);
}
// Una fila sin importe o con fecha imposible impide certificar el resultado.
{
  const s=estado([["2026-12","ingreso","Sueldo",100,3],["2026-12","variable","Comida",null,2],["2026-12","fijo","Seguro",10,0]]);
  const f=flujoDelMes(s);
  assert.equal(f.queda,9000); assert.equal(f.incompleto,true);
  assert.equal(f.movimientos.filter(m=>m.provisional).length,2);
  assert.equal(f.movimientos.find(m=>m.nombre==="Comida").centavos,null);
  assert.equal(historialFlujo(s)[0].incompleto,true);
}
console.log("PASS flujo del dinero: mismos totales que Mes, sin transferencias, diagrama cuadrado");

/** Pruebas de src/dayClock.js: reloj de arriba y cuenta regresiva al cierre del día. */
process.env.TZ = "America/New_York";

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  clockText,
  countdownParts,
  countdownText,
  countdownWords,
  dayKey,
  isPastPanelDay,
  msToMidnight,
  nextMidnight,
} from "../src/dayClock.js";
import { asDate, compute, isoDate } from "./finance.js";
import { initialData } from "./initial.js";
import { seedToModel } from "../src/clientStore.js";

const model = seedToModel(initialData());

const at = (y, m, d, h = 0, min = 0, s = 0, ms = 0) => new Date(y, m - 1, d, h, min, s, ms);

// Mismo «hoy» que calcula el panel (finance.js) a cualquier hora del día.
for (const when of [at(2026, 12, 18, 0, 0, 0), at(2026, 12, 18, 5, 0), at(2026, 12, 18, 23, 59, 59, 999)]) {
  assert.equal(dayKey(when), "2026-12-18");
  assert.equal(dayKey(when), isoDate(asDate(when)), "el reloj y finance.js dicen el mismo día");
}
assert.equal(dayKey(at(2026, 12, 19, 0, 0, 0)), "2026-12-19");
assert.equal(compute(model, at(2026, 12, 18, 23, 59)).today, "2026-12-18");
assert.equal(compute(model, at(2026, 12, 19, 0, 0, 1)).today, "2026-12-19");

// Próxima medianoche y lo que falta.
assert.equal(nextMidnight(at(2026, 12, 18, 23, 0)).getTime(), at(2026, 12, 19).getTime());
assert.equal(nextMidnight(at(2026, 12, 31, 12)).getTime(), at(2027, 1, 1).getTime(), "cambio de año");
assert.equal(msToMidnight(at(2026, 12, 18, 23, 59, 50)), 10_000);
assert.equal(msToMidnight(at(2026, 12, 18, 0, 0, 0)), 24 * 3_600_000);
assert.ok(msToMidnight(at(2026, 12, 18, 23, 59, 59, 999)) >= 1, "nunca 0 ni negativo");

// Cambio de horario en Nueva York: el día tiene 23 h (marzo) o 25 h (noviembre).
assert.equal(msToMidnight(at(2027, 3, 14, 0, 0, 0)), 23 * 3_600_000, "14 mar 2027: día de 23 h");
assert.equal(msToMidnight(at(2026, 11, 1, 0, 0, 0)), 25 * 3_600_000, "1 nov 2026: día de 25 h");
assert.equal(msToMidnight(at(2027, 3, 14, 12, 0, 0)), 12 * 3_600_000, "después del cambio, cuenta en hora real");

// Texto de la cuenta regresiva.
assert.equal(countdownText(10_000), "10s");
assert.equal(countdownText(9_001), "10s", "redondea hacia arriba: no marca 0 antes de tiempo");
assert.equal(countdownText(3 * 3_600_000 + 7 * 60_000 + 42_000), "3h 07m 42s");
assert.deepEqual(countdownParts(3 * 3_600_000 + 7 * 60_000 + 42_000), { main: "3h 07m", seconds: " 42s" });
assert.equal(countdownText(17 * 60_000 + 5_000), "17m 05s");
assert.equal(countdownText(60_000), "1m 00s");
assert.equal(countdownText(3_600_000), "1h 00m 00s");
// Una duración nunca debe parecer una hora sin AM/PM («3:07:42»).
for (const ms of [5_000, 61_000, 3_600_000, 86_399_000]) assert.ok(!countdownText(ms).includes(":"), countdownText(ms));
assert.equal(countdownText(24 * 3_600_000), "24h 00m 00s");
assert.equal(countdownText(0), "0s");
assert.equal(countdownText(-5), "0s");
assert.equal(countdownWords(3 * 3_600_000 + 7 * 60_000), "3 h 7 min");
assert.equal(countdownWords(2 * 3_600_000), "2 h");
assert.equal(countdownWords(30_000), "1 min");

// Reloj en 12 horas.
assert.equal(clockText(at(2026, 12, 18, 23, 42, 7)), "11:42:07 PM");
assert.equal(clockText(at(2026, 12, 18, 0, 5, 0)), "12:05:00 AM");
assert.equal(clockText(at(2026, 12, 18, 12, 0, 0)), "12:00:00 PM");
assert.equal(clockText(at(2026, 12, 18, 5, 0, 9), { seconds: false }), "5:00 AM");

// ¿El reloj ya pasó el día que muestra el panel?
assert.equal(isPastPanelDay("2026-12-18", at(2026, 12, 18, 23, 59, 59)), false);
assert.equal(isPastPanelDay("2026-12-18", at(2026, 12, 19, 0, 0, 0)), true);
assert.equal(isPastPanelDay("2026-12-18", at(2026, 12, 21, 7, 0)), true, "panel dejado abierto varios días");
assert.equal(isPastPanelDay("2026-12-19", at(2026, 12, 18, 23, 0)), false, "panel adelantado: no se fuerza nada");
assert.equal(isPastPanelDay("2026-12-31", at(2027, 1, 1, 0, 0, 1)), true, "cambio de año");
assert.equal(isPastPanelDay(null, at(2026, 12, 19)), false);
assert.equal(isPastPanelDay("", at(2026, 12, 19)), false);
assert.equal(isPastPanelDay("basura", at(2026, 12, 19)), false);

// Cableado: el reloj está arriba en los dos diseños y el panel entero se rehace al cambiar de día.
const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const app = read("../src/App.jsx");
const simple = read("../src/simple/SimpleApp.jsx");
const top = read("../src/TopShell.jsx");
const hook = read("../src/useDayRollover.js");
assert.match(app, /useDayRollover\(state\?\.today/, "App usa el día que muestra el panel");
assert.match(app, /<SimpleApp\s+key=\{`dia-\$\{day\.epoch\}`\}/, "el diseño nuevo se rehace al cambiar de día");
assert.match(app, /<Page\s+key=\{`dia-\$\{day\.epoch\}`\}/, "el panel completo se rehace al cambiar de día");
assert.match(app, /<DayNotice day=\{day\.notice\}/, "aviso en el panel completo");
assert.match(simple, /<header className="s-top">[\s\S]*<DayClock[\s\S]*<\/header>/, "reloj en la barra de arriba del diseño nuevo");
assert.match(simple, /<DayNotice day=\{day\?\.notice\}/, "aviso en el diseño nuevo");
assert.match(top, /className="shell-today">[\s\S]*<DayClock today=\{state\.today\}[\s\S]*<\/span>/, "reloj en la línea de «Hoy» del panel completo");
assert.match(hook, /visibilitychange/, "revisa al volver a la app");
assert.match(hook, /setInterval\(check/, "revisa también cada cierto tiempo");

console.log("verify-day-clock: ok");

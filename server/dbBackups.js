/**
 * Copia diaria de la base SQLite en data/backups, con la misma retención
 * que el historial del navegador: 7 diarias y la última de cada semana
 * durante 8 semanas. Un hogar vacío no pisa una copia buena. Si la copia
 * de hoy no se puede escribir, las anteriores no se tocan.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";
import { loadModel } from "./db.js";
import { isBlankHousehold } from "../src/clientStore.js";
import { dayKey, retainDays } from "../src/backupHistory.js";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const DAILY_NAME = /^panel-diario-(\d{4}-\d{2}-\d{2})\.db$/;

export function defaultBackupsDir() {
  return process.env.PANEL_BACKUPS_DIR || path.join(root, "data", "backups");
}

export function dailyDbName(day) {
  return `panel-diario-${day}.db`;
}

function txnCountOf(file) {
  let copy = null;
  try {
    copy = new DatabaseSync(file, { readOnly: true });
    const row = copy.prepare("SELECT COUNT(*) AS n FROM txn").get();
    return Number(row?.n || 0);
  } catch {
    return null;
  } finally {
    try {
      copy?.close();
    } catch {
      // La copia ya se leyó o no llegó a abrirse.
    }
  }
}

export function listDailyDbBackups({ backupsDir = defaultBackupsDir() } = {}) {
  if (!fs.existsSync(backupsDir)) return [];
  const copies = [];
  for (const name of fs.readdirSync(backupsDir)) {
    const match = DAILY_NAME.exec(name);
    if (!match) continue;
    const file = path.join(backupsDir, name);
    let savedAt = "";
    try {
      savedAt = fs.statSync(file).mtime.toISOString();
    } catch {
      savedAt = "";
    }
    copies.push({
      id: match[1],
      day: match[1],
      savedAt,
      txnCount: txnCountOf(file),
      file,
    });
  }
  return copies.sort((a, b) => b.day.localeCompare(a.day));
}

export function pruneDailyDbBackups({ backupsDir = defaultBackupsDir(), now = new Date() } = {}) {
  const copies = listDailyDbBackups({ backupsDir });
  const keep = retainDays(copies.map((copy) => copy.day), { now });
  const removed = [];
  for (const copy of copies) {
    if (keep.has(copy.day)) continue;
    try {
      fs.rmSync(copy.file, { force: true });
      removed.push(copy.day);
    } catch {
      // Si no se puede borrar, la copia se queda.
    }
  }
  return { kept: copies.filter((copy) => keep.has(copy.day)).map((copy) => copy.day), removed };
}

/**
 * @returns {{ status: string, day?: string, file?: string }}
 */
export function captureDailyDbBackup(db, { dbPath, backupsDir = defaultBackupsDir(), now = new Date() } = {}) {
  if (!db || !dbPath) return { status: "no-path" };
  let model;
  try {
    model = loadModel(db);
  } catch {
    return { status: "unreadable" };
  }
  if (isBlankHousehold(model)) return { status: "skipped-blank" };

  const day = dayKey(now);
  if (!day) return { status: "no-path" };
  fs.mkdirSync(backupsDir, { recursive: true });
  const dest = path.join(backupsDir, dailyDbName(day));
  const tmp = `${dest}.tmp`;
  try {
    db.exec("PRAGMA wal_checkpoint(TRUNCATE)");
    fs.copyFileSync(dbPath, tmp);
    fs.renameSync(tmp, dest);
  } catch (error) {
    try {
      fs.rmSync(tmp, { force: true });
    } catch {
      // El temporal no llegó a crearse.
    }
    return { status: "failed", error };
  }
  pruneDailyDbBackups({ backupsDir, now });
  return { status: "saved", day, file: dest };
}

/** Lee la copia y entrega el modelo; quien llama reemplaza el hogar actual. */
export function readDailyDbBackup(id, { backupsDir = defaultBackupsDir() } = {}) {
  const copy = listDailyDbBackups({ backupsDir }).find((row) => row.id === id || row.day === id);
  if (!copy) {
    const error = new Error("No hay esa copia");
    error.status = 404;
    throw error;
  }
  const source = new DatabaseSync(copy.file, { readOnly: true });
  try {
    return loadModel(source);
  } finally {
    source.close();
  }
}

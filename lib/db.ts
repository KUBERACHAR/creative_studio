import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";
import { SCHEMA_SQL } from "./schema";

export const DATA_DIR = path.resolve(process.cwd(), "data");
export const DB_PATH = path.resolve(process.env.DATABASE_PATH || path.join(DATA_DIR, "app.db"));
export const MEDIA_DIR = path.resolve(process.env.MEDIA_DIR || path.join(DATA_DIR, "media"));

declare global {
  // eslint-disable-next-line no-var
  var __acaDb: DatabaseSync | undefined;
}

/** Lazily open (and migrate) the single SQLite database. Survives Next.js hot reloads. */
export function db(): DatabaseSync {
  if (!globalThis.__acaDb) {
    fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
    fs.mkdirSync(MEDIA_DIR, { recursive: true });
    const d = new DatabaseSync(DB_PATH);
    d.exec("PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;");
    d.exec(SCHEMA_SQL);
    globalThis.__acaDb = d;
  }
  return globalThis.__acaDb;
}

type Param = string | number | null | bigint | Uint8Array;

export function all<T>(sql: string, ...params: Param[]): T[] {
  return db().prepare(sql).all(...params) as T[];
}
export function get<T>(sql: string, ...params: Param[]): T | undefined {
  return db().prepare(sql).get(...params) as T | undefined;
}
export function run(sql: string, ...params: Param[]) {
  return db().prepare(sql).run(...params);
}

export function now() {
  return Date.now();
}
export function newId() {
  return crypto.randomUUID();
}

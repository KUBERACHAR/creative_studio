import path from "node:path";
import { SCHEMA_SQL } from "./schema";

/**
 * Database access with two interchangeable drivers:
 *
 *  - REMOTE (production / Vercel): a hosted libSQL database (Turso), used when
 *    TURSO_DATABASE_URL (or DATABASE_URL starting with libsql:// / https://) is set.
 *    Uses the HTTP client, so there are no native modules and it works on serverless.
 *  - LOCAL (development): a SQLite file via Node's built-in node:sqlite
 *    (default ./data/app.db, or DATABASE_PATH).
 *
 * Both speak the same SQLite dialect, so the schema and queries are identical.
 */

export const DATA_DIR = path.resolve(process.cwd(), "data");
export const DB_PATH = path.resolve(process.env.DATABASE_PATH || path.join(DATA_DIR, "app.db"));
export const MEDIA_DIR = path.resolve(process.env.MEDIA_DIR || path.join(DATA_DIR, "media"));

type Param = string | number | null;
type Row = Record<string, unknown>;

interface Driver {
  kind: "local" | "remote";
  all(sql: string, params: Param[]): Promise<Row[]>;
  run(sql: string, params: Param[]): Promise<{ changes: number }>;
  execScript(sql: string): Promise<void>;
}

function remoteConfig(): { url: string; authToken?: string } | null {
  const url =
    process.env.TURSO_DATABASE_URL ||
    (process.env.DATABASE_URL && /^(libsql|https?|wss?):\/\//.test(process.env.DATABASE_URL) ? process.env.DATABASE_URL : "");
  if (!url) return null;
  return { url, authToken: process.env.TURSO_AUTH_TOKEN || process.env.DATABASE_AUTH_TOKEN || undefined };
}

export function usingRemoteDb() {
  return remoteConfig() !== null;
}

async function createRemoteDriver(cfg: { url: string; authToken?: string }): Promise<Driver> {
  const { createClient } = await import("@libsql/client/web");
  const client = createClient(cfg);
  const toRows = (rs: { columns: string[]; rows: ArrayLike<unknown>[] }): Row[] =>
    rs.rows.map((r) => Object.fromEntries(rs.columns.map((c, i) => [c, r[i]])));
  return {
    kind: "remote",
    async all(sql, params) {
      return toRows(await client.execute({ sql, args: params }));
    },
    async run(sql, params) {
      const rs = await client.execute({ sql, args: params });
      return { changes: rs.rowsAffected };
    },
    async execScript(sql) {
      await client.executeMultiple(sql);
    },
  };
}

async function createLocalDriver(): Promise<Driver> {
  const fs = await import("node:fs");
  const { DatabaseSync } = await import("node:sqlite");
  fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
  const d = new DatabaseSync(DB_PATH);
  d.exec("PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;");
  return {
    kind: "local",
    async all(sql, params) {
      return d.prepare(sql).all(...params) as Row[];
    },
    async run(sql, params) {
      return { changes: Number(d.prepare(sql).run(...params).changes) };
    },
    async execScript(sql) {
      d.exec(sql);
    },
  };
}

declare global {
  // eslint-disable-next-line no-var
  var __acaDriver: Promise<Driver> | undefined;
}

/** Open (and migrate) the database once per server process. */
function driver(): Promise<Driver> {
  if (!globalThis.__acaDriver) {
    globalThis.__acaDriver = (async () => {
      const cfg = remoteConfig();
      const drv = cfg ? await createRemoteDriver(cfg) : await createLocalDriver();
      await drv.execScript(SCHEMA_SQL);
      return drv;
    })().catch((err) => {
      globalThis.__acaDriver = undefined; // allow a retry on the next request
      throw err;
    });
  }
  return globalThis.__acaDriver;
}

export async function all<T>(sql: string, ...params: Param[]): Promise<T[]> {
  return (await (await driver()).all(sql, params)) as T[];
}
export async function get<T>(sql: string, ...params: Param[]): Promise<T | undefined> {
  return (await all<T>(sql, ...params))[0];
}
export async function run(sql: string, ...params: Param[]) {
  return (await driver()).run(sql, params);
}

export function now() {
  return Date.now();
}
export function newId() {
  return crypto.randomUUID();
}

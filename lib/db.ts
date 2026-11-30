import { Pool, type QueryResult, type QueryResultRow } from "pg";
import { SCHEMA_SQL } from "./schema";

type GlobalDb = {
  pool?: Pool;
  schemaPromise?: Promise<void>;
};

const globalForDb = globalThis as unknown as GlobalDb;

export function getPool(): Pool {
  if (!globalForDb.pool) {
    const connectionString = process.env.DATABASE_URL;
    if (!connectionString) {
      throw new Error("DATABASE_URL is not configured");
    }
    globalForDb.pool = new Pool({
      connectionString,
      max: Number(process.env.DATABASE_POOL_MAX ?? 5),
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 10_000,
    });
  }
  return globalForDb.pool;
}

export async function ensureSchema(): Promise<void> {
  if (!globalForDb.schemaPromise) {
    globalForDb.schemaPromise = getPool()
      .query(SCHEMA_SQL)
      .then(() => undefined)
      .catch((error) => {
        globalForDb.schemaPromise = undefined;
        throw error;
      });
  }
  return globalForDb.schemaPromise;
}

export async function query<T extends QueryResultRow = QueryResultRow>(
  text: string,
  params: unknown[] = [],
): Promise<QueryResult<T>> {
  await ensureSchema();
  return getPool().query<T>(text, params);
}

export async function closePool(): Promise<void> {
  if (globalForDb.pool) {
    await globalForDb.pool.end();
    globalForDb.pool = undefined;
    globalForDb.schemaPromise = undefined;
  }
}

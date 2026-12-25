import { Pool, type PoolClient, type QueryResult, type QueryResultRow } from "pg";

declare global {
  var __cargoplanPool: Pool | undefined;
}

function getPool(): Pool {
  if (!globalThis.__cargoplanPool) {
    const connectionString = process.env.DATABASE_URL;
    if (!connectionString) {
      throw new Error(
        "DATABASE_URL belum dikonfigurasi. Salin .env.example ke .env.local dan isi kredensial PostgreSQL 19."
      );
    }
    globalThis.__cargoplanPool = new Pool({
      connectionString,
      max: 15,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 5_000,
    });
  }
  return globalThis.__cargoplanPool;
}

export async function query<T extends QueryResultRow = QueryResultRow>(
  text: string,
  params: unknown[] = []
): Promise<QueryResult<T>> {
  return getPool().query<T>(text, params);
}

export async function withTransaction<T>(
  fn: (client: PoolClient) => Promise<T>
): Promise<T> {
  const client = await getPool().connect();
  try {
    await client.query("BEGIN");
    const result = await fn(client);
    await client.query("COMMIT");
    return result;
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

export function isPgMissingTableOrConnError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const code = "code" in err ? String(err.code) : "";
  const msg = "message" in err ? String(err.message) : "";
  return (
    code === "ECONNREFUSED" ||
    code === "28P01" ||
    code === "3D000" ||
    code === "42P01" ||
    msg.includes("DATABASE_URL")
  );
}

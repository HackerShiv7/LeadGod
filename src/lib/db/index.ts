import { createClient, type Client } from "@libsql/client";
import { drizzle, type LibSQLDatabase } from "drizzle-orm/libsql";
import * as schema from "./schema";
import { env } from "@/lib/core/env";

type DB = LibSQLDatabase<typeof schema>;

const globalForDb = globalThis as unknown as { __lpClient?: Client; __lpDb?: DB };

function makeClient(): Client {
  const client = createClient({ url: env.DATABASE_URL, authToken: env.DATABASE_AUTH_TOKEN });
  if (env.DATABASE_URL.startsWith("file:")) {
    // WAL lets the web app and worker share the file safely.
    void client.execute("PRAGMA journal_mode = WAL").catch(() => {});
    void client.execute("PRAGMA busy_timeout = 15000").catch(() => {});
    void client.execute("PRAGMA foreign_keys = ON").catch(() => {});
    retryWhenLocked(client);
  }
  return client;
}

const isLocked = (e: unknown) => /SQLITE_BUSY|database is locked|SQLITE_LOCKED/i.test(String((e as { code?: string })?.code ?? "") + String((e as Error)?.message ?? ""));

/**
 * The web app and the worker share one SQLite file. The client opens a new connection after each transaction, and that
 * connection has no busy timeout, so a write made while the other process holds the lock failed at once ("database is locked").
 * Every statement, batch and transaction start is retried for up to ~25 s instead.
 */
function retryWhenLocked(c: Client) {
  const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
  const exec = c.execute.bind(c), batch = c.batch.bind(c), tx = c.transaction.bind(c);
  const snapshot = (e: unknown) => /BUSY_SNAPSHOT/i.test(String((e as { extendedCode?: string })?.extendedCode ?? "") + String((e as Error)?.message ?? ""));
  /**
   * "Busy snapshot" means this connection is still holding an old read view of the file, so no amount of waiting lets it write
   * (a worker stayed stuck like that and every job failed). Ending any open transaction and swapping in a fresh connection
   * (the client opens a new one after a transaction) clears it.
   */
  const reset = async () => {
    try { await exec("ROLLBACK"); } catch { /* nothing was open */ }
    try { const t = await tx("read"); await t.rollback(); t.close(); } catch { /* the connection was already clean */ }
    try { await exec("PRAGMA busy_timeout = 15000"); } catch { /* retried by the caller */ }
  };
  const wrap = <A extends unknown[], R>(fn: (...a: A) => Promise<R>) => async (...args: A): Promise<R> => {
    for (let i = 0; ; i++) {
      try { return await fn(...args); }
      catch (e) {
        if (!isLocked(e) || i >= 40) throw e;
        if (snapshot(e) || (i > 0 && i % 6 === 0)) await reset();
        await wait(Math.min(50 * (i + 1), 1000) + Math.random() * 100);
      }
    }
  };
  c.execute = wrap(exec) as typeof c.execute;
  c.batch = wrap(batch) as typeof c.batch;
  c.transaction = wrap(tx) as typeof c.transaction;
}

export const client = globalForDb.__lpClient ?? makeClient();
export const db: DB = globalForDb.__lpDb ?? drizzle(client, { schema });

if (process.env.NODE_ENV !== "production") {
  globalForDb.__lpClient = client;
  globalForDb.__lpDb = db;
}

export { schema };
export type { DB };

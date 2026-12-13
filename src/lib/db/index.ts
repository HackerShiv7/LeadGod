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
    void client.execute("PRAGMA busy_timeout = 5000").catch(() => {});
    void client.execute("PRAGMA foreign_keys = ON").catch(() => {});
  }
  return client;
}

export const client = globalForDb.__lpClient ?? makeClient();
export const db: DB = globalForDb.__lpDb ?? drizzle(client, { schema });

if (process.env.NODE_ENV !== "production") {
  globalForDb.__lpClient = client;
  globalForDb.__lpDb = db;
}

export { schema };
export type { DB };

import { rmSync } from "node:fs";
import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { migrate } from "drizzle-orm/libsql/migrator";

export default async function setup() {
  for (const f of ["data/test.db", "data/test.db-wal", "data/test.db-shm"]) rmSync(f, { force: true });
  const client = createClient({ url: "file:./data/test.db" });
  await migrate(drizzle(client), { migrationsFolder: "./drizzle" });
  client.close();
}

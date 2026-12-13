import { migrate } from "drizzle-orm/libsql/migrator";
import { db } from "../src/lib/db";

async function main() {
  await migrate(db, { migrationsFolder: "./drizzle" });
  console.log("[leadpilot] migrations applied");
}
main().then(() => process.exit(0), (e) => { console.error(e); process.exit(1); });

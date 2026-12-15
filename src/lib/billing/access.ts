import { eq } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { balance, billingOn } from "./wallet";

export type Tier = "demo" | "free" | "paid";

/**
 * Who may use the searches that cost quota or money (Google results, LinkedIn and social lookups, paid web search, large background searches):
 *   demo  a visitor who has not signed up: only the small first pass
 *   free  signed up, no balance yet: free public sources only
 *   paid  signed up with prepaid balance (or any signed-up user while payments are not connected on this server)
 */
export async function tierOf(ws: string): Promise<Tier> {
  const [m] = await db.select({ g: schema.users.isGuest }).from(schema.memberships).innerJoin(schema.users, eq(schema.users.id, schema.memberships.userId)).where(eq(schema.memberships.workspaceId, ws)).limit(1);
  if (m?.g) return "demo";
  if (!billingOn()) return "paid";
  return (await balance(ws)) > 0 ? "paid" : "free";
}

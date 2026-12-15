import { and, desc, eq, sql } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { env, features } from "@/lib/core/env";

export type Priced = "email" | "whatsapp";
export const priceOf = (k: Priced) => (k === "email" ? env.PRICE_EMAIL_PAISE : env.PRICE_WHATSAPP_PAISE);
/** Charging is on only when a payment gateway is connected, so a server without Cashfree keeps working as before. */
export const billingOn = () => features.billing();
export const rupees = (paise: number) => `₹${(paise / 100).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export async function balance(ws: string): Promise<number> {
  const [w] = await db.select({ b: schema.wallets.balancePaise }).from(schema.wallets).where(eq(schema.wallets.workspaceId, ws));
  return w?.b ?? 0;
}

async function ensureWallet(ws: string) {
  await db.insert(schema.wallets).values({ workspaceId: ws }).onConflictDoNothing();
}

/** Adds money. Safe to call twice with the same ref: the second call changes nothing and returns false. */
export async function credit(ws: string, paise: number, kind: "topup" | "refund", ref: string, note = ""): Promise<boolean> {
  if (paise <= 0) return false;
  await ensureWallet(ws);
  const dup = await db.select({ id: schema.walletTransactions.id }).from(schema.walletTransactions).where(and(eq(schema.walletTransactions.workspaceId, ws), eq(schema.walletTransactions.ref, ref)));
  if (dup.length) return false;
  const [w] = await db.update(schema.wallets).set({ balancePaise: sql`${schema.wallets.balancePaise} + ${paise}` }).where(eq(schema.wallets.workspaceId, ws)).returning({ b: schema.wallets.balancePaise });
  try {
    await db.insert(schema.walletTransactions).values({ workspaceId: ws, kind, amountPaise: paise, balanceAfterPaise: w.b, ref, note });
  } catch {
    // Lost a race with a duplicate call: take the money back out so it is counted once.
    await db.update(schema.wallets).set({ balancePaise: sql`${schema.wallets.balancePaise} - ${paise}` }).where(eq(schema.wallets.workspaceId, ws));
    return false;
  }
  return true;
}

/** Takes money only if the balance covers it. The check and the subtraction are one statement, so two sends cannot both spend the same rupee. */
export async function debit(ws: string, paise: number, ref: string, note = ""): Promise<boolean> {
  if (paise <= 0) return true;
  await ensureWallet(ws);
  const [w] = await db.update(schema.wallets).set({ balancePaise: sql`${schema.wallets.balancePaise} - ${paise}` })
    .where(and(eq(schema.wallets.workspaceId, ws), sql`${schema.wallets.balancePaise} >= ${paise}`)).returning({ b: schema.wallets.balancePaise });
  if (!w) return false;
  await db.insert(schema.walletTransactions).values({ workspaceId: ws, kind: "charge", amountPaise: -paise, balanceAfterPaise: w.b, ref, note }).onConflictDoNothing();
  return true;
}

export const recentTransactions = (ws: string, n = 25) =>
  db.select().from(schema.walletTransactions).where(eq(schema.walletTransactions.workspaceId, ws)).orderBy(desc(schema.walletTransactions.createdAt)).limit(n);

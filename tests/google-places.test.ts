import { describe, expect, it } from "vitest";
import { FREE_CALLS, monthlyCap, reserveCall } from "@/lib/discovery/google-places";
import { db, schema } from "@/lib/db";
import { env } from "@/lib/core/env";

describe("google places allowance", () => {
  it("never goes above the free allowance and stops at the cap", async () => {
    (env as { GOOGLE_PLACES_MONTHLY_CAP?: string }).GOOGLE_PLACES_MONTHLY_CAP = "99999";
    expect(monthlyCap()).toBe(FREE_CALLS);
    const [w] = await db.insert(schema.workspaces).values({ name: "cap test" }).returning();
    await db.delete(schema.providerUsage);
    (env as { GOOGLE_PLACES_MONTHLY_CAP?: string }).GOOGLE_PLACES_MONTHLY_CAP = "2";
    expect([await reserveCall(w.id), await reserveCall(w.id), await reserveCall(w.id)]).toEqual([true, true, false]);
  });
});

import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/discovery/geo", async (orig) => ({ ...(await orig<object>()), placeLadder: async () => [{ scope: "city", label: "Town" }, { scope: "state", label: "State" }] }));

import { googlePlacesLadder } from "@/lib/discovery/google-places";
import { db, schema } from "@/lib/db";
import { env } from "@/lib/core/env";

afterEach(() => vi.unstubAllGlobals());

describe("a repeat search", () => {
  it("skips businesses already held and widens to find new ones", async () => {
    Object.assign(env, { GOOGLE_PLACES_API_KEY: "test", GOOGLE_PLACES_MONTHLY_CAP: "900" });
    const [w] = await db.insert(schema.workspaces).values({ name: "widen" }).returning();
    await db.delete(schema.providerUsage);
    vi.stubGlobal("fetch", async (_: string, init: { body: string }) => {
      const near = String(JSON.parse(init.body).textQuery).endsWith("Town");
      const id = near ? "near" : "far";
      return new Response(JSON.stringify({ places: [{ id, displayName: { text: id } }] }));
    });
    const first = await googlePlacesLadder(w.id, "clinic", "Town", 1, async () => {});
    const again = await googlePlacesLadder(w.id, "clinic", "Town", 1, async () => {}, new Set(first.map((c) => c.sourceRef)));
    expect(first.map((c) => c.name)).toEqual(["near"]);
    expect(again.map((c) => c.name)).toEqual(["far"]);
  });
});

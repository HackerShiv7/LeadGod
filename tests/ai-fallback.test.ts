import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

const SET = { DEMO_MODE: "off", OPENAI_API_KEY: "", LLAMA_API_KEY: "g-test", LLAMA_MODEL: "m1", CEREBRAS_API_KEY: "c-test", CEREBRAS_MODEL: "c1", OPENROUTER_API_KEY: "", LOCAL_LLM_URL: "" };
const saved: Record<string, string | undefined> = {};
afterEach(() => { for (const k of Object.keys(SET)) { if (saved[k] === undefined) delete process.env[k]; else process.env[k] = saved[k]; } vi.unstubAllGlobals(); vi.resetModules(); });

async function setup(handler: (url: string, model: string) => Response) {
  vi.resetModules();
  for (const [k, v] of Object.entries(SET)) { saved[k] = process.env[k]; process.env[k] = v; }
  const calls: string[] = [];
  vi.stubGlobal("fetch", async (url: string, init: { body: string }) => { const model = JSON.parse(init.body).model as string; calls.push(`${new URL(url).host}|${model}`); return handler(url, model); });
  const { generateJson } = await import("@/lib/ai/provider");
  return { generateJson, calls };
}
const ok = (model: string) => new Response(JSON.stringify({ choices: [{ message: { content: '{"a":1}' } }], model }), { status: 200 });
const schema = z.object({ a: z.number() });

describe("AI fallback and cache", () => {
  it("moves to the next provider when one is out of daily quota", async () => {
    const { generateJson, calls } = await setup((url, model) => (url.includes("groq") ? new Response("Rate limit on tokens per day (TPD) reached", { status: 429 }) : ok(model)));
    const r = await generateJson({ name: "drafts", system: "s", user: `fallback ${Date.now()}`, schema });
    expect(r.data.a).toBe(1);
    expect(calls[0]).toContain("groq");
    expect(calls[calls.length - 1]).toContain("cerebras");
  });
  it("answers a repeated market question from the saved copy without calling any model", async () => {
    const { generateJson, calls } = await setup((_u, model) => ok(model));
    const user = `cache test ${Date.now()}`;
    await generateJson({ name: "market_size", system: "s", user, schema });
    const n = calls.length;
    const again = await generateJson({ name: "market_size", system: "s", user, schema });
    expect(calls.length).toBe(n);
    expect(again.model).toMatch(/saved/);
  });
  it("never saves answers about a person or an email", async () => {
    const { generateJson, calls } = await setup((_u, model) => ok(model));
    const user = `no cache ${Date.now()}`;
    await generateJson({ name: "drafts", system: "s", user, schema });
    const n = calls.length;
    await generateJson({ name: "drafts", system: "s", user, schema });
    expect(calls.length).toBe(n + 1);
  });
});

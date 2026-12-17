import { describe, expect, it } from "vitest";
import { preSendGate, readUnsubToken, unsubToken, type GateInput } from "@/lib/sending/gate";
import { inSendWindow } from "@/lib/sending/window";
import { classifyByRules, suggestDraft } from "@/lib/replies/classify";
import { decrypt, encrypt, sign, unsign } from "@/lib/core/crypto";
import { applyPattern, inferPattern, verifyEmail } from "@/lib/verification/engine";
import { isPrivateIp, assertPublicUrl } from "@/lib/core/safe-fetch";
import { tagsForIndustry } from "@/lib/discovery/osm";
import { detectSignals } from "@/lib/signals/engine";
import { templateSequence } from "@/lib/copywriting/engine";

const ok: GateInput = { to: "a@b.com", emailStatus: "VERIFIED", isDemoContact: false, mailboxProvider: "smtp", suppressed: false, campaignAllowsRisky: false, subject: "Hello", body: "Hi there.\n\nBest", postalAddress: "1 Main St", campaignStatus: "active", leadStatus: "active", companyEnabled: true };

describe("pre-send gate", () => {
  it("passes a clean message", () => expect(preSendGate(ok).ok).toBe(true));
  it.each([
    ["INVALID", { emailStatus: "INVALID" }], ["GUESS", { emailStatus: "GUESS" }], ["RISKY without opt-in", { emailStatus: "RISKY" }], ["UNKNOWN", { emailStatus: "UNKNOWN" }],
    ["suppressed", { suppressed: true }], ["company off", { companyEnabled: false }], ["draft campaign", { campaignStatus: "draft" }], ["blocked lead", { leadStatus: "blocked" }],
    ["merge tag", { body: "Hi {{first_name}}" }], ["html", { body: "<p>hi</p>" }], ["3 links", { body: "http://a.com http://b.com http://c.com" }], ["no postal", { postalAddress: "" }],
    ["demo on real mailbox", { isDemoContact: true }],
  ] as [string, Partial<GateInput>][])("blocks %s", (_, patch) => expect(preSendGate({ ...ok, ...patch }).ok).toBe(false));
  it("allows RISKY only when the campaign opts in", () => expect(preSendGate({ ...ok, emailStatus: "RISKY", campaignAllowsRisky: true }).ok).toBe(true));
  it("allows demo contacts on the dry-run mailbox", () => expect(preSendGate({ ...ok, isDemoContact: true, mailboxProvider: "dryrun" }).ok).toBe(true));
});

describe("unsubscribe tokens", () => {
  it("round-trips and rejects tampering", () => {
    const t = unsubToken("ws1", "Person@Example.com");
    expect(readUnsubToken(t)).toEqual({ w: "ws1", e: "person@example.com" });
    expect(readUnsubToken(t.replace(/.$/, (c) => (c === "a" ? "b" : "a")))).toBeNull();
    expect(readUnsubToken("garbage")).toBeNull();
  });
});

describe("send window", () => {
  const o = { timezone: "America/New_York", start: "09:00", end: "17:00", days: [1, 2, 3, 4, 5] };
  it("accepts weekday office hours", () => expect(inSendWindow(new Date("2026-12-09T15:00:00Z"), o)).toBe(true)); // Wed 10:00 ET
  it("rejects nights", () => expect(inSendWindow(new Date("2026-12-09T03:00:00Z"), o)).toBe(false));
  it("rejects weekends", () => expect(inSendWindow(new Date("2026-12-12T16:00:00Z"), o)).toBe(false)); // Sat
});

describe("reply classification", () => {
  it.each([
    ["Please remove me from your list", "unsubscribe"], ["I'm out of the office until Monday", "out_of_office"], ["Not interested, thanks", "not_interested"],
    ["Let's schedule a call, how about Tuesday at 2pm", "meeting_request"], ["Sounds great, can you send pricing?", "interested"], ["What does this integrate with?", "question"], ["Please talk to Sam in our ops team", "referral"],
  ])("%s -> %s", (body, cls) => expect(classifyByRules("Re: hi", body).cls).toBe(cls));
  it("escalates legal language and withholds a draft", () => {
    const c = classifyByRules("Re: hi", "How did you get my email? I'll speak to my lawyer about GDPR.");
    expect(c.sensitive).toBe(true);
    expect(suggestDraft(c, "Sam", "Jo", "cta")).toBeNull();
  });
  it("never drafts for unsubscribe, OOO or unclear replies", () => {
    for (const body of ["unsubscribe me", "I am out of office", "ok"]) expect(suggestDraft(classifyByRules("s", body), "A", "B", "c")).toBeNull();
  });
});

describe("crypto", () => {
  it("encrypts and decrypts, with random IVs", () => { const a = encrypt("secret"), b = encrypt("secret"); expect(a).not.toBe(b); expect(decrypt(a)).toBe("secret"); });
  it("rejects tampered ciphertext", () => expect(() => decrypt(encrypt("x").slice(0, -2) + "AA")).toThrow());
  it("signs and verifies", () => { expect(unsign(sign("v"))).toBe("v"); expect(unsign(sign("v") + "x")).toBeNull(); });
});

describe("verification", () => {
  it("builds and infers patterns", () => {
    expect(applyPattern("flast", "Jane", "Doe", "x.com")).toBe("jdoe@x.com");
    expect(inferPattern("jane.doe@x.com", "Jane", "Doe")).toBe("first.last");
  });
  it("marks bad syntax and disposable domains INVALID", async () => {
    expect((await verifyEmail("not-an-email")).status).toBe("INVALID");
    expect((await verifyEmail("a@mailinator.com")).status).toBe("INVALID");
  });
  it("marks a domain with no mail host INVALID", async () => expect((await verifyEmail("a@nonexistent-domain-leadpilot-test.invalid")).status).toBe("INVALID"));
});

describe("SSRF guard", () => {
  it.each(["127.0.0.1", "10.1.2.3", "192.168.0.1", "172.16.5.5", "169.254.169.254", "::1"])("blocks %s", (ip) => expect(isPrivateIp(ip)).toBe(true));
  it("allows public IPs", () => expect(isPrivateIp("8.8.8.8")).toBe(false));
  it("rejects private URLs and non-http schemes", async () => {
    await expect(assertPublicUrl("http://localhost:3000")).rejects.toThrow();
    await expect(assertPublicUrl("http://169.254.169.254/latest")).rejects.toThrow();
    await expect(assertPublicUrl("file:///etc/passwd")).rejects.toThrow();
  });
});

describe("discovery + signals + copy", () => {
  it("maps industries to OSM tags", () => { expect(tagsForIndustry("dental clinic")[0]).toEqual({ key: "amenity", value: "dentist" }); expect(tagsForIndustry("zzz")).toEqual([]); });
  const page = (html: string, url = "https://shop.test/") => ({ url, finalUrl: url, status: 200, html });
  it("reports missing booking only with evidence and when relevant", () => {
    const snap = { home: page("<html><head><title>T</title><meta name='viewport' content='x'></head><body><h1>Hi</h1><a href='/services'>Services</a>Call us</body></html>"), pages: [], errors: [] };
    const names = (w: boolean) => detectSignals(snap, { wantsBooking: w }).map((s) => s.type);
    expect(names(true)).toContain("missing_online_booking");
    expect(names(false)).not.toContain("missing_online_booking");
    for (const s of detectSignals(snap, { wantsBooking: true })) { expect(s.evidence.length).toBeGreaterThan(10); expect(s.sourceUrl).toMatch(/^https:/); }
  });
  it("does not flag booking when a vendor widget exists", () => {
    const snap = { home: page("<html><body><h1>x</h1><a href='https://calendly.com/x'>Book</a></body></html>"), pages: [], errors: [] };
    expect(detectSignals(snap, { wantsBooking: true }).map((s) => s.type)).not.toContain("missing_online_booking");
  });
  it("template emails make no unsupported claims", () => {
    const steps = templateSequence({ seller: { name: "Acme", website: "acme.com", description: "", products: "Booking software for clinics.", usps: "", painPoints: "", senderName: "Jo Park" }, lead: { name: "Smile Dental" }, contact: { firstName: "Sam", title: "Owner", bio: "", expertise: [] }, signals: [], tone: "", cta: "Worth a call?", delays: [0, 3, 5] }, [0, 3, 5]);
    expect(steps).toHaveLength(3);
    for (const s of steps) { expect(s.body).not.toMatch(/\{\{|noticed your recent|loved your|congrat/i); expect(s.body.split(/\s+/).length).toBeLessThan(300); }
  });
});

describe("people extraction (regressions from live sites)", async () => {
  const { extractPeopleHeuristic } = await import("@/lib/enrichment/engine");
  const { snapshotSite } = await import("@/lib/signals/engine");
  void snapshotSite;
  const snapOf = (html: string) => ({ home: { url: "https://x.test/", finalUrl: "https://x.test/", status: 200, html }, pages: [], errors: [] });
  it("rejects business words and question headings as names", () => {
    const html = "<h3>Patient Care Manager</h3><p>Care Manager Monica</p><h2>What Kind Of Training Does A Pediatric Dentist Have?</h2><h4>Our Dental Team</h4>";
    expect(extractPeopleHeuristic(snapOf(html))).toEqual([]);
  });
  it("accepts a real name with a title and keeps particles", () => {
    const people = extractPeopleHeuristic(snapOf("<div><h3>Dr. Melissa Dullano</h3><p>Owner and Principal Dentist</p></div>"));
    expect(people[0]?.fullName).toBe("Dr. Melissa Dullano");
    expect(people[0]?.seniority).toBe("owner");
  });
});

describe("blocked sites are not analysed", () => {
  it("returns no home snapshot for an HTTP error page", async () => {
    const http = await import("node:http");
    const server = http.createServer((_, res) => { res.statusCode = 403; res.setHeader("content-type", "text/html"); res.end("<html><body>Forbidden</body></html>"); });
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    const { snapshotSite } = await import("@/lib/signals/engine");
    const port = (server.address() as { port: number }).port;
    const snap = await snapshotSite(`http://127.0.0.1:${port}/`); // private address: blocked before any request
    server.close();
    expect(snap.home).toBeNull();
    expect(snap.errors[0]).toMatch(/Private|blocked|Could not load/i);
  });
});

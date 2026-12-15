import { describe, expect, it } from "vitest";
import { createHmac } from "node:crypto";
import { toE164, canHaveWhatsApp } from "@/lib/whatsapp/phone";
import { slugify, validSlug, contentFromProfile } from "@/lib/demo/page";

describe("phone numbers", () => {
  it("normalizes Indian numbers", () => {
    expect(toE164("098765 43210")).toBe("919876543210");
    expect(toE164("+91 98765-43210")).toBe("919876543210");
    expect(toE164("9876543210")).toBe("919876543210");
    expect(toE164("abc")).toBeNull();
    expect(toE164("12")).toBeNull();
  });
  it("skips landlines", () => {
    expect(canHaveWhatsApp("919876543210")).toBe(true);
    expect(canHaveWhatsApp("914222345678")).toBe(false);
  });
});

describe("demo slugs and copy", () => {
  it("slugifies and rejects reserved names", () => {
    expect(slugify("Acme Dental & Co.")).toBe("acme-dental-co");
    expect(validSlug("www")).toBe(false);
    expect(validSlug("acme-dental")).toBe(true);
    expect(validSlug("-bad")).toBe(false);
  });
  it("builds copy only from the profile and flags an empty one", () => {
    const empty = contentFromProfile({ name: "Acme" }, { description: "", productsServices: "", uniqueSellingPropositions: "", painPoints: "" });
    expect(empty.hasContent).toBe(false);
    const c = contentFromProfile({ name: "Acme" }, { description: "We make booking software.", productsServices: "Online booking software for dental clinics.", uniqueSellingPropositions: "Set up in ten minutes\nNo credit card needed", painPoints: "Missed appointments" });
    expect(c.headline).toBe("Acme: Online booking software for dental clinics");
    expect(c.bullets).toContain("Set up in ten minutes");
    expect(c.hasContent).toBe(true);
  });
});

describe("cashfree webhook signature", () => {
  it("accepts a correct signature and rejects a wrong one", async () => {
    const { verifyWebhook } = await import("@/lib/billing/cashfree");
    const ts = String(Date.now()), body = '{"data":{"order":{"order_id":"LG_x"}}}';
    const good = createHmac("sha256", "test-secret").update(ts + body).digest("base64");
    expect(verifyWebhook(body, ts, good)).toBe(true);
    expect(verifyWebhook(body + " ", ts, good)).toBe(false);
    expect(verifyWebhook(body, String(Date.now() - 3_600_000), good)).toBe(false);
  });
});

describe("organisation emails", () => {
  it("accepts any department that publishes an address and drops junk", async () => {
    const { rankOrgEmails } = await import("@/lib/enrichment/email-finders");
    const r = rankOrgEmails(["principal@kct.ac.in", "admissions@kct.ac.in", "info@kct.ac.in", "noreply@kct.ac.in", "x@sentry.io", "logo@2x.png", "tpo@kct.ac.in", "someone@gmail.com"], "kct.ac.in");
    const mails = r.map((x) => x.email);
    expect(mails).toContain("principal@kct.ac.in");
    expect(mails).toContain("tpo@kct.ac.in");
    expect(mails).toContain("info@kct.ac.in");
    expect(mails).not.toContain("noreply@kct.ac.in");
    expect(mails).not.toContain("x@sentry.io");
    expect(r[0].email).toBe("principal@kct.ac.in");
    expect(r[0].seniority).toBe("director");
  });
});

describe("more contact sources", () => {
  it("reads phones from tel links, WhatsApp links and labelled text, mobiles first", async () => {
    const { phonesInHtml } = await import("@/lib/enrichment/more-contacts");
    const html = '<body><a href="tel:+91 98765 43210">call</a><p>Phone: 0422 2345678</p><a href="https://wa.me/919812345678">chat</a></body>';
    const p = phonesInHtml(html);
    expect(p).toContain("919876543210");
    expect(p).toContain("919812345678");
    expect(p[0]).toMatch(/^91[6-9]/);
  });
});

describe("Razorpay signatures", () => {
  it("accepts a correctly signed checkout and rejects a changed one", async () => {
    const { createHmac } = await import("node:crypto");
    const { verifyCheckout, verifyWebhook } = await import("@/lib/billing/razorpay");
    const sig = createHmac("sha256", "rzp-test-secret").update("order_ABC|pay_XYZ").digest("hex");
    expect(verifyCheckout("order_ABC", "pay_XYZ", sig)).toBe(true);
    expect(verifyCheckout("order_ABC", "pay_OTHER", sig)).toBe(false);
    expect(verifyCheckout("order_ABC", "pay_XYZ", "")).toBe(false);
    const body = '{"event":"order.paid"}';
    const hook = createHmac("sha256", "rzp-hook-secret").update(body).digest("hex");
    expect(verifyWebhook(body, hook)).toBe(true);
    expect(verifyWebhook(body + " ", hook)).toBe(false);
    expect(verifyWebhook(body, null)).toBe(false);
  });
});

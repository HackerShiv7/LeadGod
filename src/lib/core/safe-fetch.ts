import dns from "node:dns/promises";
import net from "node:net";
import { env } from "./env";

/** Block loopback, private, link-local and metadata addresses (SSRF guard). */
export function isPrivateIp(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split(".").map(Number);
    return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127);
  }
  const v = ip.toLowerCase();
  return v === "::1" || v === "::" || v.startsWith("fc") || v.startsWith("fd") || v.startsWith("fe80") || v.startsWith("::ffff:127.") || v.startsWith("::ffff:10.") || v.startsWith("::ffff:192.168.");
}

export async function assertPublicUrl(raw: string): Promise<URL> {
  const u = new URL(raw);
  if (!/^https?:$/.test(u.protocol)) throw new Error("Only http(s) URLs are allowed");
  if (u.hostname === "localhost" || u.hostname.endsWith(".local") || u.hostname.endsWith(".internal")) throw new Error("Private host blocked");
  if (net.isIP(u.hostname)) {
    if (isPrivateIp(u.hostname)) throw new Error("Private address blocked");
    return u;
  }
  const addrs = await dns.lookup(u.hostname, { all: true });
  if (!addrs.length || addrs.some((a) => isPrivateIp(a.address))) throw new Error("Host resolves to a private address");
  return u;
}

export type Page = { url: string; finalUrl: string; status: number; html: string };

async function directFetch(raw: string, maxBytes: number): Promise<Page> {
  let url = raw;
  for (let hop = 0; hop < 4; hop++) {
    await assertPublicUrl(url);
    const res = await fetch(url, {
      redirect: "manual",
      headers: { "user-agent": env.HTTP_USER_AGENT, accept: "text/html,application/xhtml+xml" },
      signal: AbortSignal.timeout(12_000),
    });
    if (res.status >= 300 && res.status < 400 && res.headers.get("location")) {
      url = new URL(res.headers.get("location")!, url).toString();
      continue;
    }
    const type = res.headers.get("content-type") ?? "";
    if (!/text\/html|xhtml/.test(type) && res.status < 400) throw new Error(`Not an HTML page (${type || "unknown type"})`);
    const reader = res.body?.getReader();
    let html = "";
    let size = 0;
    const dec = new TextDecoder();
    while (reader) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      html += dec.decode(value, { stream: true });
      if (size > maxBytes) {
        await reader.cancel();
        break;
      }
    }
    return { url: raw, finalUrl: url, status: res.status, html };
  }
  throw new Error("Too many redirects");
}

/** Blocked, rate-limited, or a JavaScript shell with almost no text: worth a second try with Scrapling. */
const looksUnusable = (p: Page) => p.status === 403 || p.status === 429 || p.status === 503 || p.status === 401 ||
  (p.status < 400 && p.html.replace(/<(script|style)[\s\S]*?<\/\1>/gi, "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().length < 300);

/** Fetch through the Scrapling sidecar (browser-like TLS and headers). The sidecar enforces the same private-address rules. */
async function scraperFetch(raw: string): Promise<Page | null> {
  if (!env.SCRAPER_URL) return null;
  try {
    await assertPublicUrl(raw);
    const res = await fetch(`${env.SCRAPER_URL.replace(/\/$/, "")}/fetch`, {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ url: raw }), signal: AbortSignal.timeout(30_000),
    });
    if (!res.ok) return null;
    const j = (await res.json()) as { status?: number; final_url?: string; content_type?: string; html?: string };
    if (typeof j.html !== "string" || !j.status) return null;
    if (j.status < 400 && !/text\/html|xhtml/.test(j.content_type ?? "text/html")) return null;
    return { url: raw, finalUrl: j.final_url ?? raw, status: j.status, html: j.html };
  } catch { return null; }
}

/**
 * Polite, size-capped GET of a public web page. Follows up to 3 redirects, re-checking each hop.
 * With the Scrapling sidecar configured, blocked or empty pages are retried through it (or always, with SCRAPER_MODE=always).
 */
export async function fetchPage(raw: string, maxBytes = 1_500_000): Promise<Page> {
  if (env.SCRAPER_URL && env.SCRAPER_MODE === "always") {
    const viaScraper = await scraperFetch(raw);
    if (viaScraper && viaScraper.status < 400) return viaScraper;
  }
  let direct: Page | null = null, failure: unknown = null;
  try { direct = await directFetch(raw, maxBytes); } catch (e) { failure = e; }
  if (direct && !looksUnusable(direct)) return direct;
  const retry = env.SCRAPER_MODE === "always" ? null : await scraperFetch(raw);
  if (retry && retry.status < 400 && (!direct || direct.status >= 400 || retry.html.length > direct.html.length)) return retry;
  if (direct) return direct;
  throw failure instanceof Error ? failure : new Error("Page could not be fetched");
}

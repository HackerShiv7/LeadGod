import * as cheerio from "cheerio";
import { fetchPage, type Page } from "@/lib/core/safe-fetch";

export type DetectedSignal = {
  type: string;
  name: string;
  evidence: string;
  sourceUrl: string;
  confidence: number;
  whyItMatters: string;
};

export type SiteSnapshot = { home: Page | null; pages: Page[]; errors: string[] };

const LINK_HINTS: Record<string, RegExp> = {
  contact: /contact|get-in-touch|reach-us/i,
  about: /about|team|our-story|who-we-are|staff|doctors|meet/i,
  careers: /career|jobs|hiring|join-us|work-with-us|vacanc/i,
  services: /service|treatment|menu|solution|product|what-we-do|pricing/i,
  booking: /book|appointment|schedule|reserve|reservation/i,
  admissions: /admission|enquir|inquir|apply/i,
  people: /placement|training|principal|management|administration|department|directory|faculty|leadership/i,
};

export const BOOKING_VENDORS = /calendly\.com|acuityscheduling|zocdoc|opentable|resy\.com|mindbody|simplybook|setmore|squareup\.com\/appointments|square\.site|fresha\.com|vagaro|booksy|schedulicity|jane\.app|nexhealth|localmed|healthgrades|tock|youcanbook|cal\.com|appointlet|zenoti|opendental|patientpop|solutionreach/i;
const ADS = /googleadservices|googleads\.g\.doubleclick|AW-\d{6,}|fbq\(|connect\.facebook\.net\/.*fbevents|snap\.licdn\.com|ads-twitter|tiktok.*pixel|bat\.bing\.com/i;
const ANALYTICS = /googletagmanager|google-analytics|gtag\(|plausible\.io|matomo|segment\.com|hotjar|clarity\.ms|fathom/i;

const textOf = (html: string) => cheerio.load(html)("body").text().replace(/\s+/g, " ").trim();

/** Fetch the homepage plus up to 3 relevant internal pages. Failures are recorded, never thrown. */
export async function snapshotSite(website: string): Promise<SiteSnapshot> {
  const snap: SiteSnapshot = { home: null, pages: [], errors: [] };
  try {
    snap.home = await fetchPage(website);
  } catch (e) {
    snap.errors.push(`Could not load ${website}: ${(e as Error).message}`);
    return snap;
  }
  if (snap.home.status >= 400) {
    // An error page says nothing about the business: record why, and analyse nothing.
    snap.errors.push(`${website} returned HTTP ${snap.home.status} (the site may block automated readers)`);
    snap.home = null;
    return snap;
  }
  const $ = cheerio.load(snap.home.html);
  const base = snap.home.finalUrl;
  const host = new URL(base).hostname.replace(/^www\./, "");
  const picked = new Map<string, string>();
  $("a[href]").each((_, a) => {
    const href = $(a).attr("href") ?? "";
    const label = `${$(a).text()} ${href}`;
    let abs: URL;
    try { abs = new URL(href, base); } catch { return; }
    if (abs.hostname.replace(/^www\./, "") !== host || !/^https?:$/.test(abs.protocol)) return;
    abs.hash = "";
    for (const [kind, re] of Object.entries(LINK_HINTS)) {
      if (!picked.has(kind) && re.test(label) && abs.pathname !== "/") picked.set(kind, abs.toString());
    }
  });
  const targets = [...new Set(["contact", "about", "admissions", "people", "careers", "services", "booking"].map((k) => picked.get(k)).filter(Boolean) as string[])].slice(0, 6);
  for (const t of targets) {
    try {
      const p = await fetchPage(t);
      if (p.status < 400) snap.pages.push(p);
    } catch (e) {
      snap.errors.push(`Skipped ${t}: ${(e as Error).message}`);
    }
  }
  return snap;
}

const hasForm = (html: string) => {
  const $ = cheerio.load(html);
  return $("form").toArray().some((f) => {
    const $f = $(f);
    const fields = $f.find("input,textarea").length;
    return fields >= 2 && $f.find("input[type=email],input[name*=mail i],textarea,input[name*=message i]").length > 0 && !$f.find("input[type=password]").length;
  });
};

/**
 * Deterministic buying-signal detection. Each signal states what was checked and
 * where, and is worded as "not found on the pages checked": absence of evidence,
 * never a claim that something does not exist anywhere.
 */
export function detectSignals(snap: SiteSnapshot, ctx: { wantsBooking: boolean }): DetectedSignal[] {
  const out: DetectedSignal[] = [];
  if (!snap.home) return out;
  const all = [snap.home, ...snap.pages];
  const checked = all.map((p) => new URL(p.finalUrl).pathname || "/").join(", ");
  const homeUrl = snap.home.finalUrl;
  const html = all.map((p) => p.html).join("\n");
  const $home = cheerio.load(snap.home.html);

  if (ctx.wantsBooking && !BOOKING_VENDORS.test(html)) {
    const bookLink = all.some((p) => /book (an )?(appointment|online|now)|schedule (an )?appointment|reserve a table/i.test(textOf(p.html)));
    if (!bookLink) {
      out.push({ type: "missing_online_booking", name: "No online booking found", sourceUrl: homeUrl, confidence: 0.65,
        evidence: `No booking widget, scheduling-vendor link or "book online" call to action found on the pages checked (${checked}).`,
        whyItMatters: "Customers who can't book instantly often go to a competitor that lets them. Online booking is the gap many of these businesses want closed." });
    }
  }

  const contactPages = all.filter((p) => /contact/i.test(p.finalUrl) || p === snap.home);
  if (!contactPages.some((p) => hasForm(p.html))) {
    out.push({ type: "missing_contact_form", name: "No contact form found", sourceUrl: contactPages[contactPages.length - 1]?.finalUrl ?? homeUrl, confidence: 0.7,
      evidence: `No form with an email or message field was found on ${contactPages.map((p) => new URL(p.finalUrl).pathname || "/").join(", ")}.`,
      whyItMatters: "Without a form, enquiries depend on a phone call or someone copying an email address, so out-of-hours interest is lost." });
  }

  const ux: string[] = [];
  if (!$home('meta[name="viewport"]').length) ux.push("no mobile viewport meta tag");
  if (new URL(homeUrl).protocol === "http:") ux.push("served over HTTP, not HTTPS");
  if (!$home("title").text().trim()) ux.push("no page title");
  if (!$home("h1").length) ux.push("no main heading (h1)");
  if (ux.length) {
    out.push({ type: "poor_website_experience", name: "Website basics missing", sourceUrl: homeUrl, confidence: 0.8,
      evidence: `Homepage has ${ux.join("; ")}.`,
      whyItMatters: "Mobile-readiness, HTTPS and clear page structure affect trust, conversion and search visibility." });
  }

  const careers = all.find((p) => /career|jobs|hiring|join/i.test(p.finalUrl));
  const hireText = all.map((p) => textOf(p.html)).join(" ");
  const hireMatch = hireText.match(/(we['’]re hiring|now hiring|open positions?|current openings?|join our team)/i);
  if (careers || hireMatch) {
    out.push({ type: "hiring", name: "Hiring activity", sourceUrl: careers?.finalUrl ?? homeUrl, confidence: careers ? 0.75 : 0.55,
      evidence: careers ? `Careers/jobs page found at ${careers.finalUrl}.` : `Site text says "${hireMatch![0]}".`,
      whyItMatters: "Hiring suggests growth or capacity pressure, a moment when new tools and services get approved." });
  }

  const ad = html.match(ADS);
  if (ad) {
    out.push({ type: "advertising", name: "Advertising tracking present", sourceUrl: homeUrl, confidence: 0.6,
      evidence: `Ad-platform tracking code (${ad[0].slice(0, 40)}) found in the page source. This suggests paid advertising but doesn't prove an active campaign.`,
      whyItMatters: "Businesses paying for traffic care about what happens after the click." });
  }

  if (!ANALYTICS.test(html)) {
    out.push({ type: "technology_gap", name: "No analytics detected", sourceUrl: homeUrl, confidence: 0.6,
      evidence: `No common analytics script (Google Analytics/Tag Manager, Plausible, Matomo, Hotjar, Clarity) found on the pages checked.`,
      whyItMatters: "Without analytics they can't see which channels bring customers." });
  }

  const exp = hireText.match(/(grand opening|now open|new location|opening soon|coming soon|we['’]ve moved|expanding)/i);
  if (exp) {
    out.push({ type: "expansion", name: "Expansion wording on site", sourceUrl: homeUrl, confidence: 0.5,
      evidence: `Site text includes "${exp[0]}".`, whyItMatters: "New locations and launches usually come with new systems and budget." });
  }

  const nav = $home("a").map((_, a) => $home(a).text().toLowerCase()).get().join(" ");
  if (!/service|treatment|menu|solution|product|what we do|pricing/.test(nav)) {
    out.push({ type: "missing_services_info", name: "No services page linked", sourceUrl: homeUrl, confidence: 0.5,
      evidence: "No link labelled services, treatments, menu, products or pricing found on the homepage.",
      whyItMatters: "Visitors can't see what's offered or what it costs without calling." });
  }
  return out;
}

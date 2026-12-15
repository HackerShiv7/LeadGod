import { NextResponse, type NextRequest } from "next/server";

/** <slug>.<DEMO_BASE_DOMAIN> shows that company's demo page. Every other host is untouched. */
export function middleware(req: NextRequest) {
  const base = process.env.DEMO_BASE_DOMAIN?.toLowerCase();
  if (!base || process.env.DEMO_SUBDOMAINS !== "on") return NextResponse.next();
  const host = (req.headers.get("host") ?? "").toLowerCase().replace(/:\d+$/, "");
  if (!host.endsWith(`.${base}`)) return NextResponse.next();
  const sub = host.slice(0, -(base.length + 1));
  if (!/^[a-z0-9-]{1,40}$/.test(sub) || sub === "www") return NextResponse.next();
  const url = req.nextUrl.clone();
  url.pathname = `/d/${sub}`;
  return NextResponse.rewrite(url);
}

export const config = { matcher: ["/((?!_next/|favicon.ico).*)"] };

// Builds a static export of the public pages only (marketing site, docs, /run-locally)
// into ./out. Works on a throwaway copy (.static-build) so the real app is never touched.
// Usage: node scripts/build-static.mjs
import { cpSync, rmSync, mkdirSync, writeFileSync, symlinkSync, existsSync, readdirSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { join, resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const work = join(root, ".static-build");
const site = process.env.STATIC_SITE_URL ?? "https://leadsgod.pages.dev";

rmSync(work, { recursive: true, force: true });
mkdirSync(work);
for (const f of ["package.json", "tsconfig.json", "postcss.config.mjs", "tailwind.config.ts"]) cpSync(join(root, f), join(work, f));
cpSync(join(root, "src"), join(work, "src"), { recursive: true });
if (existsSync(join(root, "public"))) cpSync(join(root, "public"), join(work, "public"), { recursive: true });
symlinkSync(join(root, "node_modules"), join(work, "node_modules"), "junction");

// Drop everything that needs a server.
const app = join(work, "src/app");
for (const p of ["(app)", "(auth)", "api", "u", "(marketing)/start"]) rmSync(join(app, p), { recursive: true, force: true });
// The sitemap and robots are rewritten for the static site.
writeFileSync(join(app, "sitemap.ts"), `import type { MetadataRoute } from "next";
export const dynamic = "force-static";
export default function sitemap(): MetadataRoute.Sitemap {
  return ["", "/docs", "/run-locally"].map((p) => ({ url: "${site}" + p, priority: p === "" ? 1 : 0.6 }));
}
`);
writeFileSync(join(app, "robots.ts"), `import type { MetadataRoute } from "next";
export const dynamic = "force-static";
export default function robots(): MetadataRoute.Robots {
  return { rules: [{ userAgent: "*", allow: "/" }], sitemap: "${site}/sitemap.xml" };
}
`);
writeFileSync(join(work, "next.config.ts"), `import type { NextConfig } from "next";
const config: NextConfig = { output: "export", trailingSlash: true, images: { unoptimized: true }, poweredByHeader: false };
export default config;
`);
writeFileSync(join(work, "next-env.d.ts"), `/// <reference types="next" />\n`);

const env = { ...process.env, NEXT_PUBLIC_STATIC_SITE: "1", APP_URL: site, NEXT_TELEMETRY_DISABLED: "1" };
const r = spawnSync(process.execPath, [join(root, "node_modules/next/dist/bin/next"), "build"], { cwd: work, env, stdio: "inherit" });
if (r.status !== 0) process.exit(r.status ?? 1);

const out = join(root, "out");
rmSync(out, { recursive: true, force: true });
cpSync(join(work, "out"), out, { recursive: true });
// Cloudflare Pages: security headers for the static site.
writeFileSync(join(out, "_headers"), "/*\n  X-Content-Type-Options: nosniff\n  X-Frame-Options: DENY\n  Referrer-Policy: strict-origin-when-cross-origin\n");
rmSync(join(work, "node_modules"), { force: true, recursive: false });
rmSync(work, { recursive: true, force: true });
console.log("Static site written to", out, readdirSync(out).join(" "));

import type { NextConfig } from "next";

const isProd = process.env.NODE_ENV === "production";

/** No external scripts, styles, fonts or images are used, so everything is limited to this site. Inline scripts remain because Next.js writes its own. */
const CSP = ["default-src 'self'", "script-src 'self' 'unsafe-inline'", "style-src 'self' 'unsafe-inline'", "img-src 'self' data: blob:", "font-src 'self' data:", "connect-src 'self'", "worker-src 'self' blob:", "object-src 'none'", "base-uri 'self'", "form-action 'self'", "frame-ancestors 'none'", "upgrade-insecure-requests"].join("; ");

/** The payment page also needs Cashfree's checkout script and API. Only /app/billing gets this wider policy. */
const CF = "https://*.cashfree.com https://*.razorpay.com";
const CSP_BILLING = CSP.replace("script-src 'self' 'unsafe-inline'", `script-src 'self' 'unsafe-inline' ${CF}`).replace("connect-src 'self'", `connect-src 'self' ${CF}`).replace("img-src 'self' data: blob:", `img-src 'self' data: blob: ${CF}`) + `; frame-src ${CF}`;

const nextConfig: NextConfig = {
  serverExternalPackages: ["@libsql/client", "libsql", "nodemailer", "imapflow"],
  poweredByHeader: false,
  experimental: { serverActions: { bodySizeLimit: "2mb" } },
  async headers() {
    return [
      {
        source: "/:path((?!app/billing).*)",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()" },
          { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
          ...(isProd ? [{ key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" }, { key: "Content-Security-Policy", value: CSP }] : []),
        ],
      },
      ...(isProd ? [{ source: "/app/billing", headers: [{ key: "X-Content-Type-Options", value: "nosniff" }, { key: "X-Frame-Options", value: "DENY" }, { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" }, { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), usb=(), interest-cohort=()" }, { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" }, { key: "Content-Security-Policy", value: CSP_BILLING }] }] : []),
    ];
  },
};

export default nextConfig;

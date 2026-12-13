import type { Metadata, Viewport } from "next";
import { GeistSans } from "geist/font/sans";
import { GeistMono } from "geist/font/mono";
import "@fontsource/instrument-serif/400.css";
import "@fontsource/instrument-serif/400-italic.css";
import "./globals.css";

const productName = process.env.PRODUCT_NAME ?? "LeadGod";
const url = process.env.APP_URL ?? "http://localhost:3000";

export const metadata: Metadata = {
  metadataBase: new URL(url),
  title: { default: `${productName}: your AI sales team, finding customers 24/7`, template: `%s · ${productName}` },
  description:
    "Discover the right companies, find decision-makers, write personalised outreach, and manage conversations. Human-approved by default, local-first.",
  openGraph: { title: productName, description: "AI lead generation and sales automation, with you in control.", type: "website" },
};
export const viewport: Viewport = { themeColor: "#F7F4EC", width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${GeistSans.variable} ${GeistMono.variable}`} style={{ ["--font-serif" as string]: "'Instrument Serif'" }} suppressHydrationWarning>
      <body>{children}</body>
    </html>
  );
}

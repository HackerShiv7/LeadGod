import { LINK_SIGN_IN, LINK_SIGN_UP } from "@/lib/site-links";
import Link from "next/link";
import { Logo } from "./nav";

const cols = [
  ["Product", [["Discovery", "#features"], ["Signals", "#features"], ["Outreach", "#features"], ["Autopilot", "#autopilot"], ["Analytics", "#analytics"]]],
  ["Resources", [["How it works", "#how"], ["Pricing", "#pricing"], ["FAQ", "#faq"]]],
  ["Account", [["Sign in", LINK_SIGN_IN], ["Get started", LINK_SIGN_UP]]],
  ["Legal", [["Terms and Conditions", "/terms"], ["Payment Terms", "/payment-terms"], ["Privacy Policy", "/privacy"], ["Contact", "/contact"]]],
] as const;

export function Footer({ name }: { name: string }) {
  return (
    <footer className="border-t border-ink/10 bg-paper-2/50">
      <div className="mx-auto grid max-w-6xl gap-10 px-5 py-14 md:grid-cols-[1.4fr_repeat(4,1fr)]">
        <div>
          <Logo name={name} />
          <p className="mt-4 max-w-xs text-sm text-ink-3">An AI sales team that works for you, and asks before it sends. Local-first, human-approved.</p>
        </div>
        {cols.map(([t, items]) => (
          <div key={t}>
            <div className="text-xs font-semibold uppercase tracking-wider text-ink-3">{t}</div>
            <ul className="mt-4 space-y-2.5 text-sm">
              {items.map(([l, h]) => <li key={l}><Link href={h} className="text-ink-2 hover:text-brand">{l}</Link></li>)}
            </ul>
          </div>
        ))}
      </div>
      <div className="border-t border-ink/10 px-5 py-5 text-center text-xs text-ink-3">© {new Date().getFullYear()} {name}. Outreach must follow CAN-SPAM, GDPR and your mailbox provider's rules.</div>
    </footer>
  );
}

import type { Metadata } from "next";
import { LegalPage, LEGAL_CONTACT_EMAIL, type LegalSection } from "@/components/marketing/legal";

export const metadata: Metadata = { title: "Privacy Policy" };

const sections: LegalSection[] = [
  { title: "Who is responsible", body: ["HackOver Security Private Limited operates LeadGod and is responsible for the personal data described here."] },
  { title: "What we collect", body: [[
    "Account details: name, email address and a hashed password, or your name and email from Google if you sign in with Google.",
    "What you give us: your website, business description, profile, campaigns, messages, and a mobile number if you enter one for payment.",
    "Connections you add: mailbox and WhatsApp credentials, stored encrypted.",
    "Business contact data found for your searches: business names, addresses, websites, public phone numbers and email addresses, and names and job titles of people listed publicly.",
    "Payment records: order ID, amount and status. Card, UPI and bank details stay with the payment gateway.",
    "Technical data: IP address for rate limiting and security, and activity and audit logs.",
  ]] },
  { title: "Why we use it", body: ["To run the searches, drafts and sending you ask for, keep your account and balance, prevent abuse, fix problems and meet legal duties. We do not sell your personal data."] },
  { title: "Where business contact data comes from", body: ["From public sources: business websites, OpenStreetMap, Wikidata, Google Places, Geoapify and web search results. If your business or name appears and you want it removed or not contacted, write to us."] },
  { title: "Who we share it with", body: ["Providers that help run the Service: hosting, payment gateways (Razorpay or Cashfree), map and search providers, AI providers (text needed to research and draft is sent to them), email verification providers, your email provider and WhatsApp, and Google for sign-in. We also disclose data where the law requires it. Some providers process data outside India."] },
  { title: "Cookies and browser storage", body: ["We use cookies that the Service needs: to keep you signed in, remember the selected company and protect sign-in. Your browser also stores your theme and whether a popup was already shown. We do not use advertising or analytics cookies."] },
  { title: "Demo visitors", body: ["A demo creates a temporary account for your browser. We keep demo data, and results of a demo scan of a website may be shown to another demo visitor who enters the same website."] },
  { title: "How long we keep it", body: ["We keep data while your account or demo exists, and as long as needed for payment records, legal duties and suppression lists (so that people who unsubscribed are not contacted again)."] },
  { title: "Your choices and rights", body: [`You can ask for a copy of your data, a correction or deletion, or withdraw consent, by writing to ${LEGAL_CONTACT_EMAIL}. You can complain to the same address.`] },
  { title: "Security", body: ["We use encrypted connections, hashed passwords, encrypted credentials and access controls. No system is completely secure."] },
];

export default function PrivacyPage() {
  return <LegalPage title="Privacy Policy" sections={sections} />;
}

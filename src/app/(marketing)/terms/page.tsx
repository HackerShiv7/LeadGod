import type { Metadata } from "next";
import { LegalPage, LEGAL_CONTACT_EMAIL, type LegalSection } from "@/components/marketing/legal";

export const metadata: Metadata = { title: "Terms and Conditions" };

const sections: LegalSection[] = [
  { title: "Who we are", body: ["LeadGod (the “Service”, at leadsgod.online) is owned and operated by HackOver Security Private Limited (“we”, “us”). “You” means the person or business using the Service."] },
  { title: "What the Service does", body: ["LeadGod reads the website or business description you give it, finds publicly listed businesses that may suit you, looks for public business contact details, drafts email and WhatsApp messages, and sends the messages you approve through your own connected mailbox or WhatsApp Business number.", "You can try a demo without an account. Demo results are limited, and results from a demo scan of a website may be shown again to another demo visitor who enters the same website."] },
  { title: "Eligibility and your account", body: ["You must be at least 18 and have authority to act for the business you represent. Give accurate details, keep your password and access keys secret, and tell us promptly about any use you did not authorise. You are responsible for what happens under your account."] },
  { title: "Payments and balance", body: ["Sending is paid from a prepaid balance. The minimum and maximum top-up and the price of each message are shown before you pay and on your Balance page.", "Refunds are given only after our review, under the Refund Policy in the Payment Terms."] },
  { title: "Your responsibility for outreach", body: [
    "Messages are sent by you, in your name. You are responsible for their content and for having the right to contact each recipient. You agree that you will:",
    [
      "Follow the laws that apply to you and to the recipient, including Indian data protection, telecom and anti-spam rules, and the rules of your email provider and of WhatsApp.",
      "Identify yourself truthfully and honour every request to stop or unsubscribe.",
      "Not send unlawful, misleading, abusive or adult content, scams, or messages that impersonate someone else.",
      "Not use contact details for any purpose other than relevant business communication, and not sell or publish them.",
    ],
  ] },
  { title: "Other prohibited use", body: [[
    "Breaking, probing or overloading the Service, or getting around its limits, locks or security.",
    "Scraping the Service, or automating access to it, in ways we have not provided.",
    "Reselling the Service, copying its software or reverse engineering it without our written permission.",
    "Creating accounts by automated means or with false details, or using the Service to harass or harm anyone.",
  ]] },
  { title: "Accuracy of results", body: ["Business listings, contact details, verification results, scores and drafts come from public sources, third-party providers and AI. They can be wrong, incomplete or out of date. Check them before you rely on them. We do not promise any number of leads, replies, customers or revenue."] },
  { title: "Third-party services", body: ["The Service relies on other companies, including payment gateways, map and search providers, AI providers, email providers and WhatsApp. Their terms also apply to your use of them, and we are not responsible for their outages or decisions."] },
  { title: "Suspension and closing your account", body: ["We may limit, suspend or close an account that breaks these Terms, causes complaints or risk, or where the law requires it. You may stop using the Service and ask us to delete your account at any time. A refund of unused balance is decided under the Refund Policy."] },
  { title: "Limitation of liability", body: ["The Service is provided as it is, without warranties to the extent the law allows. We are not liable for indirect or consequential loss, loss of profit or business, or for messages you send. Our total liability is limited to the amount you paid us in the three months before the claim.", "You agree to indemnify us against claims and costs arising from your messages, your data or your breach of these Terms."] },
  { title: "Governing law and disputes", body: ["These Terms are governed by the laws of India. A dispute that cannot be settled by discussion within 30 days is resolved by a sole arbitrator in Bengaluru under the Arbitration and Conciliation Act, 1996, in English. The courts in Bengaluru have jurisdiction otherwise."] },
  { title: "Questions and grievances", body: [`Write to ${LEGAL_CONTACT_EMAIL} with your account email and, for a payment, the order ID.`] },
];

export default function TermsPage() {
  return <LegalPage title="Terms and Conditions" intro={["By using LeadGod you agree to these Terms, the Payment Terms and the Privacy Policy. If you do not agree, do not use the Service.", "We may update these Terms by posting a new version here."]} sections={sections} />;
}

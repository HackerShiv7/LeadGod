import type { Metadata } from "next";
import { LegalPage, LEGAL_CONTACT_EMAIL, type LegalSection } from "@/components/marketing/legal";

export const metadata: Metadata = { title: "Payment Terms" };

const sections: LegalSection[] = [
  { title: "Completing a Transaction", body: ["When you complete a Transaction, you enter into a legally binding and enforceable agreement with us to buy the product or service."] },
  { title: "Cancellation", body: [
    "After that point, you may cancel the Transaction only if the Platform specifically provides for it. In that case, the cancellation is subject to the terms stated on the Platform.",
    "We keep the discretion to approve any cancellation request, and we may ask for additional details before we approve it.",
  ] },
  { title: "Replacement, return and refund", body: [
    "Once you have received the product or service, the only case in which you can ask for a replacement, or for a return and a refund, is where the product or service does not match the description on the Platform.",
    "A refund request must be submitted within three days of the date of the Transaction, or within the number of days stated on the Platform, which will never be less than three days.",
  ] },
  { title: "How to request a refund", body: [
    `You can claim a refund for a purchase by contacting us at ${LEGAL_CONTACT_EMAIL}. Please give a clear and specific reason for the request, name the exact terms that you believe were violated, and include any proof that is needed.`,
    "We decide whether a refund is given, and we may ask for additional details before we approve a request.",
  ] },
];

export default function PaymentTermsPage() {
  return <LegalPage title="Payment Terms" sections={sections} />;
}

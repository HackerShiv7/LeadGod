import type { Metadata } from "next";
import { LegalPage, LEGAL_CONTACT_EMAIL, type LegalSection } from "@/components/marketing/legal";

export const metadata: Metadata = { title: "Payment Terms and No Refund Policy" };

const sections: LegalSection[] = [
  { title: "No refunds", body: ["All payments to LeadGod are final. Once paid, money is not returned. We do not give refunds, returns or cancellations, in full or in part, including for unused balance, unused time, a closed or suspended account, or results that did not meet your expectations.", "Please try the free demo before you pay."] },
  { title: "How payment works", body: ["You add money to a prepaid balance through our payment gateway (UPI, card or net banking). Your card, UPI and bank details are entered on the gateway's page and are not stored by us.", "The minimum and maximum top-up are shown before you pay. Each email or WhatsApp message sent is charged from the balance at the price on your Balance page. Rehearsal (dry-run) sends are free. Prices may change for later messages."] },
  { title: "Balance", body: ["The balance can only be used to send messages on LeadGod. It cannot be withdrawn, exchanged for cash or transferred.", "If a message fails to send and we had charged for it, the charge is put back into your balance."] },
  { title: "Money debited but balance not updated", body: [`Confirmation can take a few minutes. If your money was debited and your balance has not changed, write to ${LEGAL_CONTACT_EMAIL} with the order ID and proof of payment. Once the gateway confirms we received it, we add it to your balance.`] },
  { title: "Your legal rights", body: ["Nothing here takes away a right that the law gives you and that cannot be waived."] },
];

export default function PaymentTermsPage() {
  return <LegalPage title="Payment Terms and No Refund Policy" sections={sections} />;
}

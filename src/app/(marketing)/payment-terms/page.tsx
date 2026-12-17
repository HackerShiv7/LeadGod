import type { Metadata } from "next";
import { LegalPage, LEGAL_CONTACT_EMAIL, type LegalSection } from "@/components/marketing/legal";

export const metadata: Metadata = { title: "Payment Terms and Refund Policy" };

const sections: LegalSection[] = [
  { title: "Refund policy", body: [
    "Refunds are given only after the LeadGod team has reviewed your request. Please try the free demo before you pay.",
    "We will normally approve a refund when:",
    [
      "You were charged more than once for the same order.",
      "Money was debited but we could not add it to your balance.",
      "A fault on our side stopped you from using the Service and we could not fix it within a reasonable time.",
      "You ask within 7 days of a top-up and none of that money has been used.",
    ],
    "We will normally not approve a refund for:",
    [
      "Balance already used to send messages.",
      "Requests made more than 7 days after the top-up, except for duplicate charges, missing balance or a fault on our side.",
      "Fewer replies, leads or sales than you expected, or recipients who did not respond.",
      "An account suspended for breaking the Terms, or a ban or limit placed on your mailbox or WhatsApp number because of what you sent.",
    ],
  ] },
  { title: "How to ask for a refund", body: [
    `Write to ${LEGAL_CONTACT_EMAIL} from your account email with the order ID, the amount, the reason and any proof.`,
    "We aim to reply within 3 working days and to decide within 7 working days. We may ask for more details.",
    "An approved refund goes back to the original payment method, usually within 7 to 10 working days depending on your bank. Charges already used are deducted.",
  ] },
  { title: "How payment works", body: ["You add money to a prepaid balance through our payment gateway (UPI, card or net banking). Your card, UPI and bank details are entered on the gateway's page and are not stored by us.", "The minimum and maximum top-up are shown before you pay. Each email or WhatsApp message sent is charged from the balance at the price on your Balance page. Rehearsal (dry-run) sends are free. Prices may change for later messages."] },
  { title: "Balance", body: ["The balance is used to send messages on LeadGod. It cannot be transferred or exchanged for cash, except through a refund approved under the policy above.", "If a message fails to send and we had charged for it, the charge is put back into your balance."] },
  { title: "Money debited but balance not updated", body: [`Confirmation can take a few minutes. If your money was debited and your balance has not changed, write to ${LEGAL_CONTACT_EMAIL} with the order ID and proof of payment. Once the gateway confirms we received it, we add it to your balance.`] },
  { title: "Your legal rights", body: ["Nothing here takes away a right that the law gives you and that cannot be waived."] },
];

export default function PaymentTermsPage() {
  return <LegalPage title="Payment Terms and Refund Policy" sections={sections} />;
}

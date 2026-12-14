import type { Metadata } from "next";
import { LegalPage, LEGAL_CONTACT_EMAIL, type LegalSection } from "@/components/marketing/legal";

export const metadata: Metadata = { title: "Terms and Conditions" };

const sections: LegalSection[] = [
  { title: "Eligibility", body: ["You represent and warrant that you have the right, power and authority to agree to these Terms, to become a party to a legally binding agreement, and to perform your obligations under it."] },
  { title: "Definitions", body: [[
    "“Payment Instrument” includes a credit card, debit card, bank account, prepaid payment instrument, Unified Payments Interface (UPI), Immediate Payment Service (IMPS) or any other method of payment that banks and financial institutions develop, add or deploy from time to time.",
    "“Platform” means the website or platform where the Merchant offers its products or services and where a Transaction may be started.",
    "“Transaction” means the order or request a User places with the Merchant to buy the products or services listed on the Platform by paying the Transaction Amount.",
    "“Transaction Amount” means the amount a User pays in connection with a Transaction.",
    "“User” or “Users” means any person who uses the products or services offered on the Platform.",
    "“Website” means www.leadsgod.online or the related mobile application.",
  ]] },
  { title: "Merchant's rights", body: ["You agree that we may collect, store and share the information you provide in order to deliver the products or services you use on our Platform, and to contact you about them."] },
  { title: "Your responsibilities", body: ["You agree to give us true, complete and up-to-date information about yourself, as needed to complete Transactions. This includes, but is not limited to, personal details such as your name, email address, phone number, delivery address, age and gender (or any other information we reasonably need to fulfil the Transaction), as well as the accurate payment information the Transaction requires."] },
  { title: "Prohibited actions", body: [
    "You may not access or use the Platform for any purpose other than the one for which we make it available. The Platform may not be used in connection with any commercial endeavour except those we specifically endorse or approve. As a User of the Platform, you agree not to:",
    [
      "Systematically retrieve data or other content from the Platform to create or compile, directly or indirectly, a collection, compilation, database or directory without our written permission.",
      "Make any unauthorised use of the Platform, including collecting usernames or email addresses of users by electronic or other means to send unsolicited email, or creating user accounts by automated means or under false pretences.",
      "Circumvent, disable or otherwise interfere with security-related features of the Platform, including features that prevent or restrict the use or copying of any content or that enforce limits on the use of the Platform or its content.",
      "Trick, defraud or mislead us or other users, especially in any attempt to learn sensitive account information such as passwords.",
      "Make improper use of our support services or submit false reports of abuse or misconduct.",
      "Use the system in an automated way, such as scripts that send comments or messages, or any data-mining, robots or similar data gathering and extraction tools.",
      "Interfere with, disrupt or place an undue burden on the Platform or the networks or services connected to it.",
      "Impersonate another user or person, or use another user's username.",
      "Use any information obtained from the Platform to harass, abuse or harm another person.",
      "Use the Platform as part of any effort to compete with us, or use the Platform or its content for any revenue-generating endeavour or commercial enterprise.",
      "Decipher, decompile, disassemble or reverse engineer any of the software that makes up the Platform.",
      "Attempt to bypass any measure of the Platform designed to prevent or restrict access to it or to any part of it.",
      "Harass, annoy, intimidate or threaten any of our employees or agents who provide any part of the Platform to you.",
      "Copy or adapt the Platform's software, including but not limited to Flash, PHP, HTML, JavaScript or other code.",
      "Upload or transmit (or attempt to upload or transmit) viruses, Trojan horses or other material, including excessive use of capital letters and spamming (continuous posting of repetitive text), that interferes with any party's uninterrupted use and enjoyment of the Platform or that changes, impairs, disrupts, alters or interferes with the use, features, functions, operation or maintenance of the Platform.",
      "Disparage, tarnish or otherwise harm, in our opinion, us or the Platform.",
      "Use the Platform in a way that is inconsistent with any applicable law or regulation.",
    ],
  ] },
  { title: "Limitation of liability", body: [
    "If a User receives a defective product or a deficient service, or a product or service that does not match its description, the User's only recourse is to start the refund process, which is subject to the refund terms in this agreement. We expressly disclaim any liability to the User for any losses.",
    "The User shall indemnify and hold harmless the Merchant and its affiliates, agents and representatives from and against all claims, demands, causes of action, obligations, liabilities, losses, damages, injuries, costs and expenses incurred or sustained because of, or arising out of, any breach or alleged breach by the User of these Terms.",
  ] },
  { title: "Guidelines for reviews", body: [
    "We may provide areas on the Platform where you can leave reviews or ratings. When you post a review, you must follow these rules:",
    [
      "You should have first-hand experience of the person or entity you review.",
      "Your review must not contain offensive profanity, or abusive, racist, offensive or hateful language.",
      "Your review must not contain discriminatory references based on religion, race, gender, national origin, age, marital status, sexual orientation or disability.",
      "Your review must not refer to illegal activity.",
      "You must not be affiliated with a competitor if you post a negative review.",
      "You must not draw conclusions about the legality of anyone's conduct.",
      "You must not post any false or misleading statement.",
      "You must not organise a campaign that encourages others to post reviews, whether positive or negative.",
    ],
    "We may accept, reject or remove reviews at our sole discretion. We have no obligation to screen reviews or to delete reviews, even if someone considers them objectionable or inaccurate. Reviews are not endorsed by us and do not necessarily represent our opinions or the views of our affiliates or partners. We do not assume liability for any review or for any claim, liability or loss resulting from a review.",
    "By posting a review, you grant us a perpetual, non-exclusive, worldwide, royalty-free, fully paid, assignable and sublicensable right and licence to reproduce, modify, translate, transmit by any means, display, perform and distribute all content relating to reviews.",
  ] },
  { title: "Governing law and dispute resolution", body: [
    "These Terms, their subject matter and their formation are governed by the laws of India. You and we both agree that the courts of India have exclusive jurisdiction over any dispute.",
    "Any dispute or claim arising out of or in connection with these Terms, or their breach, termination or invalidity (a “Dispute”), shall be referred to and finally resolved by arbitration in Bengaluru under the Arbitration and Conciliation Act, 1996, as in force from time to time, which is deemed to be incorporated by reference into this clause.",
    "Within 30 (thirty) days of a notice of Dispute, the parties shall agree on a sole arbitrator. If they do not agree within those 30 days, the sole arbitrator shall be appointed under the Arbitration and Conciliation Act, 1996. The seat of arbitration shall be India and the proceedings shall be in English.",
    "The parties shall keep the arbitration confidential and shall not disclose to anyone, other than those needed for the proceedings, any information, transcript or award, unless the law requires it. The arbitrator's decision is final and binding on all parties.",
    "Agreeing to arbitration does not stop either party from seeking suitable injunctive relief in appropriate circumstances from the courts in Bengaluru. The arbitrators decide how the cost of arbitration is borne. Until then, each party bears its own costs, which are reimbursed as the arbitral award directs.",
  ] },
  { title: "Grievance redressal", body: [`If you have a question or complaint about any product or service on our Platform, or about a Transaction (including a double debit of the Transaction Amount, a fraudulent or unauthorised Transaction, or a refund request), write to us at ${LEGAL_CONTACT_EMAIL}.`] },
  { title: "Disclaimer", body: [
    "When you start a Transaction, you enter into a legally binding and enforceable contract with us to buy the products or services and you agree to pay the listed price from legitimate and legal sources of funds, using the accepted Payment Instruments. You shall give accurate payment details to the secure payment system when you buy on the Platform.",
    "The information you provide may be used or shared with a third party where needed for fraud checks, or where the law, a regulation or a court order requires it. We expressly disclaim all liability that may arise from unauthorised use of a User's Payment Instrument.",
    "All payments you make are at your own risk and volition. We are not liable for any loss or damage to you arising directly or indirectly from the decline of authorisation for any Transaction, or from malfunctions, errors or unscrupulous activity.",
    "If you receive a user identification code, order ID, password or any other piece of information as part of our security procedures, you must treat it as confidential and must not disclose it to any third party.",
    "The content on our Platform is provided for general information only. It is not advice from us in any form and should not be relied on. Where our Platform links to other websites and resources provided by third parties, the links are for your information only. They are not an approval by us of the linked websites or of the information you may get from them.",
    "The Platform includes information and material uploaded by other Users. You understand that we have not verified or approved that material. The views other Users express on our Platform do not represent our views or values.",
    "We do not guarantee that our Platform will be secure or free from bugs or viruses. You are responsible for configuring your information technology, computer programs and platform to access ours, and you must use your own virus protection software.",
  ] },
];

export default function TermsPage() {
  return (
    <LegalPage
      title="Terms and Conditions"
      intro={[
        "By accessing this website, you agree to be bound by these Terms and Conditions (the “Terms”), a legally binding agreement between us (the “Merchant”, “us”, “we” or “our”) and the User (“you” or “your”). Please read these Terms carefully before you access or use the Website. If you do not agree to the Terms, you may not access the Platform.",
        "We may update these Terms by posting the changes on the Platform. Please check them from time to time for changes that may affect you. If a change is not acceptable to you, please stop using the Platform at that point.",
      ]}
      sections={sections}
    />
  );
}

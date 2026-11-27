import { Slides, type Slide } from "@/components/jhuri/slides";

export const metadata = { title: "Pitch deck" };

const SLIDES: Slide[] = [
  { kicker: "Jhuri · ঝুড়ি", title: "Social commerce operations for Bangladesh's home-based sellers", body: ["Facebook, Messenger and WhatsApp orders → paid, shipped, tracked."] },
  { kicker: "Problem", title: "F-commerce runs on chat, and chat loses orders", body: ["Orders hide in comments and DMs; prices are asked again and again.", "Mobile-wallet payments are verified by eye; couriers are booked by retyping.", "Fake COD orders and returns eat thin margins."] },
  { kicker: "Customer", title: "Home-based sellers, mostly women, selling from a phone", body: ["Sarees, three-pieces, food, crafts — 1 to 3 people per shop.", "Low tech confidence; Bangla first; every minute counts."] },
  { kicker: "Market", title: "Large, informal, mobile-first", stats: [
    { value: "Hundreds of thousands", label: "Facebook-based sellers in Bangladesh", note: "estimate — industry commentary; to be verified" },
    { value: "Tens of millions", label: "Mobile financial service accounts", note: "estimate — check latest Bangladesh Bank MFS data" },
    { value: "Growing", label: "Courier & COD parcel volume", note: "estimate — no audited figure used" },
  ], footnote: "All market figures on this slide are estimates and are labelled as such; none are presented as sourced statistics." },
  { kicker: "Product", title: "AI for language, rules for money", body: ["Chat → checked order in one tap.", "TrxID/screenshot → automatic exact match; everything else to Approvals.", "Courier suggestion with reasons; live selling; resellers; Post Studio."] },
  { kicker: "Why now", title: "Cheap, capable multilingual models — used carefully", body: ["Free and low-cost LLMs read Banglish well enough to extract orders.", "A router pools keys across Gemini, Groq and OpenRouter with fallbacks to rules.", "PII is stripped before any model call."] },
  { kicker: "Business model", title: "Freemium subscription + payment-matching volume", body: ["Free: 30 orders/month. Paid tiers by order volume (pricing to be validated).", "Optional per-parcel margin via courier partnerships (to be negotiated)."] },
  { kicker: "Go-to-market", title: "Where sellers already learn", body: ["Facebook seller groups and women-entrepreneur networks.", "Courier and wallet partner referrals.", "Reseller feature turns every shop into a channel."] },
  { kicker: "Traction (prototype)", title: "Working end-to-end demo", body: ["Full flow with real LLM calls, fallbacks and an audit trail.", "Channels and payments run on a rules-faithful simulator; live APIs are swap-in.", "Next: 10-seller pilot in Mirpur and Chattogram (planned, not started)."] },
  { kicker: "Ask", title: "Pilot partners and a first courier/wallet integration", body: ["Sellers willing to run Jhuri for one month.", "API access from one courier and one MFS provider.", "Advisors on Bangladesh data-protection compliance."] },
];

export default function PitchDeck() {
  return <Slides slides={SLIDES} name="Pitch deck" />;
}

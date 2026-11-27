import { Slides, type Slide } from "@/components/jhuri/slides";

export const metadata = { title: "Presentation" };

const SLIDES: Slide[] = [
  { kicker: "Jhuri · ঝুড়ি", title: "Your shop's AI helper for Facebook and WhatsApp selling", body: ["Every chat becomes an order that is paid, packed, shipped and tracked.", "AI handles language. Code handles money and stock. The seller stays in control."] },
  { kicker: "Meet Rina", title: "A saree seller in Mirpur, running her shop from one phone", body: ["Orders arrive as comments: “PP”, “dam koto apu?”, “SR-12 lal ta 1ta nibo”.", "bKash TrxIDs checked by hand. Addresses retyped into courier panels.", "Fake COD orders mean returns; every post is written from scratch."] },
  { kicker: "Step 1", title: "The chat becomes a checked order", body: ["One structured AI call reads Bangla, English and Banglish — after phones and TrxIDs are swapped for tokens.", "Code checks the product code, stock, phone and district. Confidence comes from those checks, not from the model.", "One tap: draft order, stock held, private order link sent inside the 24-hour window."] },
  { kicker: "Step 2", title: "Payment is matched, not guessed", body: ["The customer types a TrxID or uploads a bKash/Nagad screenshot; Gemini reads it.", "Exact TrxID + amount confirms automatically. A short payment or a reused TrxID goes to Approvals.", "If AI is down, the customer is simply asked to type the TrxID."] },
  { kicker: "Step 3", title: "Courier booked, customer kept informed", body: ["Pathao, Steadfast or RedX suggested by zone, fee and the shop's own delivery rate — with the reason shown.", "Tracking reaches the customer automatically; the thank-you goes out only with consent.", "Unpaid after 24h: reminder (WhatsApp template outside the window). After 48h: stock released."] },
  { kicker: "Beyond the order", title: "Posts, live selling and resellers", body: ["Post Studio drafts captions in the shop's own voice, labelled as AI drafts until she edits them.", "Live selling: comments with a code hold stock for 15 minutes; confirmed claims become orders.", "Resellers sell shared products at their own price; payouts need the owner's approval."] },
  { kicker: "Trust", title: "Built so a judge — or a regulator — can check it", body: ["Row-level security on every table, tested across two shops.", "Append-only audit log and AI decision log, exportable as CSV.", "Transparent, fairness-tested risk score that advises and never blocks."] },
  { kicker: "Try it", title: "Run the whole flow in two minutes", body: ["/demo-user — the customer's WhatsApp on the left, Rina's app on the right.", "Flip “AI providers off”: the demo still completes on rules.", "/architecture, /security and /audit show how it works under the hood."] },
];

export default function Presentation() {
  return <Slides slides={SLIDES} name="Product walkthrough" />;
}

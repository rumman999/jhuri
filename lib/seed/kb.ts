// Knowledge-base documents. Global docs (shop = null) and per-shop docs.
// Each paragraph (blank-line separated) becomes one chunk; embeddings are precomputed into
// supabase/seed/embeddings.json by scripts/embed-kb.ts.

export interface KbDoc {
  shop: "global" | "rina" | "ammu";
  slug: string;
  title: string;
  body: string;
}

export const KB_DOCS: KbDoc[] = [
  {
    shop: "global",
    slug: "courier-zones",
    title: "Courier zones and delivery fees",
    body: `Jhuri groups delivery into three zones: inside Dhaka (Dhaka city areas such as Mirpur, Uttara, Dhanmondi), sub-Dhaka (Savar, Ashulia, Keraniganj, Gazipur, Narayanganj, Tongi) and outside Dhaka (all other districts).

Default delivery fees in Jhuri are ৳70 inside Dhaka, ৳100 sub-Dhaka and ৳130 outside Dhaka. These are editable shop settings, not courier rate cards; check your courier's current rates before changing them.

Typical delivery time is 1–2 days inside Dhaka and 2–4 days outside Dhaka. Remote upazilas can take longer.

Jhuri supports Pathao, Steadfast and RedX through a simulated adapter. Jhuri suggests a courier per order based on zone, fee and that courier's past delivery rate for your shop.

ঢাকার ভেতরে ডেলিভারি চার্জ ৭০ টাকা, ঢাকার আশেপাশে ১০০ টাকা, ঢাকার বাইরে ১৩০ টাকা (দোকানের সেটিংস অনুযায়ী পরিবর্তনযোগ্য)।`,
  },
  {
    shop: "global",
    slug: "bkash-payment-steps",
    title: "How customers pay with bKash",
    body: `To pay with bKash Send Money: open the bKash app, tap Send Money, enter the shop's bKash number, enter the exact amount shown on the order link, add the order number as reference if possible, and confirm with your PIN.

After paying, the customer opens their private Jhuri order link and either types the Transaction ID (TrxID, 8–12 letters and numbers, for example CK72HZ9QW4) or uploads a screenshot of the success screen.

Jhuri matches the TrxID and amount against the shop's received bKash transactions. An exact match confirms the order automatically. A different amount or a TrxID that was already used goes to the seller for approval.

বিকাশে পেমেন্ট: বিকাশ অ্যাপ খুলে Send Money করুন, দোকানের নম্বরে সঠিক টাকা পাঠান, তারপর অর্ডার লিংকে TrxID লিখুন বা স্ক্রিনশট দিন।`,
  },
  {
    shop: "global",
    slug: "nagad-payment-steps",
    title: "How customers pay with Nagad",
    body: `To pay with Nagad: open the Nagad app, choose Send Money, enter the shop's Nagad number and the exact amount, then confirm with your PIN.

Nagad also shows a Transaction ID on the success screen. Type it on the order link or upload the screenshot. Matching works the same way as bKash.

নগদে পেমেন্ট করে ট্রানজেকশন আইডি অর্ডার লিংকে দিন।`,
  },
  {
    shop: "global",
    slug: "cod-practice",
    title: "Cash on delivery (COD) practice",
    body: `Cash on delivery means the customer pays the courier when the parcel arrives. The courier later settles the collected amount to the shop, minus its charges.

Many home-based shops ask for a delivery-fee advance (COD advance) for orders outside Dhaka, to reduce fake orders and return costs. Jhuri supports prepaid, COD and COD-with-advance.

Jhuri shows a risk score for COD orders. The score is advice only: it never blocks an order. It is computed from the shop's return rate, unreachable-phone history, address completeness and first-order COD value. Names and districts are never used.`,
  },
  {
    shop: "global",
    slug: "return-policy-basics",
    title: "Returns and exchanges",
    body: `A clear return policy reduces disputes. A common practice is exchange within 3 days if the product is damaged or different from the photo, with the customer keeping the product unused and the tag attached.

When a parcel is returned by the courier, Jhuri marks the order as returned, puts the units back in stock and increases the customer's returns count.

Refunds always need the seller's approval in Jhuri.`,
  },
  {
    shop: "global",
    slug: "meta-messaging-rules",
    title: "Messenger and WhatsApp messaging windows",
    body: `Messenger: a page can send free-form replies within 24 hours of the customer's last message. Outside that window Jhuri blocks the message instead of using message tags, so you never break the platform's rules by accident.

WhatsApp Business: free-form replies are allowed within the 24-hour customer service window. Outside it, only pre-approved message templates can be sent. Jhuri switches to a template automatically for reminders.

Platform policies change; check Meta's current documentation before relying on any specific rule (to be verified for production use).`,
  },
  {
    shop: "global",
    slug: "data-and-privacy",
    title: "Customer data and privacy",
    body: `Jhuri stores only what an order needs: name, phone, address and order history. Marketing messages are only sent to customers who gave consent.

Customers can export or delete their data from their order link after an OTP check. Deletion anonymises past orders so the shop's accounts stay correct.

Bangladesh data protection law is evolving; any reference to a specific act or section must be verified before production use (to be verified).`,
  },
  {
    shop: "rina",
    slug: "rina-policy",
    title: "Rina's Saree Ghor — shop policy",
    body: `Rina's Saree Ghor sells sarees, three-pieces and kurtis from Mirpur, Dhaka. All prices include VAT. Colours can look slightly different on screens.

Payment: inside Dhaka, cash on delivery is fine. Outside Dhaka, please pay the delivery fee in advance by bKash or Nagad, or pay the full amount.

Exchange: if a saree has a defect, message us within 3 days of delivery with a photo and we will exchange it. We do not exchange for change of mind.

রিনা'স শাড়ি ঘর: ঢাকার বাইরে ডেলিভারি চার্জ অগ্রিম দিতে হবে। ত্রুটি থাকলে ৩ দিনের মধ্যে ছবি দিয়ে জানান, বদলে দেব।`,
  },
  {
    shop: "rina",
    slug: "rina-faq",
    title: "Rina's Saree Ghor — FAQ",
    body: `Do the sarees come with a blouse piece? Jamdani-style and half silk sarees come with an unstitched blouse piece. Cotton tant sarees do not.

How do I wash a cotton saree? Hand wash in cold water the first time and dry in shade.

When will I get my parcel? Inside Dhaka usually 1–2 days after confirmation, outside Dhaka 2–4 days.

শাড়ির সাথে কি ব্লাউজ পিস আছে? জামদানি ও হাফ সিল্ক শাড়ির সাথে আছে।`,
  },
  {
    shop: "ammu",
    slug: "ammu-faq",
    title: "Ammu's Kitchen — FAQ",
    body: `Ammu's Kitchen makes pitha and pickles at home in Chattogram. Pitha is made to order and delivered within Chattogram city only; pickles ship nationwide.

Pickles keep for 6 months in a cool, dry place. Always use a dry spoon.

Pitha orders need one day's notice and full advance payment by bKash or Nagad.

আচার সারা দেশে পাঠাই, পিঠা শুধু চট্টগ্রাম শহরে। পিঠার জন্য একদিন আগে অর্ডার ও অগ্রিম পেমেন্ট লাগবে।`,
  },
];

export function chunkDoc(body: string): string[] {
  return body
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter((p) => p.length > 0);
}

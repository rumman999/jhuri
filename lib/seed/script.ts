// Client-safe: no secrets here.
/** The scripted demo (Section 6). */
export const DEMO_SCRIPT = {
  message: "apu SR-12 lal ta 1ta nibo. Rahima, 01৭১২৩৪৫৬৭৮, house 12 road 5 Mirpur 10 Dhaka",
  customerHandle: "Rahima Khatun",
  screenshot: "/demo/bkash-paid-1920.png",
  trxId: "CK72HZ9QW4",
  amount: 1920,
  senderPhone: "+8801712345678",
  // second scripted case: amount mismatch → approvals
  mismatch: {
    screenshot: "/demo/bkash-paid-1500.png",
    trxId: "DM48PQ2XT7",
    paid: 1500,
    senderPhone: "+8801919876543",
    customerName: "Sumaiya Rahman",
  },
};

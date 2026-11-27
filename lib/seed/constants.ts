// Stable identifiers for the seeded demo tenants. Demo credentials are public by design.
export const DEMO_PASSWORD = process.env.DEMO_PASSWORD || "jhuri-demo-2026";

export const SHOP_RINA = "11111111-1111-4111-8111-111111111111";
export const SHOP_AMMU = "22222222-2222-4222-8222-222222222222";

export const DEMO_USERS = {
  rina: { id: "a0000000-0000-4000-8000-000000000001", email: "rina@demo.jhuri.app", name: "Rina Akter", phone: "+8801711000321" },
  staff: { id: "a0000000-0000-4000-8000-000000000002", email: "staff@demo.jhuri.app", name: "Shila Barua", phone: "+8801811000222" },
  reseller: { id: "a0000000-0000-4000-8000-000000000003", email: "reseller@demo.jhuri.app", name: "Tania Ahmed", phone: "+8801911000333" },
  reseller2: { id: "a0000000-0000-4000-8000-000000000004", email: "reseller2@demo.jhuri.app", name: "Mitu Das", phone: "+8801611000444" },
  ammu: { id: "a0000000-0000-4000-8000-000000000005", email: "ammu@demo.jhuri.app", name: "Kulsum Ara", phone: "+8801511000555" },
  reseller3: { id: "a0000000-0000-4000-8000-000000000006", email: "reseller3@demo.jhuri.app", name: "Joya Pal", phone: "+8801311000666" },
  admin: { id: "a0000000-0000-4000-8000-000000000009", email: "admin@demo.jhuri.app", name: "Platform Admin", phone: null },
} as const;

export { DEMO_SCRIPT } from "./script";

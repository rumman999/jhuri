import { AppShell } from "@/components/jhuri/app-shell";
import { requireSeller } from "@/lib/context";

export const dynamic = "force-dynamic";

export default async function SellerLayout({ children }: { children: React.ReactNode }) {
  const ctx = await requireSeller();
  return <AppShell ctx={ctx}>{children}</AppShell>;
}

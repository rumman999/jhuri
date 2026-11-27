import { Logo } from "@/components/jhuri/brand";
import { LoginForm } from "./login-form";

export const metadata = { title: "Sign in" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; error?: string }> }) {
  const sp = await searchParams;
  const next = sp.next?.startsWith("/") && !sp.next.startsWith("//") ? sp.next : "/app";
  return (
    <main id="main" className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center gap-6 px-4 py-10">
      <Logo />
      <div className="receipt space-y-4 p-5">
        <h1 className="text-xl font-semibold">Sign in to your shop</h1>
        {sp.error === "no_shop" && <p className="rounded-md bg-st-amber-bg p-2 text-sm text-st-amber">This account is not a member of any shop yet.</p>}
        <LoginForm next={next} />
      </div>
      <div className="receipt space-y-3 p-5">
        <h2 className="font-semibold">Just looking?</h2>
        <p className="text-sm text-muted-foreground">Open a seeded demo account. Demo shops reset every day and never contain real customer data.</p>
        <LoginForm next={next} demoOnly />
      </div>
    </main>
  );
}

import Link from "next/link";
import { Logo } from "./brand";

export const PUBLIC_ROUTES: Array<[string, string]> = [
  ["/demo-user", "Live demo"],
  ["/app", "Seller app"],
  ["/demo-admin", "Demo admin"],
  ["/admin", "Admin console"],
  ["/audit", "Audit log"],
  ["/architecture", "Architecture"],
  ["/data", "Data"],
  ["/security", "Security"],
  ["/presentation", "Presentation"],
  ["/pitchdeck", "Pitch deck"],
  ["/docs", "Docs"],
  ["/prompt", "Prompt"],
];

export function PublicHeader() {
  return (
    <header className="border-b border-border bg-paper">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3">
        <Logo />
        <nav aria-label="Site" className="flex flex-wrap gap-1 text-sm">
          {PUBLIC_ROUTES.filter(([h]) => ["/demo-user", "/architecture", "/security", "/docs", "/admin"].includes(h)).map(([href, label]) => (
            <Link key={href} href={href} className="rounded-md px-2.5 py-2 hover:bg-muted">{label}</Link>
          ))}
        </nav>
      </div>
    </header>
  );
}

export function PublicFooter() {
  return (
    <footer className="mt-16 border-t border-border bg-white">
      <div className="mx-auto grid max-w-6xl gap-6 px-4 py-8 sm:grid-cols-[1fr_2fr]">
        <div className="space-y-2 text-sm text-muted-foreground">
          <Logo />
          <p>AI helper for Bangladeshi home-based sellers on Facebook and WhatsApp. Channel and payment integrations run on a simulator; live APIs are swap-in.</p>
        </div>
        <nav aria-label="All pages" className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm sm:grid-cols-4">
          {PUBLIC_ROUTES.map(([href, label]) => (
            <Link key={href} href={href} className="py-1.5 hover:underline">{label}</Link>
          ))}
        </nav>
      </div>
    </footer>
  );
}

export function PublicPage({ title, intro, children, wide }: { title: string; intro?: React.ReactNode; children: React.ReactNode; wide?: boolean }) {
  return (
    <div lang="en" className="flex min-h-dvh flex-col">
      <PublicHeader />
      <main id="main" className={`mx-auto w-full flex-1 px-4 py-8 ${wide ? "max-w-6xl" : "max-w-4xl"}`}>
        <h1 className="text-3xl font-semibold">{title}</h1>
        {intro && <div className="mt-2 max-w-3xl text-muted-foreground">{intro}</div>}
        <div className="mt-6 space-y-6">{children}</div>
      </main>
      <PublicFooter />
    </div>
  );
}

export function Section({ title, children, id }: { title: string; children: React.ReactNode; id?: string }) {
  return (
    <section id={id} className="receipt p-5">
      <h2 className="mb-3 text-xl font-semibold">{title}</h2>
      <div className="space-y-3 [&_li]:ml-5 [&_ol]:list-decimal [&_ul]:list-disc">{children}</div>
    </section>
  );
}

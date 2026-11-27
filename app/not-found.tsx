import Link from "next/link";
import { EmptyState } from "@/components/jhuri/brand";

export default function NotFound() {
  return (
    <main id="main" className="mx-auto flex min-h-dvh max-w-md flex-col justify-center px-4">
      <EmptyState text="We could not find that page or order link." action={<Link href="/" className="inline-flex min-h-11 items-center rounded-lg bg-brand px-4 font-medium text-white">Go to Jhuri home</Link>} />
    </main>
  );
}

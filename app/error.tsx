"use client";

import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/jhuri/brand";

export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return (
    <main id="main" className="mx-auto flex min-h-[60dvh] max-w-md flex-col justify-center px-4">
      <EmptyState text="Something went wrong while loading this page." action={<Button onClick={reset}>Try again</Button>} />
    </main>
  );
}

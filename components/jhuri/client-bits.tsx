"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Copy, Languages } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";

export function LangToggle({ className }: { className?: string }) {
  const locale = useLocale();
  const t = useTranslations("common");
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <Button
      variant="outline"
      size="sm"
      className={className}
      disabled={pending}
      aria-label="Switch language"
      onClick={() => {
        document.cookie = `NEXT_LOCALE=${locale === "bn" ? "en" : "bn"}; path=/; max-age=31536000; samesite=lax`;
        start(() => router.refresh());
      }}
    >
      <Languages aria-hidden />
      <span lang={locale === "bn" ? "en" : "bn"}>{t("language")}</span>
    </Button>
  );
}

export function CopyButton({ text, label }: { text: string; label: string }) {
  const t = useTranslations("common");
  return (
    <Button
      variant="outline"
      size="sm"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          toast.success(t("copied"));
        } catch {
          toast.error(t("error"));
        }
      }}
    >
      <Copy aria-hidden /> {label}
    </Button>
  );
}

export function PrintButton({ label }: { label: string }) {
  return (
    <Button className="no-print" onClick={() => window.print()}>
      {label}
    </Button>
  );
}

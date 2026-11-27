import { cookies } from "next/headers";
import { getRequestConfig } from "next-intl/server";

export const LOCALES = ["bn", "en"] as const;
export type Locale = (typeof LOCALES)[number];

// Cookie-based locale, no URL prefix. Bangla is the default for the seller app.
export default getRequestConfig(async () => {
  const c = (await cookies()).get("NEXT_LOCALE")?.value;
  const locale: Locale = c === "en" ? "en" : "bn";
  return {
    locale,
    timeZone: "Asia/Dhaka",
    messages: (await import(`../messages/${locale}.json`)).default,
  };
});

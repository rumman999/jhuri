import { expect, test } from "@playwright/test";

const SHOTS = process.env.E2E_SHOTS;

/** Section 6, end to end through the UI. Set AI_OFF=1 to run with all LLM providers disabled. */
test("demo script end to end", async ({ page }) => {
  await page.goto("/demo-user");
  const next = page.getByRole("button", { name: /Run next step|পরের ধাপ চালান/ });
  await expect(next).toBeEnabled({ timeout: 60_000 });
  if (process.env.AI_OFF === "1") {
    await page.getByRole("switch").click();
    await expect(page.getByRole("switch")).toBeChecked();
  }

  // 1 customer message
  await next.click();
  await expect(page.getByText("SR-12 lal ta 1ta nibo").first()).toBeVisible();
  // 2a extraction with checks
  await next.click();
  await expect(page.getByText(/Order details found|অর্ডারের তথ্য পাওয়া গেছে/)).toBeVisible({ timeout: 60_000 });
  await expect(page.getByText("+8801712345678")).toBeVisible();
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/demo-extraction.png`, fullPage: true });
  // 2b create order → link appears in the customer's chat
  await next.click();
  await expect(page.getByRole("button", { name: "Open order link" })).toBeVisible({ timeout: 30_000 });
  // 3 → 4 customer pays with the seeded screenshot
  await expect(next).toContainText(/Customer pays|কাস্টমারের পেমেন্ট/, { timeout: 30_000 });
  await next.click();
  await expect(page.getByText(/Payment received|পেমেন্ট পেয়েছি/).first()).toBeVisible({ timeout: 60_000 });
  // 5 book courier
  await expect(next).toContainText(/Book courier|কুরিয়ার বুক/, { timeout: 30_000 });
  await next.click();
  await expect(page.getByText(/tracking (SF|PT|RX)\d{7}/).first()).toBeVisible({ timeout: 30_000 });
  // 6 fast-forward → delivered + thank-you
  await next.click();
  await expect(page.getByText(/Thank-you sent/)).toBeVisible({ timeout: 30_000 });
  // 7 post
  await next.click();
  await expect(page.getByText(/SR-12/).last()).toBeVisible();
  await expect(page.getByRole("button", { name: "Done" })).toBeVisible({ timeout: 60_000 });
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/demo-done.png`, fullPage: true });

  // case 2: mismatch → approvals
  await page.getByRole("button", { name: /mismatch case|টাকা না মেলার/ }).click();
  await expect(page.getByText(/Result: mismatch/)).toBeVisible({ timeout: 60_000 });
});

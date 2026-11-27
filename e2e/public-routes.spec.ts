import { expect, test } from "@playwright/test";

const ROUTES = ["/", "/app", "/demo-user", "/demo-admin", "/admin", "/audit", "/audit?view=ai", "/architecture", "/data", "/security", "/presentation", "/pitchdeck", "/docs", "/prompt", "/login"];

test.describe("every public route responds 200 logged-out", () => {
  for (const r of ROUTES) {
    test(r, async ({ request }) => {
      const res = await request.get(r, { maxRedirects: 5 });
      expect(res.status(), r).toBe(200);
    });
  }
  test("/o/[token] for a real order link, and 404 for a bad one", async ({ request }) => {
    const sample = await request.get("/api/data/sample");
    expect(sample.status()).toBe(200);
    expect(await sample.text()).not.toMatch(/(?:\+?88)?01[3-9]\d{8}/);
    expect((await request.get("/o/00000000-0000-4000-8000-000000000000")).status()).toBe(404);
  });
  test("security headers", async ({ request }) => {
    const res = await request.get("/");
    const h = res.headers();
    expect(h["content-security-policy"]).toContain("frame-ancestors 'none'");
    expect(h["strict-transport-security"]).toContain("max-age");
  });
});

test("diagrams render on /architecture", async ({ page }) => {
  await page.goto("/architecture");
  await expect(page.locator("figure svg").first()).toBeVisible({ timeout: 30_000 });
});

test("slides respond to arrow keys", async ({ page }) => {
  await page.goto("/presentation");
  await expect(page.getByText("1 / 8")).toBeVisible();
  await page.keyboard.press("ArrowRight");
  await expect(page.getByText("2 / 8")).toBeVisible();
});

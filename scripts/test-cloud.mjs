/** Exercise a separate production build. Only simulated Auth and PostgREST. */
import { build, preview } from "vite";
import { chromium, expect } from "@playwright/test";
const dir = ".local/cloud-check";
const url = "https://fixture.supabase.co";
process.env.EXILE_PAGES = "1";
process.env.VITE_SUPABASE_URL = url;
process.env.VITE_SUPABASE_PUBLISHABLE_KEY = "sb_publishable_test";
await build({ build: { outDir: dir, emptyOutDir: true }, logLevel: "warn" });
const server = await preview({
  build: { outDir: dir },
  preview: { port: 7350, host: "127.0.0.1", strictPort: true },
});
const browser = await chromium.launch();
try {
  const page = await browser.newPage({ serviceWorkers: "block" });
  let reads = 0;
  const owner = "11111111-1111-1111-1111-111111111111";
  const events = [
    {
      seq: 1,
      id: crypto.randomUUID(),
      kind: "currency",
      version: 1,
      at: new Date().toISOString(),
      subject: JSON.stringify(["Standard", "Private Orb"]),
      source: "web",
      data: {
        name: "Private Orb",
        league: "Standard",
        amount: 34,
        reason: "test",
      },
    },
  ];
  await page.route(url + "/**", async (route) => {
    const r = route.request(),
      path = new URL(r.url()).pathname;
    const headers = {
      "access-control-allow-origin": "*",
      "access-control-allow-methods": "POST, GET, OPTIONS",
      "access-control-allow-headers": "*",
      "content-type": "application/json",
    };
    const send = (body, status = 200) =>
      route.fulfill({ status, headers, body: JSON.stringify(body) });
    if (r.method() === "OPTIONS") return send({});
    if (path === "/auth/v1/token")
      return send({
        access_token: "test-session",
        refresh_token: "fixture",
        expires_in: 3600,
        token_type: "bearer",
        user: { id: owner, email: "owner@example.test" },
      });
    if (r.headers().authorization !== "Bearer test-session")
      return send({}, 403);
    if (path === "/auth/v1/logout") return send({});
    if (path === "/rest/v1/exile_owner") return send({ user_id: owner });
    if (path === "/rest/v1/events") {
      reads++;
      if (r.method() === "POST") {
        events.push({ ...r.postDataJSON(), seq: 2 });
        return send(null, 201);
      }
      return send(
        events.filter(
          (e) =>
            e.seq > Number(new URL(r.url()).searchParams.get("seq").slice(3)),
        ),
      );
    }
    return send({}, 404);
  });
  await page.goto("http://127.0.0.1:7350/");
  await expect(page.getByText("Sign in")).toBeVisible();
  expect(reads).toBe(0);
  await page.getByLabel("Email").fill("owner@example.test");
  await page.getByLabel("Password").fill("demo-only");
  await page.getByText("Sign in").click();
  await page
    .locator(".money")
    .getByText("Private Orb")
    .click({ timeout: 5000 });
  await page.getByRole("spinbutton").fill("123");
  await page.getByLabel("Reason").fill("trade");
  await page.getByText("Save balance").click();
  await expect(page.locator(".money")).toContainText("123");
  expect(events[1].version).toBe(2);
  await page.getByLabel("Settings").click();
  await page.getByText("Sign out").click();
  await expect(page.getByText("Sign in")).toBeVisible();
  await expect(page.getByText("Private Orb")).toHaveCount(0);
  await page.reload();
  await expect(page.getByText("Sign in")).toBeVisible();
  console.log(
    "Cloud bundle passed simulated sign-in, gated reads, write and sign-out",
  );
} finally {
  await browser.close();
  await server.close();
}

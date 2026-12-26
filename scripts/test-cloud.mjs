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
  const insecure = await browser.newPage({ serviceWorkers: "block" });
  await insecure.route("http://exile.test/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    await route.fulfill({
      response: await insecure.request.get("http://127.0.0.1:7350" + path),
    });
  });
  await insecure.goto("http://exile.test/");
  await expect(insecure.getByText(/Sign-in requires HTTPS/)).toBeVisible();
  await expect(insecure.locator("input")).toHaveCount(0);
  // Fonts and the favicon can still be in flight when the HTTPS guard renders.
  // Finish the mocked requests before disposing their response bodies.
  await insecure.unrouteAll({ behavior: "wait" });
  await insecure.close();
  const page = await browser.newPage({ serviceWorkers: "block" });
  let reads = 0;
  let simulation;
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
      "access-control-allow-methods": "POST, GET, OPTIONS, PATCH, DELETE",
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
    if (path === "/rest/v1/architect_jobs") {
      if (r.method() === "POST") {
        simulation = {
          ...r.postDataJSON(),
          id: crypto.randomUUID(),
          created_at: new Date().toISOString(),
          status: "queued",
          attempt: 0,
        };
        return send({ id: simulation.id }, 201);
      }
      if (r.method() === "PATCH") {
        simulation.status = r.postDataJSON().status;
        return send([{ id: simulation.id }]);
      }
      if (r.method() === "GET") {
        const filters = new URL(r.url()).searchParams;
        if (
          filters.get("league") !== "eq.Standard" ||
          filters.get("character_id") !== "eq.test-caster" ||
          filters.get("select").includes("archive")
        )
          return send({}, 403);
        return send(simulation ? [simulation] : []);
      }
    }
    if (path === "/rest/v1/events") {
      reads++;
      if (r.method() === "POST") {
        events.push({ ...r.postDataJSON(), seq: events.length + 1 });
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
  for (const width of [360, 412, 1366, 7680]) {
    await page.setViewportSize({ width, height: 900 });
    expect(
      await page.evaluate(
        () =>
          document.documentElement.scrollWidth <= innerWidth &&
          [...document.querySelectorAll(".gate .panel, .gate form")].every(
            (el) => el.scrollWidth <= el.clientWidth + 1,
          ),
      ),
    ).toBeTruthy();
  }
  await page.setViewportSize({ width: 1366, height: 768 });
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
  const snapshot = crypto.randomUUID();
  events.push({
    seq: events.length + 1,
    id: snapshot,
    subject: "sample-import",
    kind: "snapshot",
    version: 1,
    at: new Date().toISOString(),
    source: "pob",
    data: {
      base: "Sorceress",
      nodes: {},
      raw: {
        character: {
          id: "test-caster",
          name: "Caster",
          class: "Sorceress",
          league: "Standard",
          level: 12,
          metadata: { version: "1.0.0" },
          equipment: [],
          skills: [],
          jewels: [],
          passives: { hashes: [4] },
        },
      },
    },
  });
  await page.getByLabel("Email").fill("owner@example.test");
  await page.getByLabel("Password").fill("demo-only");
  await page.getByText("Sign in").click();
  await page.locator("nav").getByText("Characters").click();
  await page.locator(".heroRow").first().click();
  await page.getByRole("button", { name: "Passives", exact: true }).click();
  const search = page.getByRole("searchbox");
  await search.fill("#11578");
  await search.press("Enter");
  await page.locator(".map-layout canvas").click();
  await expect(page.locator(".map-actions")).toContainText("1 manual change");
  expect(events.at(-1)).toMatchObject({
    kind: "note",
    subject: "test-caster",
    version: 1,
    data: { passiveTracker: { snapshot, toggled: [11578] } },
  });
  await page.getByRole("button", { name: "Reset to import" }).click();
  await expect(page.locator(".map-actions")).toContainText("As imported");
  expect(events.at(-1)).toMatchObject({
    version: 2,
    data: { passiveTracker: null },
  });
  await page.locator("nav").getByText("Architect").click();
  await page.getByRole("button", { name: "Generate", exact: true }).click();
  await page.getByText("Simulate at 85", { exact: true }).click();
  await expect(page.locator(".sim-state")).toHaveText("queued");
  expect(simulation.spec).toMatchObject({
    version: 1,
    base: "Sorceress",
    points: 108,
    ascPoints: 0,
  });
  expect(simulation.spec).not.toHaveProperty("carry");
  await page.getByText("Cancel simulation").click();
  await expect(page.locator(".sim-state")).toHaveText("cancelled");
  await page.getByLabel("Settings").click({ timeout: 5000 });
  await page.route(url + "/auth/v1/logout**", (route) =>
    route.fulfill({
      status: 503,
      headers: { "access-control-allow-origin": "*" },
      json: { message: "Offline" },
    }),
  );
  await page.getByText("Sign out").click();
  await expect(page.getByText("Sign in")).toBeVisible({ timeout: 8000 });
  await expect(page.getByText("Private Orb")).toHaveCount(0);
  await page.unrouteAll({ behavior: "wait" });
  console.log(
    "Cloud bundle passed simulated sign-in, gated reads, write and sign-out",
  );
} finally {
  await browser.close();
  await server.close();
}

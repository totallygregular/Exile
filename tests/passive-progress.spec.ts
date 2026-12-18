import { expect, test, type Page } from "@playwright/test";
import type { Entry, Snap } from "../src/domain";
test.use({ serviceWorkers: "block" });

async function setup(page: Page) {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const who = "test-passives",
    league = "Fixture",
    name = "Test caster";
  const meta = { at: "2026-01-01T00:00:00Z", version: 1, source: "fixture" };
  const snap: Snap = {
    ...meta,
    id: "one",
    kind: "snapshot",
    subject: "fixture",
    data: {
      base: "Sorceress",
      nodes: {},
      raw: {
        character: {
          id: who,
          name,
          league,
          class: "Sorceress",
          level: 10,
          skills: [],
          equipment: [],
          jewels: [],
          metadata: { version: "1.0.0" },
          passives: { hashes: [4] },
        },
      },
    },
  };
  const plan: Entry<"plan"> = {
    ...meta,
    id: "plan",
    kind: "plan",
    subject: "p",
    data: {
      name: "Test guide",
      character: name,
      league,
      stage: "Active",
      budget: 0,
      unit: "Gold",
      shopping: [],
      interactions: "",
      guide: "",
      research:
        "1 · Shock Chance · first · #4\n2 · Spreading Shocks · second · #11578\n3 · +5 Strength · third · #40783",
      filename: "test.build",
      attachment: JSON.stringify({
        name: "Test",
        skills: [],
        inventory_slots: [],
        passives: [{ id: "a" }, { id: "b" }, { id: "c" }],
      }),
    },
  };
  const note: Entry<"note"> = {
    ...meta,
    kind: "note",
    id: "note",
    subject: who,
    data: {
      goals: ["Existing goal"],
      notes: "Keep this",
      campaign: ["1-beira"],
    },
  };
  const events: Entry[] = [snap, plan, note];
  let conflict = false;
  await page.route("**/api/account*", (route) =>
    route.fulfill({
      json: { events, status: { watcher: "Demo", cloud: "Offline" } },
    }),
  );
  await page.route("**/api/save", async (route) => {
    const data = route.request().postDataJSON();
    if (
      conflict ||
      data.kind !== "note" ||
      data.subject !== who ||
      data.expected !== note.version
    )
      return route.fulfill({
        status: 409,
        json: { detail: "Revision changed. Refresh." },
      });
    await new Promise((resolve) => setTimeout(resolve, 90));
    note.data = data.data;
    note.version++;
    return route.fulfill({ json: note });
  });
  const button = (label: string) =>
    page.getByRole("button", { name: label, exact: true });
  const open = async () => {
    await page.goto("/");
    await page.locator("nav").getByText("Characters").click();
    await page.locator(".heroRow").first().click();
    await button("Passives").click();
    await expect(page.locator(".map-layout canvas")).toBeVisible();
  };
  await open();
  return {
    button,
    open,
    note,
    snap,
    errors,
    conflict: () => {
      conflict = true;
    },
    reimport: () => {
      const newer = structuredClone(snap);
      newer.at = "2026-02-02T00:00:00Z";
      newer.id = "two";
      newer.subject = "changed";
      newer.data.raw.character.level++;
      events.push(newer);
    },
  };
}
test("click through the guide, undo, remove, persist and replace on import", async ({
  page,
}) => {
  const { button, open, snap, note, reimport, errors } = await setup(page);
  const canvas = page.locator(".map-surface canvas");
  const status = page.locator(".map-actions");
  const route = page.locator(".map-route");
  const next = button("Next point");
  await expect(next).toContainText("2. Spreading Shocks");
  await next.click();
  await canvas.click();
  await expect(next).toContainText("3. +5 Strength");
  await expect(page.locator(".map-detail")).toContainText(
    "Guide choice · +5 Strength",
  );
  await canvas.click();
  await expect(route).toContainText("Guide complete");
  await expect(status).toContainText("2 manual changes");
  expect(note.data).toMatchObject({
    goals: ["Existing goal"],
    campaign: ["1-beira"],
    notes: "Keep this",
    passiveTracker: { snapshot: "one", toggled: [11578, 40783] },
  });
  expect(snap.data.raw.character.passives.hashes).toEqual([4]);
  await canvas.click();
  await expect(next).toContainText("3. +5 Strength");
  await button("Undo").click();
  await expect(route).toContainText("Guide complete");
  await button("Reset to import").click();
  await expect(status).toContainText("As imported");
  await expect(next).toContainText("2. Spreading Shocks");
  await button("Allocate next").click();
  await expect(status).toContainText("1 manual change");
  await button("List").click();
  await expect(page.locator(".nodes")).toContainText("#11578 · Manual");
  await button("Tree").click();
  await page.getByRole("searchbox").fill("#4");
  await page.getByRole("searchbox").press("Enter");
  await canvas.press("Enter");
  await expect(next).toContainText("1. Shock Chance");
  await expect(status).toContainText("2 manual changes");
  await page
    .locator("main")
    .getByRole("button", { name: "Campaign", exact: true })
    .click();
  await expect(page.locator(".camp-guide")).toContainText(
    "First missing · 1. Shock Chance",
  );
  await open();
  await expect(next).toContainText("1. Shock Chance");
  reimport();
  await open();
  await expect(next).toContainText("2. Spreading Shocks");
  await expect(status).toContainText("As imported");
  await page.getByLabel("Snapshot", { exact: true }).selectOption({ index: 1 });
  await expect(page.locator(".map-tracking")).toContainText(
    "Historical import",
  );
  await next.click();
  await canvas.click();
  await expect(next).toContainText("2. Spreading Shocks");
  expect(errors).toEqual([]);
});
test("a failed save rolls back and dragging or inspecting never spends points", async ({
  page,
}) => {
  const { button, note, conflict } = await setup(page);
  const canvas = page.locator("canvas").last();
  const next = button("Next point");
  await next.click();
  await canvas.scrollIntoViewIfNeeded();
  const box = (await canvas.boundingBox())!;
  const x = box.x + box.width / 2,
    y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 36, y - 24, { steps: 5 });
  await page.mouse.up();
  await expect(next).toContainText("2. Spreading Shocks");
  await button("Track clicks").click();
  await next.click();
  await canvas.click();
  expect(note.version).toBe(1);
  await button("Inspect only").click();
  conflict();
  await button("Allocate next").click();
  await expect(page.getByRole("alert")).toContainText("Revision changed");
  await expect(next).toContainText("2. Spreading Shocks");
  await expect(page.locator(".map-actions")).toContainText("As imported");
  await page.setViewportSize({ width: 320, height: 680 });
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(320);
});

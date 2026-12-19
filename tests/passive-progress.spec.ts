import { expect, test, type Page } from "@playwright/test";
import { acts } from "../src/campaign";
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
  await expect(button("Act guide")).toHaveCount(0);
  await expect(page.locator(".act-guide")).toHaveCount(0);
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
  const stop = page.locator("#stop-1-beach input");
  await stop.check();
  await expect(stop).not.toBeChecked();
  expect(note.data.campaign).toEqual(["1-beira"]);
  await page.setViewportSize({ width: 320, height: 680 });
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(320);
});

test("checklist and passive clicks share the journal without undoing one another", async ({
  page,
}) => {
  const { button, note, open, errors, reimport } = await setup(page);
  const guide = page.getByRole("complementary", { name: "Act progression" });
  const status = page.locator(".map-actions");
  const beach = page.locator("#stop-1-beach input");
  const beira = page.locator("#stop-1-beira input");
  await expect(guide).toBeVisible();
  await expect(beira).toBeChecked();
  await expect(guide.locator(".act-progress")).toContainText("The Riverbank");
  await beach.check();
  await button("Allocate next").click();
  await page.locator("#stop-1-mud input").check();
  await expect(status).toContainText("1 manual change");
  await expect(guide.locator(".act-progress")).toContainText("The Grelwood");
  const campaign = ["1-beira", "1-beach", "1-mud"];
  expect(note.data).toMatchObject({
    campaign,
    goals: ["Existing goal"],
    notes: "Keep this",
    passiveTracker: { snapshot: "one", toggled: [11578] },
  });
  await button("Hide done").click();
  await expect(beach).toHaveCount(0);
  await button("Undo").click();
  await expect(status).toContainText("As imported");
  expect(note.data.campaign).toEqual(campaign);
  await button("Allocate next").click();
  await button("Reset to import").click();
  await expect(status).toContainText("As imported");
  expect(note.data.campaign).toEqual(campaign);
  await page
    .locator("main")
    .getByRole("button", { name: "Campaign", exact: true })
    .click();
  await expect(beach).toBeChecked();
  await beira.uncheck();
  await expect(page.locator(".camp-legend small")).toHaveText(
    "Saved to character",
  );
  await open();
  await expect(guide.locator(".act-progress")).toContainText("Clearfell");
  await expect(beira).not.toBeChecked();
  await expect(beach).toBeChecked();
  reimport();
  await open();
  await expect(beach).toBeChecked();
  await expect(beira).not.toBeChecked();
  expect(errors).toEqual([]);
});

test("campaign shortcut, split view, full screen and narrow layouts", async ({
  page,
}) => {
  const { button, note, errors } = await setup(page);
  const canvas = page.locator(".map-surface canvas");
  const guide = page.locator(".act-guide");
  await page
    .locator("main")
    .getByRole("button", { name: "Campaign", exact: true })
    .click();
  await button("Go to Act 4").click();
  await button("Skill tree").click();
  await expect(button("Go to Act 4")).toHaveAttribute("aria-pressed", "true");
  await expect(guide.locator("#stop-4-ship")).toBeInViewport();
  const map = (await canvas.boundingBox())!;
  const panel = (await guide.boundingBox())!;
  expect(panel.x).toBeGreaterThanOrEqual(map.x + map.width - 1);
  expect(panel.y).toBe(map.y);
  expect(panel.height).toBe(map.height);
  await button("Next point").click();
  await button("Act guide").click();
  await expect(guide).toHaveCount(0);
  expect((await canvas.boundingBox())!.width).toBeGreaterThan(map.width);
  await button("Act guide").click();
  await expect(button("Go to Act 4")).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator(".map-detail")).toContainText("Spreading Shocks");
  await button("Full screen").click();
  await expect(button("Exit full screen")).toBeVisible();
  await button("Go to Act 6").click();
  await expect(guide.locator("#stop-6-oriana")).toBeAttached();
  const list = guide.locator(".act-list");
  await list.evaluate((el) => (el.scrollTop = el.scrollHeight));
  await guide.locator(".map-next").click();
  await expect(guide.locator(".camp-row").first()).toBeInViewport();
  await button("Exit full screen").click();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator(".map-workspace").scrollIntoViewIfNeeded();
  await expect(canvas).toBeInViewport({ ratio: 0.95 });
  await expect(guide).toBeInViewport({ ratio: 0.95 });
  expect((await guide.boundingBox())!.y).toBeGreaterThan(
    (await canvas.boundingBox())!.y,
  );
  expect(note.version).toBe(1);
  expect(errors).toEqual([]);
});

test("resume the first incomplete act, including permanent rewards but skipping optional stops", async ({
  page,
}) => {
  const { note, button, open } = await setup(page);
  note.data.campaign = acts[0].steps
    .filter((s) => s.kind !== "optional")
    .map((s) => s.id);
  await open();
  await expect(button("Go to Act 2")).toHaveAttribute("aria-pressed", "true");
  await button("Go to Act 1").click();
  await expect(page.locator(".act-progress")).toContainText("Act complete");
  await page.locator("#stop-1-beira input").uncheck();
  await expect(page.locator(".map-actions")).toContainText("As imported");
  await open();
  await expect(button("Go to Act 1")).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator(".act-progress")).toContainText("Clearfell");
});

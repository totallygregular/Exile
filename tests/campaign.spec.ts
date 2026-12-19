import { test, expect } from "@playwright/test";

test("six acts, journal preservation, catch up, rewards, filters and per-character progress", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/");
  const campaign = page.locator("nav").getByText("Campaign");
  await campaign.click();
  const picker = page.locator(".camp-character select");
  await picker.selectOption("test-Vaelith");
  await expect(page.locator(".camp-act")).toHaveCount(6);
  const beira = page.locator("#stop-1-beira input");
  const first = page.locator("#stop-1-beach input");
  const ready = async () =>
    expect(page.locator(".camp-legend small")).toHaveText("Saved to character");
  await page.getByText("Mark Act 1 story done").click();
  await ready();
  await expect(beira).not.toBeChecked();
  await expect(first).toBeChecked();
  await page.getByText("Undo", { exact: true }).click();
  await ready();
  await expect(first).not.toBeChecked();
  await beira.check();
  await ready();
  await page.getByText("Hide done").click();
  await expect(beira).toHaveCount(0);
  await page.getByText("Hide done").click();
  await page.getByRole("button", { name: "Optional", exact: true }).click();
  await expect(page.locator("#stop-1-mud")).toHaveCount(0);
  await page.getByText("Permanent only").click();
  await expect(page.locator(".camp-row.story")).toHaveCount(0);
  await page.getByLabel("Find a stop").fill("spirit");
  await expect(page.locator(".camp-row")).toHaveCount(3);
  await page.getByText("Permanent only").click();
  await page.getByLabel("Find a stop").fill("Oriana");
  await expect(page.locator("#stop-6-oriana")).toBeVisible();
  await page.getByRole("button", { name: "Collapse all acts" }).click();
  await expect(page.locator(".camp-row")).toHaveCount(0);
  await page.locator(".camp-head .primary").click();
  await expect(first).toBeFocused();
  await page.getByRole("button", { name: "Go to Act 4" }).click();
  await expect(page.locator(".camp-head .primary")).toContainText("Kingsmarch");
  await expect(page.locator(".camp-act.expanded")).toHaveCount(1);
  await page.getByRole("button", { name: "Compact", exact: true }).click();
  await expect(page.locator("#stop-4-rest small")).toHaveText("Permanent");
  await picker.selectOption("test-Kaelthorn");
  await expect(beira).not.toBeChecked();
  await page.reload();
  await campaign.click();
  await picker.selectOption("test-Vaelith");
  await expect(beira).toBeChecked();
  await page.route(
    "**/api/save",
    (route) =>
      route.fulfill({ status: 409, json: { detail: "Stale revision" } }),
    { times: 1 },
  );
  await first.click();
  await expect(page.getByRole("alert")).toContainText("Stale revision");
  await expect(first).not.toBeChecked();
  await page
    .getByRole("alert")
    .getByRole("button", { name: "Refresh" })
    .click();
  await expect(first).toBeEnabled();
  const account = await page.request.get("/api/account", {
    headers: { "X-Exile": "1" },
  });
  const notes = (await account.json()).events.filter(
    (e: { kind: string; subject: string }) =>
      e.kind === "note" && e.subject === "test-Vaelith",
  );
  const last = notes.sort(
    (a: { version: number }, b: { version: number }) => b.version - a.version,
  )[0];
  expect(last.data.campaign).toEqual(["1-beira"]);
  expect(last.data.goals).toContain("Cap elemental resistances");
  for (const width of [1920, 1322, 1190, 981, 881, 760, 412, 360, 320]) {
    await page.setViewportSize({ width, height: 820 });
    expect(
      await page.evaluate(
        () =>
          document.documentElement.scrollWidth <= innerWidth &&
          document.querySelector("nav")!.scrollWidth <=
            document.querySelector("nav")!.clientWidth + 1,
      ),
    ).toBeTruthy();
  }
  expect(errors).toEqual([]);
});

test("an active private guide follows the right character and level", async ({
  page,
}) => {
  await page.goto("/");
  await page.locator("nav").getByText("Build Lab").click();
  await page.getByRole("button", { name: "New plan" }).click();
  await page.locator("summary").click();
  const data = {
    name: "Camp test",
    skills: [
      { id: "SkillGemExample", level_interval: [1, 10] },
      { id: "SkillGemSpark", level_interval: [11, 100] },
    ],
    passives: [{ id: "speed" }],
    inventory_slots: [],
  };
  await page.locator("input[type=file]").setInputFiles({
    name: "sample.build",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(data)),
  });
  const dlg = page.getByRole("dialog");
  await dlg
    .getByRole("combobox", { name: "Stage", exact: true })
    .selectOption("Active");
  await dlg
    .getByRole("combobox", { name: "Character", exact: true })
    .selectOption("Vaelith");
  await dlg.getByLabel("Budget").fill("0");
  await dlg.getByRole("button", { name: "Save plan" }).click();
  await expect(dlg).toHaveCount(0);
  await page.locator("nav").getByText("Campaign").click();
  await expect(page.locator(".camp-guide")).toContainText("Camp test");
  await page.setViewportSize({ width: 360, height: 790 });
  await page.getByRole("button", { name: "Guide", exact: true }).click();
  await expect(page.locator(".camp-guide")).toBeVisible();
  await page.getByText(/Skills & supports/).click();
  await expect(page.locator(".camp-guide")).toContainText("Spark");
  await expect(page.locator(".camp-guide")).not.toContainText("Example");
  await page.locator(".camp-character select").selectOption("test-Kaelthorn");
  await expect(page.locator(".camp-guide")).toHaveCount(0);
  await page.locator(".camp-character select").selectOption("test-Vaelith");
  await page.getByRole("button", { name: "Guide", exact: true }).click();
  await page.getByRole("button", { name: "Build Lab plan" }).click();
  await expect(page.locator("h1")).toHaveText("Build Inspector");
  await expect(page.locator(".build-heading")).toContainText("Camp test");
  await expect(page.locator(".gem-row")).toContainText("Spark");
});

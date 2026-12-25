import { openMore, openSheet} from "./ui.js";
import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { writeURL } from "../../src/url-state.js";

const base = "http://127.0.0.1:4173/index.html";
const ready = (page) =>
  expect(page.locator("#render-status")).toHaveText(/^(Ready|\d+ diagnostic)/);
const source = (page) => page.evaluate(() => ace.edit("editor").getValue());
const ctrl = (page, name) => page.locator(`#preview input[data-control="numbat:${name}"]`);

const sample = [
  'let distance = 120 km #: slider 500 m .. 300 km step 500 m label "Trip distance"',
  'let highway = true #: checkbox label "Highway speed"',
  'let departure = datetime("2026-11-01 09:00:00 UTC") #: date label "Departure"',
  'let route_name = "North" #: text label "Route"',
  "let speed = if highway then 100 km/h else 60 km/h",
  "let duration = distance / speed -> h",
  "duration",
  "departure + duration",
  "route_name",
].join("\n") + "\n";

test("Numbat #: controls drive all four kinds, undo per drag, export and stay responsive on warm worker", async ({
  page,
  context,
}) => {
  await openSheet(page,writeURL(base, { src: sample, format: "numbat", view: "split" }));
  await ready(page);
  await expect(page.locator("#render-status")).toContainText("Ready");
  await expect(page.locator('#preview output[data-control-output="numbat:distance"]')).toHaveText("120 km");
  const outputs = page.locator("#preview .result-line output");
  await expect(outputs.nth(6)).toContainText("1.2 h");
  await expect(outputs.nth(7)).toContainText("2026-11-01 10:12:00 UTC");

  // Keyboard step keeps focus on the unit-aware slider and updates source & output.
  const distance = ctrl(page, "distance");
  await distance.focus();
  await page.keyboard.press("ArrowRight");
  await expect(page.locator('#preview output[data-control-output="numbat:distance"]')).toHaveText("120.5 km");
  await expect(outputs.nth(6)).toContainText("1.205 h");
  await expect(distance).toBeFocused();
  expect((await source(page)).split("\n")[0]).toContain("let distance = 120.5 km #: slider");

  // Dragging across steps measures warm-worker latency and merges into one undo step.
  const box = await distance.boundingBox();
  const dragStart = Date.now();
  await page.mouse.move(box.x + box.width * 0.4, box.y + box.height / 2);
  await page.mouse.down();
  for (let i = 1; i <= 6; i++)
    await page.mouse.move(box.x + box.width * (0.4 + i * 0.08), box.y + box.height / 2);
  await page.mouse.up();
  await expect(page.locator("#render-status")).toContainText("Ready");
  const dragMs = Date.now() - dragStart;
  console.log(`Numbat warm-worker 6-step drag latency (${test.info().project.name}): ${dragMs} ms`);
  expect(dragMs).toBeLessThan(3000);
  const dragged = Number(await distance.inputValue());
  expect(dragged).toBeGreaterThan(200);
  await page.evaluate(() => ace.edit("editor").undo());
  await expect(distance).toHaveValue("120.5");
  await expect(outputs.nth(6)).toContainText("1.205 h");

  // Checkbox, date and string text controls update source and recalculate.
  await ctrl(page, "highway").click();
  await expect(outputs.nth(6)).toContainText("2.00833 h");
  await ctrl(page, "departure").fill("2026-12-01");
  await expect(outputs.nth(7)).toContainText("2026-12-01 11:00:30 UTC");

  const route = ctrl(page, "route_name");
  await route.fill("Bad {interp}");
  await route.press("Enter");
  await expect(route).toHaveAttribute("aria-invalid", "true");
  await route.fill("Coast Highway");
  await route.press("Enter");
  await expect(route).not.toHaveAttribute("aria-invalid");
  await expect(outputs.nth(8)).toContainText("Coast Highway");

  // Reload reproduces the edited scenario.
  await page.reload();
  await ready(page);
  await expect(ctrl(page, "highway")).not.toBeChecked();
  await expect(ctrl(page, "departure")).toHaveValue("2026-12-01");
  await expect(ctrl(page, "route_name")).toHaveValue("Coast Highway");

  // Standalone HTML export disables controls and contains no script.
  await openMore(page);
  await page.locator("#download-menu summary").click();
  const pending = page.waitForEvent("download");
  await page.locator("#download-html").click();
  await page.locator("#export-go").click();
  await page.getByRole("button", { name: "Close exports" }).click();
  const html = await readFile(await (await pending).path(), "utf8"),
    saved = await context.newPage();
  await saved.setContent(html);
  await expect(saved.locator("input[data-control]")).toHaveCount(4);
  for (const input of await saved.locator("input[data-control]").all())
    await expect(input).toBeDisabled();
  await expect(saved.locator("script")).toHaveCount(0);
  await saved.close();
});

import { openMore, openSheet} from "./ui.js";
import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { writeURL } from "../../src/url-state.js";

const base = "http://127.0.0.1:4173/index.html";
const ready = (page) =>
  expect(page.locator("#render-status")).toHaveText(/^(Ready|\d+ diagnostic)/);
const source = (page) => page.evaluate(() => ace.edit("editor").getValue());

test("Org scenarios compare watched outputs, apply in one undo step and export as static table", async ({
  page,
  context,
}) => {
  const src = await readFile(new URL("../fixtures/org/what-if.org", import.meta.url), "utf8");
  await openSheet(page,writeURL(base, { src, format: "org", view: "split" }));
  await ready(page);
  await expect(page.locator("#render-status")).toHaveText(/^Ready/);

  const table = page.locator("#preview table.sheet-comparison");
  await expect(table.locator("thead th")).toHaveText(["Output", "Current", "Low", "High"]);
  await expect(table.locator("tbody tr:nth-child(1) td")).toHaveText(["36000", "5000", "96000"]);
  await expect(table.locator("tbody tr:nth-child(2) td")).toHaveText(["3600.00", "500.00", "9600.00"]);

  // Clicking Apply Low writes all three controls in one undo step and updates Current to match Low.
  await page.locator('#preview button[data-action="apply-scenario"][data-scenario="Low"]').click();
  await expect(table.locator("tbody tr:nth-child(1) td").first()).toHaveText("5000");
  await expect(table.locator("tbody tr:nth-child(2) td").first()).toHaveText("500.00");
  await expect(page.locator('#preview input[data-control="org-constant:price"]')).toHaveValue("10");
  await expect(page.locator('#preview input[data-control="org-constant:users"]')).toHaveValue("500");
  await expect(page.locator('#preview input[data-control="org-constant:annual"]')).not.toBeChecked();

  // One editor undo restores every constant simultaneously.
  await page.evaluate(() => ace.edit("editor").undo());
  await expect(table.locator("tbody tr:nth-child(1) td").first()).toHaveText("36000");
  await expect(page.locator('#preview input[data-control="org-constant:price"]')).toHaveValue("25");
  await expect(page.locator('#preview input[data-control="org-constant:annual"]')).toBeChecked();
  expect(await source(page)).toBe(src);

  // Standalone HTML export keeps the static comparison table without scenario buttons or scripts.
  await openMore(page);
  await page.locator("#download-menu summary").click();
  const pending = page.waitForEvent("download");
  await page.locator("#download-html").click();
  await page.locator("#export-go").click();
  await page.getByRole("button", { name: "Close exports" }).click();
  const html = await readFile(await (await pending).path(), "utf8"),
    saved = await context.newPage();
  await saved.setContent(html);
  await expect(saved.locator("table.sheet-comparison tbody tr:nth-child(1) td")).toHaveText([
    "36000",
    "5000",
    "96000",
  ]);
  await expect(saved.locator('button[data-action="apply-scenario"]')).toHaveCount(0);
  await expect(saved.locator("script")).toHaveCount(0);
  await saved.close();
});

test("Numbat scenarios compare watched outputs and apply in one undo step", async ({ page }) => {
  const src = [
    'let distance = 120 km #: slider 500 m .. 300 km step 500 m label "Distance"',
    'let highway = true #: checkbox label "Highway"',
    "let speed = if highway then 100 km/h else 60 km/h",
    "let duration = distance / speed -> h",
    "#: watch duration speed",
    "#: scenario Short distance=500 m highway=true",
    '#: scenario "Long local" distance=240 km highway=false',
  ].join("\n") + "\n";
  await openSheet(page,writeURL(base, { src, format: "numbat", view: "split" }));
  await ready(page);
  await expect(page.locator("#render-status")).toContainText("Ready");

  const table = page.locator("#preview table.sheet-comparison");
  await expect(table.locator("thead th")).toHaveText(["Output", "Current", "Short", "Long local"]);
  await expect(table.locator("tbody tr:nth-child(1) td")).toHaveText(["1.2 h", "0.005 h", "4 h"]);
  await expect(table.locator("tbody tr:nth-child(2) td")).toHaveText(["100 km/h", "100 km/h", "60 km/h"]);

  await page.locator('#preview button[data-action="apply-scenario"][data-scenario="Long local"]').click();
  await expect(table.locator("tbody tr:nth-child(1) td").first()).toHaveText("4 h");
  await expect(page.locator('#preview input[data-control="numbat:distance"]')).toHaveJSProperty("valueAsNumber", 240);
  await expect(page.locator('#preview input[data-control="numbat:highway"]')).not.toBeChecked();

  await page.evaluate(() => ace.edit("editor").undo());
  await expect(table.locator("tbody tr:nth-child(1) td").first()).toHaveText("1.2 h");
  await expect(page.locator('#preview input[data-control="numbat:highway"]')).toBeChecked();
  expect(await source(page)).toBe(src);
});

test("Org and Numbat sweeps render SVG line charts and tables that export without scripts", async ({
  page,
  context,
}) => {
  const orgSweep = [
    "#+CONSTANTS: price=25 users=120",
    '#+SHEETS_CONTROL: price slider 10..50 step 10 label "Price ($)"',
    "| Revenue |",
    "|---------|",
    "|       0 |",
    "#+TBLFM: @2$1=$price*$users",
    "#+SHEETS_WATCH: revenue=@2$1",
    '#+SHEETS_SWEEP: price 10..50 step 10 watch revenue label "Price sweep"',
  ].join("\n") + "\n";
  await openSheet(page,writeURL(base, { src: orgSweep, format: "org", view: "split" }));
  await ready(page);
  await expect(page.locator("#render-status")).toHaveText(/^Ready/);
  await expect(page.locator("#preview .sheet-sweep svg.chart-svg.chart-kind-line")).toHaveCount(1);
  await expect(page.locator("#preview table.sheet-sweep-table tbody tr")).toHaveCount(5);
  await expect(page.locator("#preview table.sheet-sweep-table tbody tr:last-child td")).toHaveText(["6000"]);

  await openMore(page);
  await page.locator("#download-menu summary").click();
  const pending = page.waitForEvent("download");
  await page.locator("#download-html").click();
  await page.locator("#export-go").click();
  await page.getByRole("button", { name: "Close exports" }).click();
  const html = await readFile(await (await pending).path(), "utf8"),
    saved = await context.newPage();
  await saved.setContent(html);
  await expect(saved.locator(".sheet-sweep svg.chart-svg.chart-kind-line")).toHaveCount(1);
  await expect(saved.locator("table.sheet-sweep-table tbody tr")).toHaveCount(5);
  await expect(saved.locator("script")).toHaveCount(0);
  await saved.close();

  const numbatSweep = [
    'let distance = 100 km #: slider 50 km .. 200 km step 50 km label "Distance"',
    "let duration = distance / (100 km/h) -> h",
    "#: watch duration",
    "#: sweep distance 50 km .. 200 km step 50 km watch duration",
  ].join("\n") + "\n";
  await openSheet(page,writeURL(base, { src: numbatSweep, format: "numbat", view: "split" }));
  await ready(page);
  await expect(page.locator("#render-status")).toContainText("Ready");
  await expect(page.locator("#preview .sheet-sweep svg.chart-svg.chart-kind-line")).toHaveCount(1);
  await expect(page.locator("#preview table.sheet-sweep-table tbody tr")).toHaveCount(4);
  await expect(page.locator("#preview table.sheet-sweep-table tbody tr:last-child td")).toHaveText(["2 h"]);
});

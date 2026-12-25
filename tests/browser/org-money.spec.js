import { test, expect } from "@playwright/test";
import { openSheet } from "./ui.js";
import { readFile } from "node:fs/promises";
import { writeURL } from "../../src/url-state.js";

test("Org #+SHEETS_FORMAT: groups preview and HTML export while Copy recalculated source stays raw", async ({
  page,
  context,
}) => {
  const src = await readFile(
    new URL("../fixtures/org/display-format.org", import.meta.url),
    "utf8",
  );
  await openSheet(page,
    writeURL("http://127.0.0.1:4173/", { src, format: "org", profile: "org-emacs-v1" }),
  );
  await expect(page.locator("#render-status")).toHaveText(/^Ready · Org tables/);

  const preview = page.locator("#preview");
  await expect(preview).toContainText("$2,877.12");
  await expect(preview).toContainText("-$622.88");
  await expect(preview).toContainText("$9,000.00");
  await expect(preview).toContainText("$8,377.12");
  await expect(preview).toContainText("2026");
  await expect(preview).not.toContainText("2,026");

  // Copy recalculated source must keep ungrouped raw values
  await page.evaluate(() => {
    window.__copied = "";
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: {
        writeText: async (text) => {
          window.__copied = text;
        },
      },
    });
  });
  await preview.locator("[data-action=copy-org]").click();
  await expect.poll(() => page.evaluate(() => window.__copied)).toContain("8377.12");
  const copied = await page.evaluate(() => window.__copied);
  expect(copied).toContain("-622.88");
  expect(copied).toContain("9000.00");
  expect(copied).not.toContain("8,377.12");
  expect(copied).not.toContain("$9,000.00");

  // Standalone HTML export preserves grouped display
  await page.locator("#more-toggle").click();
  await page.locator("#download-menu summary").click();
  const pending = page.waitForEvent("download");
  await page.locator("#download-html").click();
  await page.locator("#export-go").click();
  const download = await pending;
  const exported = await readFile(await download.path(), "utf8");
  expect(exported).toContain("$2,877.12");
  expect(exported).toContain("$8,377.12");
  expect(exported).not.toContain("2,026");
});

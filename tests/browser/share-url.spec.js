import { test, expect } from "@playwright/test";
import { openSheet } from "./ui.js";
import { once } from "node:events";
import { createStaticServer } from "../../scripts/serve.mjs";
import { readURL, writeURL } from "../../src/url-state.js";

test("?url= fetches raw source, infers format, converts to an embedded snapshot and survives reload offline from host", async ({
  page,
}) => {
  const remoteURL = "https://raw.example/models/pricing.org";
  let hits = 0;
  await page.route(remoteURL, async (route) => {
    hits++;
    await route.fulfill({
      status: 200,
      headers: {
        "content-type": "text/plain; charset=utf-8",
        "access-control-allow-origin": "*",
      },
      body: "| Qty | Price | Total |\n|-----+-------+-------|\n| 3 | 12 | 0 |\n#+TBLFM: $3=$1*$2\n",
    });
  });

  await page.goto(`/?url=${encodeURIComponent(remoteURL)}`);
  await expect(page.locator("#render-status")).toHaveText(/Ready · Org tables/);
  await expect(page.locator("#preview")).toContainText("36");
  expect(hits).toBe(1);

  const snapshotURL = new URL(page.url());
  expect(snapshotURL.searchParams.has("url")).toBe(false);
  expect(readURL(page.url()).format).toBe("org");
  expect(snapshotURL.hash.startsWith("#v1.")).toBe(true);

  // Replace the remote route with 404 and reload the converted snapshot URL.
  await page.unroute(remoteURL);
  await page.route(remoteURL, (route) =>
    route.fulfill({ status: 404, headers: { "access-control-allow-origin": "*" }, body: "gone" }),
  );
  await page.reload();
  await expect(page.locator("#render-status")).toHaveText(/Ready · Org tables/);
  await expect(page.locator("#preview")).toContainText("36");
});

test("?url= follows real HTTP redirects and infers format from the final URL", async ({
  page,
}) => {
  const server = createStaticServer();
  const [serve] = server.listeners("request");
  server.removeAllListeners("request");
  server.on("request", (req, res) => {
    if (req.url === "/__test/latest") {
      res.writeHead(302, { Location: "/__test/estimate.calc" });
      res.end();
    } else if (req.url === "/__test/estimate.calc") {
      res.writeHead(200, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("rate = 40\nhours = 3\nrate * hours\n");
    } else serve(req, res);
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const origin = `http://127.0.0.1:${server.address().port}`;
  try {
    await page.goto(`${origin}/index.html?url=${encodeURIComponent(`${origin}/__test/latest`)}`);
    await expect(page.locator("#render-status")).toHaveText(/Ready · CalcFile/);
    await expect(page.locator("#preview")).toContainText("120");
    expect(new URL(page.url()).searchParams.has("url")).toBe(false);
  } finally {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  }
});

test("?url= reports HTTP, CORS, oversized and disallowed-scheme failures without overwriting the URL", async ({
  page,
}) => {
  const missingURL = "https://raw.example/missing.org";
  await page.route(missingURL, (route) =>
    route.fulfill({
      status: 404,
      headers: { "access-control-allow-origin": "*" },
      body: "Not found",
    }),
  );
  await page.goto(`/?url=${encodeURIComponent(missingURL)}`);
  await expect(page.locator("#render-status")).toContainText("HTTP 404");
  expect(new URL(page.url()).searchParams.get("url")).toBe(missingURL);

  const corsURL = "https://blocked.example/private.org";
  await page.route(corsURL, (route) => route.abort("failed"));
  await page.goto(`/?url=${encodeURIComponent(corsURL)}`);
  await expect(page.locator("#render-status")).toContainText("cross-origin (CORS)");
  expect(new URL(page.url()).searchParams.get("url")).toBe(corsURL);

  const hugeURL = "https://raw.example/huge.org";
  await page.route(hugeURL, (route) =>
    route.fulfill({
      status: 200,
      headers: {
        "content-type": "text/plain; charset=utf-8",
        "content-length": String(6 * 1024 * 1024),
        "access-control-allow-origin": "*",
      },
      body: "x",
    }),
  );
  await page.goto(`/?url=${encodeURIComponent(hugeURL)}`);
  await expect(page.locator("#render-status")).toContainText("5 MiB");
  expect(new URL(page.url()).searchParams.get("url")).toBe(hugeURL);

  const insecureURL = "http://insecure.example/model.org";
  await page.goto(`/?url=${encodeURIComponent(insecureURL)}`);
  await expect(page.locator("#render-status")).toContainText("https://");
  expect(new URL(page.url()).searchParams.get("url")).toBe(insecureURL);
});

test("?url= respects ?run=0 and leaves existing single-document links unchanged", async ({
  page,
}) => {
  const remoteURL = "https://raw.example/manual.org";
  await page.route(remoteURL, (route) =>
    route.fulfill({
      status: 200,
      headers: {
        "content-type": "text/plain; charset=utf-8",
        "access-control-allow-origin": "*",
      },
      body: "| 5 | 0 |\n#+TBLFM: $2=$1*4\n",
    }),
  );

  await page.goto(`/?url=${encodeURIComponent(remoteURL)}&run=0`);
  await expect(page.locator("#render-status")).toContainText("Remote source loaded");
  const snapshot = new URL(page.url());
  expect(snapshot.searchParams.has("url")).toBe(false);
  expect(snapshot.searchParams.get("run")).toBe("0");

  // Existing compressed link wins over ?url= and works unchanged
  const existing = writeURL("http://127.0.0.1:4173/", {
    src: "| 7 | 0 |\n#+TBLFM: $2=$1*2\n",
    format: "org",
  });
  await openSheet(page, existing);
  await expect(page.locator("#render-status")).toHaveText(/Ready · Org tables/);
  await expect(page.locator("#preview")).toContainText("14");
});

test("the old address says that saved work stays behind and links to the same sheet at the new one", async ({ page, baseURL }) => {
  await page.route("https://curtcox.github.io/sheets/**", async (route) => {
    const url = new URL(route.request().url());
    await route.fulfill({ response: await page.request.get(new URL(url.pathname.replace("/sheets", "") + url.search, baseURL).href) });
  });
  try {
    await openSheet(page, writeURL("https://curtcox.github.io/sheets/index.html", { src: "3+4 =>", format: "calca" }));
    await expect(page.locator("#render-status")).toHaveText(/^Ready/);
    const notice = page.locator(".moved-notice"), link = notice.getByRole("link");
    await expect(notice).toContainText("do not move with you");
    await page.evaluate(() => ace.edit("editor").setValue("5+6 =>", -1));
    await expect.poll(() => readURL(page.url()).src).toBe("5+6 =>");
    await link.focus();
    const href = await link.getAttribute("href");
    expect(new URL(href).origin).toBe("https://sheets.hashbin.page");
    expect(readURL(href)).toMatchObject({ src: "5+6 =>", format: "calca" });
    await page.goto(baseURL + "/index.html");
    await expect(page.locator(".moved-notice")).toHaveCount(0);
  } finally {
    await page.unrouteAll({ behavior: "wait" });
  }
});

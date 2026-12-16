import { test } from "node:test";
import assert from "node:assert/strict";
import {
  fetchRemoteSource,
  inferRemoteFormat,
  validateSourceURL,
} from "../../src/remote-source.js";
import { readURL, writeURL } from "../../src/url-state.js";

const base = "https://sheets.hashbin.page/";

function streamResponse(chunks, { status = 200, headers = {}, url = "", redirected = false, type = "cors" } = {}) {
  let cancelled = false;
  let index = 0;
  const body = {
    getReader() {
      return {
        async read() {
          if (cancelled || index >= chunks.length) return { done: true, value: undefined };
          const chunk = chunks[index++];
          return { done: false, value: typeof chunk === "string" ? new TextEncoder().encode(chunk) : chunk };
        },
        async cancel() {
          cancelled = true;
        },
      };
    },
    async cancel() {
      cancelled = true;
    },
  };
  return {
    ok: status >= 200 && status < 300,
    status,
    url,
    redirected,
    type,
    headers: new Headers(headers),
    body,
    get cancelled() {
      return cancelled;
    },
  };
}

test("readURL parses ?url= below embedded sources and above ?example=; writeURL scrubs ?url=", () => {
  const raw = "https://raw.githubusercontent.com/org/repo/main/model.org";
  const parsed = readURL(`${base}?url=${encodeURIComponent(raw)}&view=preview&profile=org-emacs-v1`);
  assert.equal(parsed.kind, "url");
  assert.equal(parsed.url, raw);
  assert.equal(parsed.view, "preview");
  assert.equal(parsed.profile, "org-emacs-v1");
  assert.equal(parsed.format, "auto");

  // ?url= takes precedence over ?example=
  assert.equal(readURL(`${base}?example=org-basic&url=${encodeURIComponent(raw)}`).kind, "url");

  // Existing single-document links take precedence over ?url=
  const embedded = writeURL(`${base}?url=${encodeURIComponent(raw)}`, {
    src: "| 2 | 0 |\n#+TBLFM: $2=$1*3",
    format: "org",
  });
  assert.ok(!new URL(embedded).searchParams.has("url"), "writeURL must scrub ?url=");
  assert.equal(readURL(embedded).kind, "source");

  const withBoth = new URL(embedded);
  withBoth.searchParams.set("url", raw);
  assert.equal(readURL(withBoth.href).kind, "source");

  const cid = "AAAAAAAA";
  assert.equal(readURL(`${base}?url=${encodeURIComponent(raw)}#${cid}`).kind, "hashbin");

  // Invalid profile fails before any network call
  assert.throws(
    () => readURL(`${base}?url=${encodeURIComponent(raw)}&profile=unknown-v9`),
    /Unsupported compatibility profile/,
  );
});

test("validateSourceURL enforces https, rejects credentials/oversized/unsafe schemes, and allows same-origin local http", () => {
  assert.equal(
    validateSourceURL("https://example.org/model.org"),
    "https://example.org/model.org",
  );
  assert.equal(
    validateSourceURL("http://127.0.0.1:4173/raw/model.org", {
      pageOrigin: "http://127.0.0.1:4173",
    }),
    "http://127.0.0.1:4173/raw/model.org",
  );
  for (const bad of [
    "",
    "   ",
    "not-a-url",
    "http://example.org/model.org",
    "http://127.0.0.1:4173/raw/model.org",
    "javascript:alert(1)",
    "data:text/plain,hello",
    "file:///etc/passwd",
    "https://user:pass@example.org/model.org",
    "https://example.org/" + "a".repeat(2050),
  ])
    assert.throws(() =>
      validateSourceURL(bad, { pageOrigin: "https://sheets.hashbin.page" }),
    );
  // Cross-origin local HTTP is rejected even from a local HTTP origin
  assert.throws(() =>
    validateSourceURL("http://127.0.0.1:9999/raw/model.org", {
      pageOrigin: "http://127.0.0.1:4173",
    }),
  );
});

test("fetchRemoteSource sends anonymous no-referrer requests, follows safe redirects and infers format", async () => {
  let seenOptions;
  const result = await fetchRemoteSource("https://example.org/latest", {
    fetchSource: async (url, options) => {
      seenOptions = { url, ...options };
      return streamResponse(["| 2 | 0 |\n", "#+TBLFM: $2=$1*5"], {
        url: "https://cdn.example.org/files/budget.org",
        redirected: true,
        headers: { "content-type": "text/plain; charset=utf-8" },
      });
    },
  });
  assert.equal(seenOptions.credentials, "omit");
  assert.equal(seenOptions.referrerPolicy, "no-referrer");
  assert.equal(seenOptions.cache, "no-store");
  assert.equal(seenOptions.redirect, "follow");
  assert.equal(result.src, "| 2 | 0 |\n#+TBLFM: $2=$1*5");
  assert.equal(result.finalUrl, "https://cdn.example.org/files/budget.org");
  assert.equal(result.redirected, true);
  assert.equal(result.inferredFormat, "org");
  assert.equal(inferRemoteFormat("https://example.org/no-ext", "https://example.org/a.bean"), "beancount");
});

test("fetchRemoteSource rejects HTTP errors, CORS/network failures, unsafe redirects and opaque responses", async () => {
  await assert.rejects(
    () =>
      fetchRemoteSource("https://example.org/missing.org", {
        fetchSource: async () => streamResponse([], { status: 404 }),
      }),
    /HTTP 404/,
  );
  await assert.rejects(
    () =>
      fetchRemoteSource("https://example.org/cors.org", {
        fetchSource: async () => {
          throw new TypeError("Failed to fetch");
        },
      }),
    /cross-origin \(CORS\)/,
  );
  await assert.rejects(
    () =>
      fetchRemoteSource("https://example.org/downgrade.org", {
        fetchSource: async () =>
          streamResponse(["ok"], {
            url: "http://insecure.example.org/model.org",
            redirected: true,
          }),
      }),
    /https:\/\//,
  );
  await assert.rejects(
    () =>
      fetchRemoteSource("https://example.org/opaque.org", {
        fetchSource: async () => streamResponse(["ok"], { type: "opaque" }),
      }),
    /opaque/,
  );
});

test("fetchRemoteSource enforces byte limits, binary/UTF-8 rejection, timeout and abort", async () => {
  const declaredBig = streamResponse(["small"], {
    headers: { "content-length": String(6 * 1024 * 1024) },
  });
  await assert.rejects(
    () =>
      fetchRemoteSource("https://example.org/big.org", {
        fetchSource: async () => declaredBig,
      }),
    /5 MiB/,
  );
  assert.equal(declaredBig.cancelled, true);

  const streamedBig = streamResponse([new Uint8Array(60), new Uint8Array(60)]);
  await assert.rejects(
    () =>
      fetchRemoteSource("https://example.org/stream.org", {
        maxBytes: 100,
        fetchSource: async () => streamedBig,
      }),
    /5 MiB/,
  );
  assert.equal(streamedBig.cancelled, true);

  await assert.rejects(
    () =>
      fetchRemoteSource("https://example.org/photo.png", {
        fetchSource: async () =>
          streamResponse(["png"], { headers: { "content-type": "image/png" } }),
      }),
    /unsupported media type/,
  );
  await assert.rejects(
    () =>
      fetchRemoteSource("https://example.org/bin.org", {
        fetchSource: async () =>
          streamResponse([new Uint8Array([0x61, 0x00, 0x62])]),
      }),
    /binary/,
  );
  await assert.rejects(
    () =>
      fetchRemoteSource("https://example.org/bad-utf8.org", {
        fetchSource: async () =>
          streamResponse([new Uint8Array([0xff, 0xfe])]),
      }),
    /valid UTF-8/,
  );
  await assert.rejects(
    () =>
      fetchRemoteSource("https://example.org/slow.org", {
        deadline: 30,
        fetchSource: () => new Promise(() => {}),
      }),
    /timed out/,
  );
  const controller = new AbortController();
  controller.abort(new DOMException("Cancelled", "AbortError"));
  await assert.rejects(
    () =>
      fetchRemoteSource("https://example.org/cancel.org", {
        signal: controller.signal,
        fetchSource: () => new Promise(() => {}),
      }),
    (err) => err.name === "AbortError",
  );
});

import { fromExtension } from "./formats/registry.js";
import { interrupted, readBoundedStream } from "./bounded-fetch.js";

export const REMOTE_SOURCE_LIMITS = Object.freeze({
  maxBytes: 5 * 1024 * 1024,
  maxUrlLength: 2048,
  deadline: 15000,
});

const LOCAL_HTTP_HOSTS = new Set(["127.0.0.1", "localhost", "[::1]"]);
const BINARY_CONTENT_TYPE = /^(?:image|audio|video|font)\/|^application\/(?:pdf|zip|gzip|x-gzip|wasm|octet-stream-binary)\b/i;

function isLocalHttpOrigin(origin) {
  if (!origin || origin === "null") return false;
  try {
    const parsed = new URL(origin);
    return parsed.protocol === "http:" && LOCAL_HTTP_HOSTS.has(parsed.hostname);
  } catch {
    return false;
  }
}

/** Validate a user-supplied or redirected ?url= target before/after fetching. */
export function validateSourceURL(raw, { pageOrigin } = {}) {
  if (typeof raw !== "string" || !raw.trim())
    throw new Error("Remote source URL is empty.");
  const trimmed = raw.trim();
  if (trimmed.length > REMOTE_SOURCE_LIMITS.maxUrlLength)
    throw new Error("Remote source URL is too long.");
  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error("Remote source URL must be an absolute https:// address.");
  }
  if (parsed.username || parsed.password)
    throw new Error("Remote source URLs must not include embedded credentials.");
  const allowedHttp =
    parsed.protocol === "http:" &&
    isLocalHttpOrigin(pageOrigin) &&
    parsed.origin === pageOrigin;
  if (parsed.protocol !== "https:" && !allowedHttp)
    throw new Error("Remote source URLs must use https://.");
  return parsed.href;
}

/** Infer a registered format ID from the URL pathname extension, or "auto". */
export function inferRemoteFormat(finalUrl, requestedUrl) {
  for (const href of [finalUrl, requestedUrl]) {
    if (!href) continue;
    try {
      const path = new URL(href).pathname;
      const base = path.slice(path.lastIndexOf("/") + 1);
      if (base) {
        const format = fromExtension(base);
        if (format !== "auto") return format;
      }
    } catch {
      /* Ignore malformed URL here; validation runs separately. */
    }
  }
  return "auto";
}

async function readBoundedBytes(response, maxBytes, signal) {
  const accept = (size) => {
    if (size > maxBytes) throw new Error("Remote source exceeds the 5 MiB size limit.");
  };
  const declared = Number(response.headers?.get?.("content-length") || 0);
  if (Number.isFinite(declared) && declared > maxBytes) {
    void response.body?.cancel?.().catch(() => {});
    accept(declared);
  }
  if (typeof response.body?.getReader === "function")
    return readBoundedStream(response.body, { signal, accept });
  const bytes = new Uint8Array(await interrupted(() => response.arrayBuffer(), signal));
  accept(bytes.byteLength);
  return bytes;
}

/**
 * Fetch a remote raw UTF-8 source document anonymously with strict bounds,
 * redirect validation, CORS/network diagnostics and cancellation support.
 */
export async function fetchRemoteSource(
  rawUrl,
  {
    signal,
    pageOrigin,
    fetchSource = (...args) => fetch(...args),
    maxBytes = REMOTE_SOURCE_LIMITS.maxBytes,
    deadline = REMOTE_SOURCE_LIMITS.deadline,
  } = {},
) {
  signal?.throwIfAborted();
  const requestedUrl = validateSourceURL(rawUrl, { pageOrigin });
  const timeout = new AbortController();
  const combined = signal
    ? AbortSignal.any([signal, timeout.signal])
    : timeout.signal;
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    timeout.abort(
      new Error(`Remote source timed out after ${Math.round(deadline / 1000)} seconds.`),
    );
  }, deadline);

  try {
    let response;
    try {
      response = await interrupted(
        () =>
          fetchSource(requestedUrl, {
            signal: combined,
            credentials: "omit",
            redirect: "follow",
            referrerPolicy: "no-referrer",
            cache: "no-store",
          }),
        combined,
      );
    } catch (error) {
      if (signal?.aborted) throw error;
      if (timedOut) throw timeout.signal.reason;
      if (error?.name === "AbortError") throw error;
      throw new Error(
        "Could not fetch remote source. The server may be unreachable or may not allow cross-origin (CORS) requests.",
      );
    }

    if (response.type === "opaque" || response.type === "opaqueredirect")
      throw new Error("Remote source response is opaque and cannot be read.");

    const finalUrl = response.url
      ? validateSourceURL(response.url, { pageOrigin })
      : requestedUrl;

    if (!response.ok)
      throw new Error(`Could not load remote source (HTTP ${response.status}).`);

    const contentType = response.headers?.get?.("content-type") || "";
    if (BINARY_CONTENT_TYPE.test(contentType.trim()))
      throw new Error(
        `Remote source returned unsupported media type (${contentType.split(";")[0].trim()}).`,
      );

    const bytes = await readBoundedBytes(response, maxBytes, combined);
    if (bytes.includes(0))
      throw new Error("Remote source appears to be binary, not UTF-8 text.");

    let src;
    try {
      src = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    } catch {
      throw new Error("Remote source is not valid UTF-8 text.");
    }

    return {
      src,
      url: requestedUrl,
      finalUrl,
      redirected: Boolean(response.redirected || finalUrl !== requestedUrl),
      bytes: bytes.byteLength,
      inferredFormat: inferRemoteFormat(finalUrl, requestedUrl),
    };
  } finally {
    clearTimeout(timer);
  }
}

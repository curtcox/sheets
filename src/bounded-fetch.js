// Downloads that stop at a size limit and as soon as they are cancelled.

/** Runs `work`, rejecting at once if `signal` aborts and dropping a late response. */
export function interrupted(work, signal) {
  signal.throwIfAborted();
  return new Promise((resolve, reject) => {
    const abort = () => reject(signal.reason);
    signal.addEventListener("abort", abort, { once: true });
    Promise.resolve()
      .then(() => {
        signal.throwIfAborted();
        return work();
      })
      .then((result) => {
        if (signal.aborted) {
          void result?.body?.cancel?.().catch(() => {});
          reject(signal.reason);
        } else resolve(result);
      }, reject)
      .finally(() => signal.removeEventListener("abort", abort));
  });
}

/**
 * Reads a body stream. `accept(size)` sees the running total before each chunk is
 * kept and throws to stop; the stream is cancelled unless it was read to the end.
 */
export async function readBoundedStream(body, { signal, accept }) {
  const reader = body.getReader(),
    chunks = [];
  let size = 0,
    complete = false;
  try {
    for (;;) {
      const { done, value } = await interrupted(() => reader.read(), signal);
      if (done) break;
      const chunk = value instanceof Uint8Array ? value : new Uint8Array(value);
      size += chunk.byteLength;
      accept(size);
      chunks.push(chunk);
    }
    complete = true;
    const bytes = new Uint8Array(size);
    let offset = 0;
    for (const chunk of chunks) {
      bytes.set(chunk, offset);
      offset += chunk.byteLength;
    }
    return bytes;
  } finally {
    if (!complete) void reader.cancel().catch(() => {});
  }
}

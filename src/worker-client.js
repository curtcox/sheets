import { executionProgress } from "./execution-progress.js";
/** A fresh worker per render makes cancellation and interpreter reset deterministic. */
export function runWorker(
  url,
  payload,
  {
    signal,
    timeout = 20_000,
    onProgress,
    label = "Calculation",
    initial = "Calculating",
    WorkerClass = globalThis.Worker,
    createWorker = () => new WorkerClass(url, { type: "module" }),
  } = {},
) {
  signal?.throwIfAborted();
  return new Promise((resolve, reject) => {
    const worker = createWorker();
    const progress = executionProgress({ label, timeout, onProgress, initial });
    let settled = false;
    let timer;
    const finish = (fn, value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      progress.stop();
      signal?.removeEventListener("abort", abort);
      worker.terminate();
      fn(value);
    };
    const abort = () =>
      finish(reject, new DOMException("Rendering cancelled", "AbortError"));
    signal?.addEventListener("abort", abort, { once: true });
    worker.onmessage = ({ data }) => {
      if (settled) return;
      if (data.type === "sheets:progress") {
        progress.update(data.stage);
        return;
      }
      data.error
        ? finish(reject, new Error(data.error))
        : finish(resolve, data);
    };
    worker.onerror = (event) =>
      finish(reject, new Error(event.message || "Worker failed to start."));
    timer = setTimeout(() => finish(reject, progress.error()), timeout);
    worker.postMessage(payload);
  });
}

const warmWorkers = new Map();
let warmJobId = 0;

/**
 * Reuse one idle warm worker per URL (keeping WASM compiled) while creating a
 * fresh interpreter context per job. Abort, timeout and errors terminate it.
 */
export function runWarmWorker(
  url,
  payload,
  {
    signal,
    timeout = 20_000,
    onProgress,
    label = "Calculation",
    initial = "Calculating",
    WorkerClass = globalThis.Worker,
    createWorker = () => new WorkerClass(url, { type: "module" }),
  } = {},
) {
  signal?.throwIfAborted();
  const key = String(url);
  let slot = warmWorkers.get(key);
  let worker;
  if (slot && !slot.busy) {
    worker = slot.worker;
    slot.busy = true;
  } else {
    worker = createWorker();
    const fresh = { worker, busy: true };
    if (!slot) {
      slot = fresh;
      warmWorkers.set(key, slot);
    } else slot = fresh;
  }
  const id = ++warmJobId;
  return new Promise((resolve, reject) => {
    const progress = executionProgress({ label, timeout, onProgress, initial });
    let settled = false;
    let timer;
    const drop = () => {
      worker.onmessage = null;
      worker.onerror = null;
      worker.terminate();
      if (warmWorkers.get(key) === slot) warmWorkers.delete(key);
    };
    const finish = (fn, value, terminate) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      progress.stop();
      signal?.removeEventListener("abort", abort);
      if (terminate) drop();
      else {
        worker.onmessage = null;
        worker.onerror = null;
        slot.busy = false;
        if (warmWorkers.get(key) !== slot) {
          if (!warmWorkers.has(key)) warmWorkers.set(key, slot);
          else worker.terminate();
        }
      }
      fn(value);
    };
    const abort = () =>
      finish(reject, new DOMException("Rendering cancelled", "AbortError"), true);
    signal?.addEventListener("abort", abort, { once: true });
    worker.onmessage = ({ data }) => {
      if (settled || (data.id !== undefined && data.id !== id)) return;
      if (data.type === "sheets:progress") {
        progress.update(data.stage);
        return;
      }
      data.error
        ? finish(reject, new Error(data.error), false)
        : finish(resolve, data, false);
    };
    worker.onerror = (event) =>
      finish(reject, new Error(event.message || "Worker failed to start."), true);
    timer = setTimeout(() => finish(reject, progress.error(), true), timeout);
    worker.postMessage({ ...payload, id });
  });
}

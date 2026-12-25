// This deployment's settings (fragment-kit.config.json), checked by the kit.
import settings from "../fragment-kit.config.json" with { type: "json" };
import { createConfig } from "../vendor/fragment-kit-v0.12.1/src/core/config.js";
import { cid } from "../vendor/fragment-kit-v0.12.1/src/core/cid.js";

export const config = createConfig(settings);
const { contentBase, serviceBase } = config.hashbin;
const contentHosts = [contentBase, serviceBase].map((base) => new URL(base).hostname);

/** Where saved content is read from. */
export const contentURL = (id) => contentBase + id;
/** The CID in a bare CID or a link to the configured HashBin or 256t host, else null. */
export const contentCID = (value) => cid(value, contentHosts);

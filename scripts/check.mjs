// Everything that needs no browser and no network. ESLint parses every script, so it
// is the syntax check as well as the architecture check (eslint.config.mjs).
import { spawnSync } from "node:child_process";
const lint = spawnSync(process.execPath, ["node_modules/eslint/bin/eslint.js", ".", "--max-warnings=0"], { stdio: "inherit" });
if (lint.status) process.exitCode = 1;
else console.log("Syntax and architecture rules OK.");

// New copied blocks fail; the ones already there are listed in the baseline, which
// `npm run check:copies -- --update-baseline` rewrites after some are removed.
const copies = spawnSync("npm", ["run", "--silent", "check:copies"], { stdio: ["ignore", "pipe", "inherit"], encoding: "utf8" });
if (copies.status) { console.error(copies.stdout); process.exitCode = 1; }
else console.log("No new copied code.");

const sizes = spawnSync(process.execPath, ["scripts/check-file-sizes.mjs"], { stdio: "inherit" });
if (sizes.status) process.exitCode = 1;

const tasks = spawnSync(process.execPath, ["node_modules/todo/scripts/tasklines.mjs", "check", "--strict", "TASKS.md"], { stdio: "inherit" });
if (tasks.status) process.exitCode = 1;

if(!process.exitCode){
 const{verifyManifest}=await import('../vendor/fragment-kit-v0.12.1/tools/vendor-sync.mjs');
 const{offlineManifest}=await import('./offline-assets.mjs');
 const{renderGallery}=await import('../vendor/fragment-kit-v0.12.1/tools/render-gallery.mjs');
 await verifyManifest('vendor/fragment-kit-v0.12.1');await offlineManifest('.',true);await renderGallery('gallery.config.mjs',true);
 const catalog=spawnSync(process.execPath,['scripts/gallery-catalog.mjs','--check'],{stdio:'inherit'});if(catalog.status)process.exitCode=1;
}

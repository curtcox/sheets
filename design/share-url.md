# Remote raw-source loader (`SHARE-URL`)

`?url=<https-url>` resolves **SHARED-07** (field-report item 9). Opening a Sheets
address with `?url=` fetches a raw UTF-8 source document once, infers its format
from the URL extension when no format/profile override is given, and immediately
converts the loaded text into an ordinary embedded source snapshot (`?compressed=`
or `#src=`) so subsequent edits, reloads and shares do not depend on the mutable
remote host.

## Contract

- **Precedence:** `CID → project fragment → fragment source → query source → ?url= → ?example= → starter`.
  Existing single-document links (CID, `#v1.`, `#project=`, `#src=`, `#h1=`,
  `?doc=`, `?compressed=`, `?example=`) are unchanged.
- **Allowed targets:** absolute `https://` URLs without embedded credentials,
  at most 2,048 characters. Same-origin `http://localhost` / `http://127.0.0.1`
  is permitted only when the page itself runs on that local HTTP origin.
  `javascript:`, `data:`, `file:`, `blob:` and cross-origin `http:` are rejected.
- **Anonymous bounded fetch:** requests use `credentials: "omit"`,
  `referrerPolicy: "no-referrer"`, `cache: "no-store"`, `redirect: "follow"`, and
  a 15-second deadline. Opaque responses and redirects to disallowed schemes or
  credentialed URLs are rejected.
- **Size and text validation:** both `Content-Length` and streamed body bytes
  enforce the 5 MiB limit (cancelling the stream immediately on overflow).
  Obvious binary media types (`image/*`, `audio/*`, `video/*`, `font/*`,
  `application/pdf`, `application/zip`, `application/gzip`, `application/wasm`),
  NUL bytes and invalid UTF-8 are rejected.
- **Format, profile and run gates:** explicit `?format=`, `?view=`, `?profile=`
  and `?run=0` apply as usual (invalid profiles fail before any network fetch).
  Under `Auto` with no explicit profile, a registered filename extension on the
  final (or requested) URL selects that format.
- **Snapshot conversion:** after loading, `persist()` scrubs `?url=` (already in
  Fragment Kit's `staleKeys`) and writes an embedded source snapshot (`?compressed=`
  or `#src=` above 7,000 characters). If the source compresses past the
  1,000,000-character URL bound, the existing download notice applies while the
  loaded source stays in the editor.
- **Failures and cancellation:** HTTP errors, CORS/network errors, timeouts,
  oversized payloads and invalid text report clear diagnostics in `#render-status`
  and `#preview` without loading starter text or overwriting the failed `?url=`.
  Editing or navigating aborts any in-flight load so stale responses never apply.

## Boundaries

`?url=` fetches one raw source file; it does not import `.sheets.json` project
bundles, follow includes or cache remote responses in offline app files.
Because remote URLs are mutable and subject to browser CORS rules, share the
converted snapshot link (or save to HashBin) when you need a reproducible link.

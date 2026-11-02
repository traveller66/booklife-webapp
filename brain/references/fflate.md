# fflate

The library that writes the zip an export is saved as (`frontend/src/lib/zip.ts`,
step 34). The one place it is called; the rest of the export is BookLife's own
code.

| | |
| --- | --- |
| **Package** | `fflate` 0.8.3 (`frontend/package.json`, a runtime dependency) |
| **Licence** | MIT. _Checked 2026-11-01, read from `node_modules/fflate/package.json` (`"license": "MIT"`) and `npm view fflate license`._ |
| **Dependencies of its own** | None. _Checked 2026-11-01 from the installed package: no `dependencies` field._ |
| **Size** | About 8 kB gzipped for the whole library; the export uses `zipSync`, `unzipSync` (tests only), `strToU8` and `strFromU8`. _Inferred from the published build; not measured here._ |
| **Where it runs** | In the browser, synchronously, on the page: no worker, no `eval`, nothing the site's Content-Security-Policy refuses (the journey in `e2e/export.spec.ts` runs under the live policy's rules and a refusal would fail it). |
| **Source** | <https://github.com/101arrowz/fflate> |

## Why this one

A browser can save one file, and a zip is the one archive every system
opens as a folder. Writing a zip by hand (the store-only kind, no
compression) is about a hundred lines of headers and a CRC table and was
the alternative; a maintained, dependency-free MIT library that also
compresses was the better trade, and it is small enough to read.

## If it is ever replaced

Only `frontend/src/lib/zip.ts` calls it. The tests read the zip back with
`unzipSync` (`zip.test.ts`, `ExportPage.test.tsx`, `e2e/export.spec.ts`), so
a replacement must either keep those or be read back another way.

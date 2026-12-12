# Third-party components and their licences

Built from `package-lock.json`, not from an installed `node_modules` and not
from memory. The difference matters: an inventory taken from `node_modules`
once recorded 43 versions that were not in the lock file and a package that
had been installed outside the dependencies. The lock file is what another
person actually gets with `npm ci`.

Machine-readable list of all 653 packages: `docs/legal/third-party-licenses.csv`.
To rebuild it:

```bash
node tools/dev/license-inventory.mjs --write
```

`tests/guards/licenses.mjs` fails the run if the saved inventory no longer
matches the lock file, so the list cannot go stale silently. Dependabot pull
requests change the lock file and therefore always need this command run on
their branch before they can pass.

The `shipped` column in the CSV separates what goes to the server and into
the app (188 packages) from development tools (465). The lock file lists
builds for every platform, so one library can appear several times; that is
more complete than a list for one machine and safer for a legal review.
Development tools are never handed to anyone, so their licence obligations
are different.

## Licences at a glance

| Licence | Packages | Nature |
|---|---|---|
| MIT | 544 | permissive; keep the licence text |
| Apache-2.0 | 42 | permissive, patent clause; a NOTICE is needed |
| ISC | 21 | permissive, like MIT |
| MPL-2.0 | 14 | file-level copyleft |
| LGPL-3.0-or-later | 10 | copyleft with the right to relink |
| BSD-2-Clause | 7 | permissive |
| BSD-3-Clause | 4 | permissive |
| Apache-2.0 AND LGPL-3.0-or-later (AND MIT) | 4 | sharp builds for Windows and wasm |
| CC-BY-4.0 | 1 | data; attribution required |
| other | 6 | 0BSD, CC0-1.0, BlueOak-1.0.0, Python-2.0, two dual licences |

## What to show a lawyer separately

The other licences in the list are permissive and rarely raise questions.
These four entries are the only ones whose terms go beyond "keep the text".

**`mediabunny` 1.55.7 — MPL-2.0, shipped.**
Parses and writes media containers; used when recording sound.

MPL-2.0 is file-level copyleft: our own code does not have to be opened. The
duty is not just "publish your changes", though: section 3.2 of the MPL
requires that when covered software is distributed in executable form, the
recipient can get the corresponding source code of the library and is told
how, whether or not it was modified.

For us this means: the library ends up in the site's client bundle, so the
distribution should say where to get the source of mediabunny at this
version. The library has not been modified, so there are no changes of ours
to publish.

**`@img/sharp-libvips-*` 1.3.4 and `@img/sharp-win32-*` 0.35.5 builds —
LGPL-3.0-or-later (the Windows builds together with Apache-2.0), shipped.**
A binary build of libvips; it arrives transitively with image processing in
Next.js. There are fourteen of them in the lock file, one per platform, all on
the same terms. The LGPL requires that the recipient can replace the library
with their own version and that the library's source code is available. The
library is loaded as a separate module and has not been modified.

**`caniuse-lite` 1.0.30001810 — CC-BY-4.0, shipped.**
A browser-support database. The only condition is attribution.

**`lightningcss`, `axe-core`, `argparse` — MPL-2.0 and Python-2.0,
development only.** Not shipped and not handed to anyone.

## Not from npm

- **Android.** `androidx.webkit` 1.12.1, `androidx.media3` 1.5.1 (exoplayer,
  session, hls) — Apache-2.0. `com.google.firebase:firebase-messaging` from
  firebase-bom 33.7.0 — distributed under the Firebase and Google APIs Terms of
  Service; it is a Google service, not just a library.
- **Windows.** The studio is built on Microsoft Edge WebView2; distribution
  terms are set by Microsoft (WebView2 Runtime Distribution Terms). The studio
  code itself, `desktop/client.cpp`, is our own.
- **Fonts.** Manrope and Lora — SIL Open Font License 1.1, served by our own
  server through `next/font/google`.
- **`vendor/shadcn-tailwind-4.13.0.css`** — a vendored copy of the shadcn/ui
  styles, MIT. The licence text sits next to it:
  `vendor/shadcn-tailwind-4.13.0.LICENSE.md`.
- **Licence texts inside the shipped builds.** The APK contains no separate
  LICENSE/NOTICE/OFL files. For MIT and Apache-2.0 this is a reason to check
  how the notices reach a person inside the app: the CSV with licence names is
  an internal document, not a notice to the recipient. This has not been
  checked yet.
- **FFmpeg** on the server is not shipped with the product: the maintenance
  script installs it from the Ubuntu repository and it runs as a separate
  program. If the product is ever handed over together with an FFmpeg build,
  its licence terms (LGPL or GPL depending on the build) will need a separate
  review.

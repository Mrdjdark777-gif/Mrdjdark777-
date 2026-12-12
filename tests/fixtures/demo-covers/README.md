# Demo covers

Four images cut out of `REFERENCE-APPROVED.png` — the sheet the owner sent —
serve one purpose: to see the new interface with real photographs and compare
it with the reference. The package's ASSETS.md explicitly allows this: "own
demo assets are acceptable for development, noted in the report, not in
production".

Only `tests/sweeps/design-preview.mjs` puts them into its temporary database.
They never reach the app: they are not in `public/`, the server does not serve
them, and in production covers come from the author's publications. Once the
author has his own photos, these files are no longer needed.

The resolution is low (the source sheet is about 220 px per phone), so they are
soft when enlarged. That is enough to compare composition; they are unusable as
production assets.

`tall-lake.jpg` is the same lake photo cropped to a tall 2:3 cover (720×1080).
The author's covers can be tall posters, while every other file here is wide:
with them it was not visible that the player photo stuck out of its frame on a
tablet. `tests/sweeps/check-all-phones.mjs` uses it.

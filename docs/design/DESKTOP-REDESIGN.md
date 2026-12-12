# PC site redesign (October 2026)

The basis is the "TrueThrills-Desktop-Redesign" package the owner handed over
on 11 October: a brief and a CSS draft. The package is a brief, not finished
code: the draft's classes (`tt-*`, `data-tt-desktop`) were not copied into the
project; its rules were spread over the real components of the PC site
(`components/studio/desk-*.tsx`, `components/studio/desk.css`).

This file records what was accepted from the package, what the owner decided
differently, and the order of work. Do not reverse the owner's decisions
without his word.

## Owner's decisions (12 October)

| Question | The package proposed | Owner's decision |
|---|---|---|
| Support | a "Support True Thrills" block at the bottom of the home page and a beating heart on the home page, in the player and on the live screen | **do not bring back**: only the heart at the top right stays, without animation (decision of 9 October still stands) |
| Catalogue on the home page | one "New on True Thrills" block with filters instead of shelves per section | **accepted** |
| Card size on the home page | always 220–260 px, the row can be scrolled | **the whole row on the first screen**: cards grow while the row fits the window (about 175 px at 1920×945, up to 260 px on tall windows) |
| Order of work | one package | **three rounds**, each followed by checks, screenshots and a server update |

## Owner's corrections after the first round (13 October, from a screenshot of his monitor)

| Owner's remark | What was done |
|---|---|
| "When I start the player the icons become much smaller" | tile size is computed without the player; with the player the page scrolls by its height |
| The All / Audio / Video / Stories / Archive filters to the right of "New" — "why, if they are on the side" | removed |
| An author sign-in in the site settings is not needed: there is the Windows program | the sign-in stays only in the Windows program; `/login` works, password guessing is limited by the server |
| Sections "move to the centre of the screen so they are clearly visible" | sections are in the centre of the top bar (the owner chose among three options); the channel mark, the app with QR and the social links stayed on the left |
| In the sections a large episode "half the screen" | the large episode's cover is smaller, in its own proportion; the title is smaller |
| "New" — centred, no more than 7–8, no carousel or arrows | one centred row, no more than eight tiles; as many as fit the width are visible |

## The "finished" home page (13 October, evening)

The owner asked not for options but for a well-thought-out solution. What was
wrong and what was done:

| Problem | Solution |
|---|---|
| The search field in the top bar "stuck on the side just because"; on the home page people have nothing to search for — the channel is small and they do not know titles | no search in the top bar; each section (Audio, Video, Stories) has its own search in the filter row |
| The left column was empty — only the QR and social links, "dull and sad" | no side menu. The channel mark is on the left of the top bar; the app is an "App" button on the right (a pop-up with the QR code) and a band under "New"; social links are in the same band |
| The QR code was plain black and white | branded: round dots, finder marks with turquoise, the logo in the centre, a light plate with a glow. Error correction H; readability is checked by decoding a screenshot. On 13 October the owner pointed his phone camera at the code on the site and the APK downloaded |
| Under the cover a big song title and a small "MUSIC · 05:23" — unclear what it is and what to do | on the cover: a "Listen" button ("Watch", "Read", "Continue") and "Share" in the lower left; under the cover a single description line. The title stays for screen readers |

The app band only tells the truth about the app: sound with the screen off
(Media3), notifications about live streams and episodes, no ads and no
registration.

The cover became wider: there is no side menu, it takes the full content width
(up to 1680 px), the frame is still 4:1 and the image is not cropped.

## Sections (13 October, night)

| Owner's remark | What was done |
|---|---|
| "Audio": the huge "Latest" panel "not needed for now, remove it completely" | it is gone from "Audio": search, filters and the grid of all episodes straight away |
| Tiles and the section search could be bigger | tiles from 220 px, search 340 |
| "Share" on every tile "looks messy" | no tile has it anywhere; sharing is in the player, on the home cover, on a section's large card |
| "Video": the panel is huge, the poster is not the app's proportion | all video covers are 4:5, as in the app; the large card follows the cover size, no wider than 1040 px |
| "Get the app" in the footer is superfluous | not there on the PC: there is "App" at the top and the band with the QR code |

The owner did not touch "Stories" — the large card stayed there (same 4:5
proportion). The next step was the reader.

## The reader on a PC and search in sections (13 October, night)

| Owner's remark | What was done |
|---|---|
| The "Latest" card in "Stories" is "too stretched" | more compact: cover up to 190 px, card sized to content, no wider than 860 |
| "Video" and "Stories" have no search; in "Audio" it is short | search in every section always, even with one episode; wider — up to 460 px |
| The reader has no ✕ to leave it | a ✕ on the right of the header; Escape still closes |
| Text in a narrow column in the middle, huge gaps between lines, pressed against the top; the model is the LitRes reader | a book layout on the PC: two full-width columns with margins, justified text, first-line indent, paragraphs without blank lines, line height 1.38, top and bottom margins |
| The bookmark, contents and settings buttons are small | 48 px, icons 24 |
| "Sideways" in the settings is unclear | the PC has no such setting: always a spread. It stayed on phones and tablets |

Live and the background — see below.

Lines like "her could be / seen." were not the reader's fault: the story text
was copied from a PDF with a line break at the end of every line of the page,
and each line became a paragraph. Now the reader joins a line to the previous
one when the sentence clearly has not ended (the previous line has no
sentence-ending mark and this one starts with a lowercase letter); it never
joins across a blank line. The text in the database is unchanged. This works
on the phone too.

The first-screen cover did not change: 4:1, 2400×600, full width. The owner
approved it on 9 October; the package also asks to keep it.

## Rounds

1. **Home page, sections, cards, background** — done on 12 October, corrected
   on 13 October (see above):
   - one "New on True Thrills" row instead of shelves per section;
   - on the evening of 13 October — the home page without a side menu, the
     action button on the cover, the branded QR code, search in sections;
   - each episode appears once in the row; the cover episode is not repeated;
   - a card is one surface with a quiet light edge and a soft shadow, rising
     3 px under the mouse. The type label is centred at the top;
   - cards had "Share" on 12 October; on 13 October the owner asked to remove
     it (see "Sections");
   - a live recording without a chosen type is labelled "Live recording", not
     "Podcast";
   - search shows all matching episodes, not one row;
   - the grid background was removed from sections on 12 October; on
     14 October the owner brought it back on every PC page (see "Background
     and live").
2. **Expanded player with a queue** — the next round; the owner has not
   started it.
3. **Live** — done before the player, at the owner's request on 14 October
   (see "Background and live").

## What was not taken from the package, and why

- The Literata font for headings: the "serious serif" role is already taken by
  Lora (see `app/layout.tsx`). Lora was chosen for the Romanian ș and ț, and
  replacing it would change the phone's look too.
- Content width 1840 px: it stayed 1680 px. This only affects monitors wider
  than 1944 px, and there the cover already sits centred as a card.

## Checks

- `tests/browser/desk-layout.mjs` — the PC shell, sections in the top bar, the
  first screen, the "New" row (centred, up to eight, the same size with the
  player), "Share" only on the cover and never on tiles, author sign-in only in
  the program, the large episode's size, the grid background on every page,
  the reader as a spread, the live page layout. The new checks were run by
  mutation.
- `tests/browser/surfaces.mjs` — separation of surfaces.
- `tests/sweeps/design-preview.mjs` — the phone layout lock: work on the PC
  does not move it.

## Background and live (14 October, night)

| Owner's request | What was done |
|---|---|
| "Make the site background the same as on the phone, even on the home page" | the PC has the same grid background (`KineticGrid`) and the same background colour as the phone, on every page including home. The grid had been removed on 12 October following the redesign package; the owner's decision overrides that |
| The live page "has the same layout as on the phone, lots of space everywhere with nothing useful" | two columns: on the left the live card — a smaller lamp circle, the state in words ("No live stream right now" or the stream title), "Listen live", volume, "Share", support; without a stream a compact breathing hint under the text. On the right the live archive, open straight away, with search; during a stream, comments above it if the author enabled them |

The live states (no stream, connecting, playing, paused, error) are the same as
on the phone: `lib/live-stage.ts` decides them. Recordings in the PC archive
have no "Share" icon — the same rule as for tiles.

## Sections without "Latest" (14 October, morning, from a screenshot of the owner's monitor)

| Owner's remark | What was done |
|---|---|
| "The notion of 'latest' must be removed everywhere… keep only the list of content" | no section has a large card: "Video" and "Stories", like "Audio", show search, filters and the grid of all episodes, newest first |
| "The search bar must be longer and taller than the content tiles, the same as on the Audio tab" | search above the grid, identical in all sections: up to 560 px long, 48 high |

## Live: the archive as a showcase (14 October, day)

| Owner's request | What was done |
|---|---|
| The live page "is the poorest" — "make the live archive like the list on the Music tab, with covers and descriptions visible… below, in its own column… in the same style as the other pages" | one full-width live card at the top: the lamp circle, the state with "Listen live" and "Share", on the right comments during a stream or breathing without one, and support. Below, "Live archive" as a section like "Audio": search across recordings, sort order, 4:5 tiles with a cover, the "Live recording" label, the title, two lines of description, date and duration; tiles in a row have the same height |

This replaced the two-column live layout from the night of 14 October.

Corrections the same day, from a screenshot of the owner's monitor:

| Owner's remark | What was done |
|---|---|
| The breathing circle and the breathing hint are "far apart… unclear what it has to do with anything" | without a stream the breathing hint sits under "No live stream right now", next to the circle; support is in line with it. The right column exists only during a stream (comments and support) |
| Recording tiles "a bit smaller so they fit on the screen" | tile width is computed from the window height: the live card and the first row of recordings fit on the first screen entirely; the row fills the width exactly. The archive heading, search and sort order are on one line |
| "Responsive, so it looks the same on any display size" | the circle, margins and gaps grow with the window height; on a low window (up to 760 px) the subtitle under the heading is removed and the tile description takes one line. Checked at 1366×657, 1536×730, 1920×945, 2560×1305 |

## Tab title, installation, "Continue" (14 October, evening)

| Owner's request | What was done |
|---|---|
| Next to the address "studio and podcasts" is "so-so" | "True Thrills — Survive at any cost", capitalised (owner's choice); in Ukrainian, Romanian and Italian with the same meaning |
| A hint on how to install the app — "at the top, where the 'App' button is, nowhere else" | in the "App" pop-up under "Download" there are three steps: open the file, press "Scan" in "Play Protect", allow installs from this source. It is not in the app band on the home page |
| "Continue" and the time on the cover — "make it possible to close… a small ✕, fitting into the button" | a ✕ inside the button at its right edge, in the button's colour; pressing it clears the stopping point and the button says "Listen" again. On both PC and phone |

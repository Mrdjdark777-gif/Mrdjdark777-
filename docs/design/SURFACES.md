# True Thrills surfaces: who gets which screen

One site serves several different "surfaces". This file records the contract:
which surface gets which shell, and how it is detected. The contract is
enforced by `tests/browser/surfaces.mjs`. If you change the code that detects
a surface, change this table first, then the code, then the check.

## Table

| Surface | Detected by | Shell (`.app-shell`) | Navigation | "Get the app" |
|---|---|---|---|---|
| Listener on a phone | screen narrower than 1024 px | `is-listener` (plus `is-immersive` on the home page) | bottom bar | yes, unless inside the APK |
| Listener on a touch tablet | touch without a mouse; tablets scale like phones (`TABLET_AS_PHONE` in `app/layout.tsx`) | `is-listener` | bottom bar | yes |
| Listener on a PC in a browser | width from 1024 px **and** a mouse (`hover: hover`) | `is-desk`: the "Sound Studio" site | top bar: channel mark on the left, sections `.desk-tabs` in the centre, buttons on the right; no side menu; player as a bar at the bottom | yes: the "App" button in the top bar and the band under "New", with a QR code for the phone |
| Listener in the Windows program (not signed in) | as above, plus `window.chrome.webview` | `is-desk` | as above | **no**: the person is already in the program |
| Author on a PC (browser or program) | owner signed in, width from 1024 px and a mouse | `is-author` | studio side panel; in the program also the program menu `.shell-menu` | no |
| Author on a phone | owner signed in, screen narrower than 1024 px | `is-author` | bottom bar | no |
| Android app | `window.TrueThrillsNative` | like a phone | bottom bar | no; sound plays in the native Media3 player |

## Where this lives in the code

- `hooks/use-wide-screen.ts` — `WIDE_SCREEN_QUERY = '(min-width: 1024px) and (hover: hover)'`.
- `hooks/use-desktop-app.ts` — the Windows program (WebView2).
- `lib/native-client.ts` — `hasNativeClient()`: the Android app.
- `app/studio.tsx`:
  - `author = isOwner && !audience` — the author, unless "listener view" is on;
  - `wide = wideScreen && author` — the studio on a PC;
  - `desk = wideScreen && !author` — the PC site, listeners only;
  - shell class: `author ? 'is-author' : desk ? 'is-desk' : 'is-listener'`.
- `components/studio/desk.css` — every rule for the PC listener. Each rule
  starts with `.is-desk` or a `desk-*` class, so it never touches the phone or
  the studio.
- `components/studio/desk-nav.tsx` — the PC top bar (`DeskBrand`, `DeskTabs`,
  `DeskAppButton`) and the app band (`DeskAppBand`); `desk-home.tsx` — the PC
  home page; `app-qr.tsx` — the branded QR code.

## Separation rules

1. Only a listener with a mouse and a screen from 1024 px gets the PC shell
   (`.desk-tabs`, `desk-*`). The author's page has no listener navigation at
   all: neither visible nor hidden by a style.
2. Only the owner gets the studio. "Listener view" in the studio shows the
   listener shell for the same screen.
3. Inside the Windows program the app is not offered for download. The author
   sign-in in settings, conversely, exists only in the Windows program: not in
   a browser, neither on a phone nor on a PC (owner's decision of 13 October).
   The `/login` address remains; password guessing is limited by the server.
4. Windows on top of the PC shell close on Escape:
   - the reader first closes an open panel, then itself;
   - video: on opening, focus stays on the window, not inside the YouTube
     player, otherwise Escape goes to YouTube;
   - the support window.

   All three sit above the top bar with the sections.
5. On every surface and in every section (home, audio, video, stories, live,
   settings):
   - no horizontal scrolling;
   - an episode card's buttons do not stick out of the card;
   - the page has no errors.
6. The phone layout is pinned in `tests/fixtures/layout-lock.json`. Work on
   the PC must not move it (see `CLAUDE.md`).

## What the check found when it was introduced (October 2026)

- The reader did not close on Escape on a PC.
- The video window did not close on Escape: focus went inside the YouTube
  player.
- In the PC catalogue (1024 and 1440 px) the "Share" button stuck out of the
  card.
- For the author on a phone the "Pin" and "Delete" buttons went off the edge
  of the screen.

All four are fixed. Each fix was verified by mutation: without it the check
fails and names the breakage.

## The author's prompter

The «Суфлёр» section (`/?view=prompter`) belongs to the author only.

- **PC:** a seventh item in the studio side panel, shown when `wide`. The
  phone's bottom bar keeps its six items.
- **Tablet by the camera:** a touch tablet gets the phone shell, so it opens the
  prompter by link, not from the bar. The QR code in the section leads to
  `/?view=prompter&screen=1`: the reading screen opens at once and follows the
  PC. Without a session the page goes to `/login?to=prompter` and returns to the
  prompter after sign-in. This adds no sign-in button for listeners.
- **Reading screen:** `.tt-prompter` in `document.body`, above everything. While
  it is open the studio is moved off-screen and its animated background is not
  rendered, because both took frames from the text.

How it works:
- `lib/prompter.ts` — the script format, the time of every word and stop, the
  path of the text. No DOM.
- `lib/prompter-relay.ts` — the shared position in server memory. A screen keeps
  one request open (up to 20 s) and gets a command at once.
- `app/api/prompter/route.ts` — owner only, reads included: these are texts of
  films that are not out yet. Never put a real script into the repository, its
  tests or fixtures.
- Both screens compute the place from the same time, so different letter sizes
  still show the same word.

Checked by `tests/unit/prompter.mjs`, `tests/integration/prompter.mjs` and
`tests/browser/prompter.mjs`.

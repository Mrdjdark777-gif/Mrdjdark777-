# True Thrills — unified update, home depth, 29 September 2026

> English version of the original Russian record. The original text: [`docs/audits/HOME-DEPTH-2026-09-29.md` at commit 7a10ef6](https://github.com/Mrdjdark777-gif/Mrdjdark777-/blob/7a10ef6/docs/audits/HOME-DEPTH-2026-09-29.md).

Base: d863ce0e288649bb3bfa22fc190726a0b5bb6348, `design/six-screens`. The
package was full app files plus an installer; it replaced the earlier
Unified-Update and Reading-Player-Update archives.

## Home page

The poster keeps the 4:5 proportion and the top crop accepted from Claude. Its
width on a phone is `min(100%, 344px, 42svh)`, its height about 52.5% of the
window or less: 344×430 at 390×844, smaller on short phones. Margins, a 28 px
radius, a soft shadow. The home page may scroll: text and buttons are not
squeezed to fit everything on a small screen.

The square glow came from large coloured shadows clipped by the tight carousel
area. Now the carousel has 12 px of room above and 22 px below; shadows are
neutral and compact; the outline and inner highlight follow the 26 px radius. A
slight tilt only on mouse hover, a soft press on tap; reduced-motion turns the
motion off. No constant rotation, gyroscope or extra WebGL. Existing handlers
and haptics did not change.

With a missing or broken cover the real title is visible again. The colour
scheme is kept. Choosing a focal point of a cover in the studio is a possible
next step and was not implemented.

## Earlier stage included

Claude's changes up to d863ce0, including the shimmer and the removal of the
build stamp, were kept. Included: the full-screen reader with a turquoise bar,
the previously fixed sliders, safe areas and page turning; the animated heart
in the player, podcast share buttons, counters of story opens and podcast starts
in the studio. The counters do not mean unique listeners or completed reading;
video is not counted.

## Checks and limits

The targeted `test:home-depth` check uses the real built interface and test API
responses at 320×568, 360×640, 390×844, 412×915 and 1024×573: poster geometry,
button accessibility, no horizontal overflow, the carousel, focus,
reduced-motion, a broken cover. Preview screenshots use test content, not the
published server.

The full `test:design` was started on an earlier pass but did NOT finish
successfully at the time (a native better-sqlite3/Node failure and then waiting
for the support button). Reference images were updated only for the 360/390
home page; the rest were kept. Claude had to run the full set in a working
environment (it has since been green in CI).

Real Android, Windows and server were not checked. No new APK/EXE was built.
The installer checked hashes, stopped on unknown changes, ran the checks, pushed
the commit and checked the server's `ExpectedCommit`. An automatic rollback on
any error was not promised. Update outside a live stream.

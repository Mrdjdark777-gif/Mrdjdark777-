# True Thrills covers: what to prepare and at what size

A short everyday guide. Plain language first; at the end, ready-made prompts
if you make the image with an AI generator.

## In short

| What | Value |
|---|---|
| Format | **JPEG**, quality 85–90 |
| Aspect ratio | **4:5**, portrait |
| Size | **1080 × 1350** pixels |
| File weight | 300–600 KB (the app's limit is 12 MB) |
| Colour profile | sRGB |

Use PNG only when you need transparency. For a photo it weighs three times as
much and adds nothing.

## The main rule: the central square

The same cover is shown in different places in the app, and not all of them
are rectangular:

- **the live circle and the recording circle** show only a circle from the
  middle;
- **the small cover in the collapsed player** is a circle too;
- **the cover in the Android notification shade**, when sound plays with the
  screen locked, is a square.

Therefore:

> **Keep the essential — a face, a figure, an object — inside the central
> 1080 × 1080 square.** Anything outside it will not be seen in the circle or
> in the notification.

## What covers the cover, place by place

Measured on the live site on 20 December 2026 (phone 390×844, PC 1366×768 and
1920×1080) and checked against the code. All numbers are pixels of the
1080 × 1350 frame, counted from the top-left corner.

| Place | What is visible | What lies on top |
|---|---|---|
| "New" tile on the PC site | the whole cover | type label top centre (x 370–710, y 60–170); play button bottom right (x 860–1040, y 1160–1335) |
| "New" carousel on the phone (2:3 card) | the band x 90–990, sides cropped | type label across the top, y 0–280 |
| Lists "Audio / Video / Stories" | the whole cover | episode number on a dark band, bottom left, y 970–1350 |
| Player, phone upright and PC | the whole cover | nothing |
| Player, phone on its side | full screen, the middle band (y 425–925 on 844×390) | dark gradient and buttons at the bottom |
| Collapsed player, Android shade | a circle or square from the middle, y 135–1215 | the square's corners are lost in the circle |
| Phone home page when the episode has no poster | only the top 1080 × 504 | type label top left, "…" button top right |

So:

> **Keep the essential — a face, a figure, an object — inside x 90–990,
> y 280–970, and the most important detail inside the band y 425–925.** For an
> episode without a home poster, keep the face above y 500 as well.

Text on the cover is not needed: the title is printed next to the image
everywhere. If it is really wanted, keep it large and centred, inside y 300–700
and x 120–960.

A cover of another proportion is shown whole only in the player and in the
studio (with margins). Tiles and the carousel crop it to their own shape.

## Separately: the notification and live background

This is a different image, set once in the studio settings.

| What | Value |
|---|---|
| Format | JPEG |
| Aspect ratio | **16:9**, landscape |
| Size | **1920 × 1080** pixels |

It is shown in the background-playback notification and as the live
background when an episode has no cover of its own. The channel banner works.

## Separately: the cover for the PC site

Set in the studio on the home page, third column "Cover for the PC site". It
belongs to the episode chosen as the "Home page poster".

| What | Value |
|---|---|
| Aspect ratio | **4:1**, landscape |
| Size | **exactly 2400 × 600** pixels |
| Format | JPEG (quality 85–90) or PNG, up to 12 MB |

The first screen is responsive: the cover, the title and the "New" shelf fit a
window of any size.
- The frame is 4:1, full width. The "New" tiles adapt: from 104 to 176 points
  depending on the window height. On a low window the description is hidden
  and the heading is smaller.
- The 2400×600 image is never cropped.
- If there is not enough room even for the smallest tiles, the frame becomes
  lower, but never narrower than 5:1. The image stays whole, with a blurred
  copy of it at the sides.

Measured in October 2026:

| Screen | Cover |
|---|---|
| 1440×900 and above, 1920 at 125%, 2K, 4K, ultra-wide | exactly 4:1, full width |
| 1366×768 | 96% of the width |
| 1280×720 | 82% of the width |
| 1366×768 and 1280×720 with the player open | 80% of the width; "New" goes under the player by 33–73 points |

Two buttons lie on top, bottom left: the action button ("Listen", "Watch",
"Read" or "Continue") and "Share". Measured on 20 December 2026, in pixels of
the 2400 × 600 frame: x 40–380, y 485–560 on a 1920×1080 screen and
x 50–340, y 465–550 on 1366×768. **Keep the corner x 0–420, y 440–600 dark and
calm**; put the essential in x 480–1920. A title, if any, stays 5% away from the
edges.

The studio asks for exactly 2400 × 600 but does not refuse another size: the
image is then shown with margins. Without a 4:1 image the PC site shows the
home poster or the episode cover whole on a blurred background.

The easiest way to turn a square or 16:9 image into 4:1:
- place it whole in the centre at a height of 600;
- continue the sides with a darkened background or a blurred copy of itself.

That is how the "Не конец" ("Not the End") cover was made.

Prompt: generators write Cyrillic badly, so add the title afterwards.

```
Ultra-wide cinematic banner, aspect ratio 4:1, 2400x600.
Scene: [SCENE]. Main subject and an empty dark area for the title in the
central 60% of the width; left and right edges dark and calm (fog, shadow),
nothing important near the edges. Mood: tense, quiet, hopeful; night,
volumetric fog, one strong light source. Palette: near-black blue-green
(#101316) with teal highlights (#6FE7DE) and one small warm accent.
Photorealistic cinematic still, film grain. No text, no letters, no logos,
no watermark, no borders.
```

For Midjourney: `--ar 4:1 --style raw`.

## The calm-circle image

When there is no live stream, the "Live" screen guides 4-4-4-4 box breathing,
and in the middle of the circle there is an image you choose yourself. Set it
once in the studio, card "Calm-circle image".

| What | Value |
|---|---|
| Format | JPEG |
| Aspect ratio | **1:1**, square |
| Size | **1080 × 1080** pixels |

The circle is cut from the middle, its edges are darkened by a radial shade,
and **the OFF AIR caption lies over the centre** — about x 155–925, y 420–655
of the 1080 square (measured on a phone, 20 December 2026). So the centre must
be plain and dark enough for the caption, and the corners are not visible at
all. Pick something
you can look at calmly for a whole minute: water, fog, a level horizon. Harsh
contrast and fine detail get in the way of breathing.

## Live cover: where ON AIR goes

The live cover is uploaded in the same place as an ordinary one and stays
portrait — **1080 × 1350**: after the stream it becomes the episode cover in
podcasts. But on the live screen only **the circle inscribed in the central
1080 × 1080 square** is visible, and the ON AIR lamp glows on top of that
circle. So a live cover must be drawn around the lamp, otherwise the lamp
covers something you care about.

Frame 1080 × 1350. Live circle: centre **(540, 675)**, radius **540**; the
outer 32 pixels are taken by the metal rim. All values in pixels of this
frame:

| What | x | y |
|---|---|---|
| The ON AIR caption sits at | 179–901 | 567–783 |
| The board under it | 140–940 | 540–810 |
| The channel sign | 240–840 | 310–465 |
| The lantern above the sign | 470–610 | 180–295 |
| The main scene | — | 880–1215 |
| Visible only in the podcast list | — | 0–135 and 1215–1350 |

The caption is wider on a phone than on a monitor (on a monitor x 237–843,
y 583–767), so size the board by the phone numbers with a margin. The
caption's centre is always exactly at the circle's centre — **(540, 675)**: put
the board's centre there too, otherwise the caption will not sit in its
middle.

The lamp has no backing of its own at all: no background, no rim, no blur —
only letters with a shadow. The board in the frame itself is the frame, so it
must be dark enough for the text to read on it.

A ready-made layout with these numbers: `docs/design/live-cover-template.png`.

### Prompt for these pixels

```
Create a 1080x1350 pixel image — the live-stream cover of the True Thrills
channel.

The composition is given in pixels of the frame; follow it exactly.

The visible area is a circle centred at (540, 675) with a radius of 540.
Everything farther than 508 pixels from the centre is cut off: nothing
important may be there.

1. Chains: two chains run from the top corners of the sign straight up and
   reach the very top edge of the frame, y = 0. They do not break off, fade or
   dissolve in the fog — they are the only thing that touches the frame edge.

2. Lantern: x from 470 to 610, y from 180 to 295. An old kerosene lantern
   hangs on its own chain between the two chains of the sign. It is entirely
   in the frame and not cropped — a hard requirement; if it does not fit, make
   it smaller. A warm flame burns inside, shining down and lighting the sign
   below.

3. Sign: x from 240 to 840, y from 310 to 465. A wooden board on two chains;
   the wood is very old: grey-brown, weathered, with deep cracks along the
   grain, chipped edges, rust streaks from the nails and patches of moss. The
   words TRUE THRILLS large and the line LIVE STREAM smaller beneath — paint
   cream-gold, peeled and worn in places; the letters are legible but clearly
   many years old. The lantern light falls from above: the tops of the letters
   are warmly lit, the bottoms fall into shadow.

4. The board for the caption: strictly x from 140 to 940, y from 540 to 810.
   The size is exact; it must not be wider or taller — it fits exactly one
   line of text. Its centre is at (540, 675). The board is dark, even and
   completely empty: no lettering, nails, bolts, cross-bars or patterns. At
   the left and right edges it sinks into fog; no sharp vertical edges.

5. Main scene: y from 880 to 1215. A campfire on wet stones by the water, a
   boat, fog over the lake, a waterfall in the distance.

6. The bands y 0–135 and y 1215–1350 are background; nothing happens there
   except the chains.

Palette: deep blue-black #121619, cold mint-turquoise #6FE7DE in the fog and
on the water, warm orange only from the fire and the lantern.
Style: cinematic photography, night, dense layered fog, soft light, low
contrast in the shadows, light grain. No HDR, no neon, no 3D render, no
plastic gloss.
No people, watermarks, frames or any lettering other than the sign.
```

Scenes that fit this layout: a night pine forest with a fire by the water; an
abandoned station in fog; a mountain pass at dawn; a jetty on a lake; an old
van by the road at night. Generators often mangle letters — regenerate, or set
the sign yourself in an editor on top of the finished image.

## Where these numbers are also written

The app quotes the same 4:5 and 1080 × 1350 in the hint under the cover field,
and the cover cell in the list is built to them. `tests/sweeps/design-preview.mjs`
compares the three: if this guide, the hint and the layout drift apart, it
fails. Change the size in all three places at once.

## Is it the same on the PC, in the app and on the site

Yes, and by design it cannot be otherwise. The Windows studio and the Android
app are shells around the same site: the same CSS lays out covers in all three
places; there is no separate layout for the app. Native Android code touches
the cover in exactly one place — it passes the cover link to the playback
notification, and there the system itself crops the image to a square. Hence
the central-square rule above: it is not about looks, it is about the phone's
notification shade showing only the middle.

A cover of another proportion is not cropped in the studio and in the player:
they show it whole, with margins at the edges, which makes it obvious at once
that the image was not made for the right format. Tiles and the carousel do
crop it.

## Prompt for an image generator

Copy it whole and add the scene description at the end.

```
Vertical cover art, aspect ratio 4:5, resolution 1080x1350, sRGB, photographic,
cinematic documentary look.

Composition rules, follow strictly:
- Place the main subject between 8% and 92% of the width and between 21% and
  72% of the height; the face or key object between 31% and 69% of the height.
  The image is also cropped to a circle from the centre, so nothing important
  may touch the top or bottom edges.
- Keep the top 20% and the bottom 28% visually calm: interface elements cover
  them. No important detail, no faces there.
- No text, no lettering, no logos, no watermarks, no captions anywhere.
- No borders, no frames, no collage, no split screens.

Style:
- Muted, cold palette: charcoal, slate blue, deep green, cold grey.
- Natural light, soft haze or fog, restrained contrast, no HDR look.
- Film grain is welcome, heavy vignetting is not.
- Wild nature, roads, mountains, forests, water, lone human figure — scale of
  landscape over the person.
- Avoid: neon, purple gradients, oversaturated colours, glossy 3D render,
  stock-photo smiles, cluttered detail.

Subject:
```

For the notification and live background, replace the first two lines of the
same prompt with:

```
Horizontal banner art, aspect ratio 16:9, resolution 1920x1080, sRGB.
The centre must stay calm and uncluttered: text and controls are drawn over it.
```

## If you want a perfect image in the circle

Right now there is one cover, and the circle is always cut from its middle.
Cropping can only be avoided completely with a second image — a separate
square cover for the circle and the notification. That would be a separate
field when publishing; say if you need it.

## Test covers for checking live streams

The same world as the live cover, but a different scene: not a lantern with a
sign on chains, but a wooden tag on a rope hanging from a branch, and cold
night light instead of warm. That way a test cover is never mistaken for the
real one but stays in the channel's style.

Where the word goes is a requirement, not taste. During a stream the app
itself draws ON AIR in the rectangle x 179–901, y 567–783. So that band of the
frame must stay dark and empty, and the word TEST goes higher, on the tag.
Then both ON AIR and the loaded cover are visible during the stream.

Ask for one image at a time, changing only the VARIANT line.

```
Create a 1080x1350 pixel image — a test live-stream cover for the
True Thrills channel. The composition is given in pixels of the frame;
follow it exactly.

The visible area is a circle centred at (540, 675) with a radius of 540.
Everything farther than 508 pixels from the centre is cut off: nothing
important may be there.

1. Branch: a thick pine branch enters the frame from the top-left corner and
   stretches right to about x = 700, y around 150–250. It is covered in
   needles and frost and cropped only by the left edge of the frame.

2. Rope: an old, slightly frayed hemp rope with a knot hangs straight down
   from the branch. It holds the tag and does not swing.

3. Tag: x from 260 to 820, y from 300 to 470. A flat wooden board turned
   exactly toward the viewer, slightly uneven at the edge, the wood light and
   sun-bleached, with cracks and nail marks. On it, on two lines: TEST large,
   and the variant number smaller beneath. The letters are burned into the
   wood — dark, with a soft charred edge, deeper in places, fainter in others.
   No other words on the tag.

4. Dark band: x from 140 to 940, y from 540 to 810. An even deep shadow here —
   fog and water, no objects, no highlights and no sharp edges. The band must
   stay empty and dark enough: the app draws its caption over it.

5. Main scene: y from 880 to 1215. The variant's scene goes here.

6. The bands y 0–135 and y 1215–1350 are background; nothing happens there.

VARIANT — use one of three:
· 01, the number on the tag "01". Scene: a frozen lake, dark ice with cracks,
  a snow-covered shore, a faint aurora in cold mint-turquoise on the horizon.
· 02, the number on the tag "02". Scene: a rocky stream in fog, wet boulders,
  several thin waterfalls on a cliff in the distance, moonlight through fog.
· 03, the number on the tag "03". Scene: the entrance to a narrow gorge, a
  sandy path between sheer walls, dense stars above the gorge, very little
  light.

Palette for all three: deep blue-black #121619 as the base, cold
mint-turquoise #6FE7DE in the fog, on the water and in the sky. There is no
warm light in the frame at all — a night without fire.
Style: cinematic photography, night, dense layered fog, soft light, low
contrast in the shadows, light grain. No HDR, no neon, no 3D render, no
plastic gloss.
No people, watermarks, frames or any lettering other than the tag.
```

Generators mangle letters most of all. If TEST comes out crooked, do not
redo the whole image: regenerate, or type the word yourself over the tag; the
rest of the scene will be fine.

## Social networks

Covers for social networks are uploaded on the platforms themselves, not in the
studio. Only YouTube publishes exact numbers; TikTok, Instagram and Facebook let
you pick a frame or upload an image but do not state a cover size, so the
values below for them are the common practice: the size of the vertical video
itself. Checked on 20 December 2026.

| Platform | Size | Ratio | Notes |
|---|---|---|---|
| YouTube video | 3840 × 2160 recommended, at least 640 wide | 16:9 | JPG or PNG, up to 50 MB on a computer; verified account; the duration badge covers the bottom right |
| YouTube Shorts | 2160 × 3840 recommended, at least 640 high | 9:16 | set in YouTube Studio on a computer; a 16:9 thumbnail on a vertical video is replaced by an automatic 4:5 one on Home, Explore and Subscriptions |
| TikTok | 1080 × 1920 | 9:16 | picked when posting; the profile grid shows about 3:4 from the middle, the caption and buttons lie over the bottom and right |
| Instagram Reels | 1080 × 1920 | 9:16 | profile grid 3:4 (y 240–1680), feed 4:5 (y 285–1635) |
| Instagram photo post | 1080 × 1350 | 4:5 | the episode cover fits as is; the 3:4 grid trims about 34 px from each side |
| Facebook Reels | 1080 × 1920 | 9:16 | JPEG, sRGB |
| Facebook feed video | the video's own ratio; 1920 × 1080 for 16:9 | as the video | the YouTube thumbnail fits |

For a 9:16 frame, keep the essential inside x 90–990, y 300–1400 of 1080 × 1920
and letters no lower than y 1400 and no further right than x 930: that area
survives the 3:4 grid, the 4:5 feed and the platforms' captions and buttons.

Sources: [YouTube Help, custom thumbnails](https://support.google.com/youtube/answer/72431);
[TikTok Help, adding a video cover](https://support.tiktok.com/en/using-tiktok/creating-videos/editing-posting-and-deleting).

### Three source images per episode

| Source | Used for |
|---|---|
| 4:5, 1080 × 1350 | the site and apps, the Instagram photo post |
| 16:9, 3840 × 2160 | YouTube, Facebook video; the home poster 15:7 and the PC cover 4:1 are cut from it |
| 9:16, 1080 × 1920 | Shorts, TikTok, Reels |

From one 16:9 master frame all the site's landscape formats can be cut if the
essential stays in its centre: x 31–69%, y 28–72%. A 4:5 cover is cut from the
centre at full height; the 15:7 poster and the 4:1 strip at full width.

## Known gaps (20 December 2026)

- **On a wide studio window with a mouse the size hints are hidden.** One CSS
  rule in `app/globals.css` (from 1100 points wide) hides the small captions
  under every studio panel, while its comment speaks only of the links panel.
  Hidden this way: the calm-circle size (1080 × 1080), the notification
  background size (1920 × 1080) and the poster safe zone. The texts are in
  `lib/i18n` and show on a narrow window and on a phone. Not changed: it is
  visible on screen, so it waits for the owner's decision.
- **The episode editor hint says another ratio "will not be cropped"** — true
  for the player, not for tiles and the carousel.
- **The site has no link preview image** (`openGraph` is not set in
  `app/layout.tsx`), so links shared to Facebook or Telegram go out without a
  picture. The usual size for one is 1200 × 630 (1.91:1).

## Where and how the cover is visible now (December 2026)


| Place | How it is shown | What to keep in the safe zone |
|---|---|---|
| Card in "Audio / Video / Stories" | whole, 4:5 | everything is visible |
| Player, portrait | whole, 4:5, centred, background a blurred copy | everything is visible |
| Player, landscape | full screen, the middle of the cover | the band y 425–925 |
| "New" carousel on the phone home page | a 2:3 card, edges cropped, type label on top | x 90–990, below y 280 |
| "New" tiles on the PC site | whole, 4:5, type label top centre, play button bottom right | x 90–990, y 280–970 |
| Live circle, collapsed player, Android shade | a circle or square from the middle | the central square, 135–1215 vertically |

The home-page poster is a separate **1800 × 840** (15:7) file: shown whole
right under the logo; keep the essential within 90–1710 by width and 200–780
by height, with the top corners empty (the type label and the "…" button sit
there).

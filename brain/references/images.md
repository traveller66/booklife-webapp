# Photographs used in BookLife

Where every photo on the site came from, under what licence, and how it was
prepared. The originals are not in git (`tools/images/originals/`, several
MB each); the shrunk copies in `frontend/public/forest/` are.

*Checked: 2026-10-03.*

## Licence

All photos are from [Unsplash](https://unsplash.com) under the
[Unsplash License](https://unsplash.com/license): free to use for commercial
and non-commercial purposes, no permission needed, no attribution required
(we credit anyway). The licence does not allow selling unaltered copies or
compiling the photos into a competing service. Unsplash+ ("premium") photos
are **not** under this licence and were deliberately not used.

## The forest backdrop

Two photographs, both misty temperate rainforest in soft light, so they
read as one place on screens of different shapes.

| Use | Photo | Photographer | Original |
| --- | --- | --- | --- |
| Wide screens (landscape, ≥ 760 px) | [A forest with trees](https://unsplash.com/photos/E8euERG09gM) (a mossy glade in the Hoh rainforest) | Griffin Quinn | 5241 × 3485 JPEG, 4.0 MB |
| Phones and portrait screens | [Sunlight in misty redwood forest](https://unsplash.com/photos/GxFv5_1fDUY) | Zetong Li | 5451 × 8177 JPEG, 6.8 MB |

Downloaded 2026-10-03 from each photo's **Download free** button.

The wide photo was [Sunbeams stream through a misty redwood forest](https://unsplash.com/photos/iFTqbA-TGhs)
by Zetong Li (the phone photo's pair) until the evening of 2026-10-03, when
Rick and his wife chose the mossy glade instead: "a beautiful and mysterious
mossy forest glen", no hiker in it. Its original is still in
`tools/images/originals/` with the other candidates that were tried
(Unsplash `AR4WIzKcENU`, `8rBgJVTCu5Q`, `2YqLC-wehtE`), all under the same
licence, none shipped.

## How they are prepared

`npm run images` runs `tools/images/optimise.mjs` (uses the `sharp`
package, which is libvips; nothing leaves the PC):

- AVIF at quality 50 and WebP at quality 72, each at three widths
  (desktop 1280 / 1920 / 2560, phone 720 / 1080 / 1440). The largest file
  is the desktop 2560 WebP at 475 kB (moss and fern detail compresses
  worse than fog and trunks; the AVIF is 339 kB); every other file is under
  310 kB. The test budget is 520 kB a file. The browser picks one by screen
  size and format support.
- A 24-pixel-wide blurred WebP of each, inlined as a data URI, paints
  before the real photo arrives.
- `frontend/src/content/forest-images.ts` is written with the file list,
  sizes, placeholders and credits. The component and the tests read it, and
  a test fails if a file is missing, over budget, or not described there.

Re-run it after replacing an original. Commit the outputs.

## Why not load from Unsplash's CDN

The site's Content-Security-Policy allows images from the site itself only,
and BookLife promises that nothing a reader does sends anything anywhere
else. Hot-linking would hand every visitor's IP to a third party.

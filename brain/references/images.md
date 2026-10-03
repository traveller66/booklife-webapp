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

Two photographs by the same photographer, in the same forest and light, so
they read as one place on screens of different shapes.

| Use | Photo | Photographer | Original |
| --- | --- | --- | --- |
| Wide screens (landscape, ≥ 760 px) | [Sunbeams stream through a misty redwood forest](https://unsplash.com/photos/iFTqbA-TGhs) | Zetong Li | 8177 × 5451 JPEG, 6.3 MB |
| Phones and portrait screens | [Sunlight in misty redwood forest](https://unsplash.com/photos/GxFv5_1fDUY) | Zetong Li | 5451 × 8177 JPEG, 6.8 MB |

Downloaded 2026-10-03 from each photo's **Download free** button.

## How they are prepared

`npm run images` runs `tools/images/optimise.mjs` (uses the `sharp`
package, which is libvips; nothing leaves the PC):

- AVIF at quality 50 and WebP at quality 72, each at three widths
  (desktop 1280 / 1920 / 2560, phone 720 / 1080 / 1440). Every file is
  under 320 kB; the browser picks one by screen size and format support.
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

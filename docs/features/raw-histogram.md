# Raw-data histogram and stretch

Status: in progress
Date: 2026-10-11

## Goal

The histogram shows the real ADU distribution of the captured frame, not of the preview JPEG,
and the stretch works on the 16-bit sensor data. Until now both ran on the JPEG that NINA had
already auto-stretched, scaled and compressed: the histogram was an 8-bit luminance histogram of
that picture, and the "stretch" an 8-bit levels LUT on it, which could not recover what NINA's
stretch or the JPEG had clipped and posterised visibly.

## Scope

- Runtime modes: NINA and PINS (same plugin server on both).
- Surfaces: camera page, image history modal, Livestack page, flat assistant (last image).
- Backend: Touch'N'Stars plugin server, new `RawImageController` / `RawImageService` /
  `RawImageEncoder`. No Advanced API change.
- Platforms: browser, Android, iOS. The stretch runs in a worker with `OffscreenCanvas`, on the
  main thread where that is missing (older iOS WebViews).

## Non-goals

- No raw histogram for TPPA and focus images in the image modal (no source; button hidden).
- Livestack colour combinations of separate mono filters: the plugin aligns them internally and
  saves only a stretched PNG, so there is no raw data. OSC colour stacks are supported.

## Design

```
plugin: IImageData ─► full-res histogram (65536 bins/channel) + stats ─┐
                    └► superpixel debayer (OSC) ─► box downsample ──────┴► binary container (gzip)
app:    parseRawImage ─► histogramStore (stats, cumulative histograms, levels)
                      └► rawImageWorker: 65536-entry LUT per channel ─► JPEG blob for the view
```

The histogram and statistics are computed from the full-resolution data; the downsampled planes
only feed the preview, because averaging narrows the noise distribution.

### Endpoints (plugin server, `/api`)

| Route                                                | Source                                                                                                                   |
| ---------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `GET raw-image/prepared?maxDim=`                     | image NINA prepared last (`IImagingMediator.ImagePrepared`)                                                              |
| `GET raw-image/history?filename=&maxDim=`            | saved frame by file name (PINS fork history)                                                                             |
| `GET raw-image/history?index=&mean=&median=&maxDim=` | saved frame by history index, confirmed against mean/median (official Advanced API, which has no file name)              |
| `GET raw-image/livestack?target=&filter=&maxDim=`    | `<WorkingDirectory>/stacks/{target}-{filter}.fits` of the Livestack plugin; `RGB` = the three `R_OSC/G_OSC/B_OSC` stacks |

Errors are JSON `{ success: false, code, error }`. Codes: `no-image`, `file-not-found`,
`history-mismatch`, `invalid-filename`, `invalid-parameters`, `livestack-save-disabled`,
`livestack-rgb-unsupported`, `load-failed`, `internal-error`. A 404 without a code means the
plugin predates this feature (`unsupported` in the app).

### Region statistics (loupe)

Each route has a stats-only companion, `GET raw-image/{prepared|history|livestack}/region-stats`,
with the route's own source parameters plus `fx`, `fy`, `fw`, `fh`: left, top, width and height
of the region as fractions (0..1) of the frame. The plugin maps them to full-resolution pixels
(size rounded first, then position around the center, so a square keeps its pixel size) and
clamps them to the frame. It answers JSON `{ imageId, sourceWidth, sourceHeight, bitDepth,
isBayered, bayerPattern, region: {x, y, w, h}, stats: [{ channel, count, min, max, mean, median,
mad, clipLow, clipHigh, countAtMin, countAtMax }] }`, where `region` is the pixel rectangle it
measured. Color frames are measured on the raw CFA samples, so R/G/B are the sensor's own pixels
with both green sites pooled (G `count` is twice R/B); mono frames get one row. Errors are the
same JSON as above, plus `invalid-region` and `region-outside-image` (400). Plugin 1.6.4.0 took
the region in pixels (`x`, `y`, `w`, `h`) and answers fractions with `invalid-region`; the app
treats that like a plugin without the route.

In the app the loupe alone asks for the numbers (camera page and Livestack, wherever
`ZoomableImage` shows its loupe); the histogram panel does not have to be open. `ZoomableImage`
emits `loupe-change` `{ active, region }`, with the region's center in natural pixels of the
image it shows plus the zoom factor; the last position stays after the finger lifts.
`useRegionStats` turns the loupe's square (`LOUPE_SIZE / zoom` natural pixels) into fractions of
the displayed image (`loupeFractionRegion` in `src/utils/rawImage/regionStats.js`), which are
also fractions of the sensor frame whatever the JPEG's or preview's size. It asks the plugin
150 ms after the loupe last moved and aborts a request that is still running when it moves
again. Without the raw header the reply cannot be checked against the frame on screen
directly: the first reply after a new image binds that image's `imageId`, and later replies with
another `imageId` (the backend already has a newer frame) are dropped and clear the numbers
until the next image is shown, the same small window the raw histogram has. The overlay hides
for good on a 404/405 without code or on 1.6.4.0's `invalid-region`.

`ImageLoupeStats` shows the numbers in a small box next to the loupe's preview window:
per channel the median, the max with its pixel count, and the clipped fraction, plus mean and
MAD on screens wide enough for that box beside the preview wherever the finger is
(`loupeStatsVariant`; phones get the three columns, so they do not change while dragging). It
sits beside the preview on the side with more room, above or below it when no side has room (a
phone in portrait), or above the finger when the preview sits below it
(`loupeStatsPlacement` in `src/utils/loupeLayout.js`). It never covers the preview, keeps out
of the safe-area insets (notch, rounded corners, home indicator), and avoids the finger and
the hand below it; only where no place is free (a phone in portrait, finger high on the image)
does it sit right under the preview, where the finger may cover it until it lifts. It stays
exactly where it was when the finger lifts, and a thin square on the image (`loupeRegionOutline`) then marks
the measured region; after a resize the box moves next to that square. Turning the loupe off
hides both. The box has a fixed size so it can be placed before it renders: column widths fit
the numbers and the English headers, and a column grows where the current language's header is
wider (`loupeStatsColumns`, measured once per language), so no header is cut off.

The histogram chart stays the histogram of the whole image: its black, midtone and white points
stretch the whole image, and the route is stats-only, so there is no region histogram (one built
from the preview planes would average the 2×2 CFA cells and disagree with the region stats).
While it is open, `drawRegionMarks` places the region on the whole-image axis: per channel a
line from the region's min to max with a tick at its median (`regionMarks`), drawn at the top of
the plot over the curves with a dark outline, shifted by the same background offset as the
curves while linked, with an arrow at the edge when the range goes on beyond the view.

### Container format (little-endian)

`uint32 headerLength` · UTF-8 JSON header · zero padding to 4 bytes · `uint32[65536]` histogram
per channel · `uint16[width*height]` preview plane per channel.

Header: `version` (1), `imageId`, `width`, `height` (preview), `sourceWidth`, `sourceHeight`,
`channels` (1 or 3), `bitDepth`, `isBayered`, `bayerPattern`, `stats[]` with `min`, `max`,
`mean`, `median`, `mad` (integer ADU, like NINA), `clipLow`, `clipHigh` (fractions).

### Older plugins (1.5.0.0 and before)

Without the raw-image route (`unsupported`), `histogramStore` decodes the JPEG the view shows and
`rawFromRgba` (`src/utils/rawImage/displayImage.js`) builds the same `{ meta, histograms, planes }`
as 8-bit data with `meta.displayImage = true`. Chart, statistics and stretch run unchanged. The
JPEG is already stretched and colour balanced by NINA, so it starts with linear levels and no
background offsets; the panel shows a hint to update the plugin. If decoding fails as well, the
old `unsupported` message stays.

### Stretch

Levels are normalised to the bit depth: black point, white point and the MTF midtone balance.
Auto is a port of NINA's `ImageUtility.GetStretchMap` (shadows at median − 2.8 · 1.4826 · MAD,
midtone so the median lands on 0.2). Linked colour neutralises the background first: each
channel is shifted by the distance of its median above the darkest channel (offset only, no
scaling), and one shared set of levels applies to the shifted data, so dragging moves all three
channels alike and the background stays grey. The chart draws the channels shifted the same way.
Unlinked uses one full auto stretch per channel. Until the user changes something the view keeps the original
image from the backend; the levels shown match it.

## Acceptance criteria

1. The histogram counts sum to the frame's pixel count (per channel, half resolution for OSC).
2. Median, MAD, min and max match NINA's statistics of the same frame.
3. Moving black, midtone or white point re-renders from 16-bit data without tonal banding;
   Auto brings back a view like NINA's.
4. Works for mono and OSC frames, on NINA and PINS, in browser, Android and iOS.
5. Livestack without "Save stacked lights" shows a clear hint; an older plugin falls back to the
   8-bit histogram and stretch of the preview JPEG with an update hint.
6. With the loupe on (histogram open or not), touching the image shows a small box next to the
   loupe with R/G/B rows (color) or one L row (mono): median, max with the pixel count at that
   value ("65535 ×17" means 17 saturated pixels) and the clipped fraction of the sensor pixels
   under the loupe, plus mean and MAD where there is room, at any loupe zoom.
7. The box sits next to the preview window without covering it, and fits on a phone in
   portrait and landscape, clear of the notch and the screen corners. It avoids the finger;
   only where no place is free it sits right under the preview. After the finger lifts it stays in place and a thin square
   marks the measured region on the image; each new frame is measured again at that spot.
8. With the histogram open, the chart keeps showing the whole image; the region appears on it
   as one line per channel from min to max with a tick at the median, over the curve, with an
   arrow where the range continues beyond the zoomed axis (a saturated max). The chart reserves
   no extra space for them.
9. A reply for another frame than the one on screen is never shown. A plugin without the
   fraction route (older, or 1.6.4.0) hides the box without an error; the plugin's own errors
   show a short hint in the box.

## Verification

- Plugin: `RawImageEncoderTests` (histogram, statistics, superpixel, downsampling, container).
- App: `src/utils/__tests__/rawImage.test.js` (parser, MTF/auto stretch, LUT, column binning,
  zoom range).
- App, region statistics: `src/utils/__tests__/regionStats.test.js` (loupe-to-fraction mapping
  at 1×/4×, independent of the displayed size, the fractions the plugin's tests map to pixels,
  error codes incl. 1.6.4.0's `invalid-region`, overlay rows with ×count, chart marks incl. the
  linked background shift and ranges beyond the view), `src/utils/__tests__/loupeLayout.test.js`
  (preview position, region outline incl. rotation and clipping, overlay size incl. columns
  widened for long translations, and placement on
  wide screens, narrow sides, one column set per screen size, phones in portrait with the preview
  above or below the finger, the finger high on the image, safe-area insets, and tiny
  viewports) and `src/composables/__tests__/useRegionStats.test.js` (request URL and
  fraction parameters for all three sources without raw data loaded, debounce, abort of a
  running request, image binding and stale replies, a new image, older plugins incl. 1.6.4.0,
  plugin error codes, loupe off).
- Plugin, region statistics: `RawImageEncoderTests` (region stats, CFA phase, pooled greens,
  clamping, fraction mapping).
- Manual, region statistics: PINS VM with the simulator camera and the synthetic RGGB frame from
  the plugin PR's test tools (ramp, a fully clipped 20×20 block, one clipped green pixel): the
  loupe over the block reads max 65535 ×100 for R and B and ×200 for G; at 4× over the single
  green pixel G reads 65535 ×1 and R/B are unclipped; the numbers equal a numpy computation of
  the same rectangle. Overlay placement and the outline at phone (portrait and landscape),
  tablet and desktop size; chart marks over the curve with the histogram open.
- Manual: PINS VM / Pi with a mono and an OSC camera, Livestack with and without saved stacks.

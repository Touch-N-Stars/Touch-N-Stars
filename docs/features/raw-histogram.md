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
with the route's own source parameters plus `x`, `y`, `w`, `h` in full-resolution pixels. It
answers JSON `{ imageId, sourceWidth, sourceHeight, bitDepth, isBayered, bayerPattern,
region: {x, y, w, h}, stats: [{ channel, count, min, max, mean, median, mad, clipLow, clipHigh,
countAtMin, countAtMax }] }`. `region` is the request clamped to the frame. Color frames are
measured on the raw CFA samples, so R/G/B are the sensor's own pixels with both green sites
pooled (G `count` is twice R/B); mono frames get one row. Errors are the same JSON as above, plus
`invalid-region` and `region-outside-image` (400).

In the app the loupe picks the region (camera page and Livestack, wherever `ZoomableImage`
shows its loupe next to a `HistogramChart`). `ZoomableImage` emits `loupe-change`
`{ active, region }`, with the region's center in natural pixels of the image it shows plus the
zoom factor; the last position stays after the finger lifts. `useRegionStats` maps the loupe's
square (`LOUPE_SIZE / zoom` natural pixels) to sensor pixels with `sourceWidth / naturalWidth`
and `sourceHeight / naturalHeight` from the raw-image header (`loupeSourceRegion` in
`src/utils/rawImage/regionStats.js`), keeping it square and the same size wherever it sits. It
asks the plugin 150 ms after the loupe last moved and aborts a request that is still running
when it moves again. A reply whose `imageId` is not the one of the frame on screen is dropped.
The section is shown only while the histogram has real raw data (not the JPEG fallback of an
older plugin) and hides for good on a 404/405 without code from the region route (a plugin that
predates it).

The chart stays the histogram of the whole image: its black, midtone and white points stretch
the whole image, and the route is stats-only, so there is no region histogram (one built from
the preview planes would average the 2×2 CFA cells and disagree with the region stats).
Instead `drawRegionMarks` places the region on the whole-image axis: per channel a line from
the region's min to max with a tick at its median (`regionMarks`), shifted by the same background
offset as the curves while linked, with an arrow at the edge when the range goes on beyond the
view. The marks get their own strip above the curve, reserved while the loupe section is shown.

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
6. With the histogram open and the loupe on, a "Loupe region" section shows R/G/B rows (color)
   or one L row (mono) with mean, median, MAD, min, max and clipped fractions of the sensor
   pixels under the loupe, at any loupe zoom. Min and max carry the pixel count at that value,
   so "max 65535 ×17" means 17 saturated pixels.
7. The rows are there (with dashes) as soon as the loupe is on, so the panel does not change
   size while the loupe is dragged; the last region stays after the finger lifts and is
   measured again for each new frame.
8. The chart keeps showing the whole image; the region appears on it as one line per channel
   from min to max with a tick at the median, above the curve, with an arrow where the range
   continues beyond the zoomed axis (a saturated max).
9. A reply for another frame than the one on screen is never shown. A plugin without the region
   route hides the section without an error; the plugin's own errors show a short hint.

## Verification

- Plugin: `RawImageEncoderTests` (histogram, statistics, superpixel, downsampling, container).
- App: `src/utils/__tests__/rawImage.test.js` (parser, MTF/auto stretch, LUT, column binning,
  zoom range).
- App, region statistics: `src/utils/__tests__/regionStats.test.js` (loupe-to-sensor mapping at
  1×/2×/4× and with different x/y scales, clamping, square size stability, error codes, table
  rows with ×count, chart marks incl. the linked background shift and ranges beyond the view) and `src/composables/__tests__/useRegionStats.test.js` (request URL and
  parameters for all three sources, debounce, abort of a running request, stale imageId dropped,
  older plugin hidden, plugin error codes, JPEG fallback and loupe off show nothing).
- Plugin, region statistics: `RawImageEncoderTests` (region stats, CFA phase, pooled greens,
  clamping).
- Manual, region statistics: PINS VM with the simulator camera and the synthetic RGGB frame from
  the plugin PR's test tools (ramp, a fully clipped 20×20 block, one clipped green pixel): the
  loupe over the block reads max 65535 ×100 for R and B and ×200 for G; at 4× over the single
  green pixel G reads 65535 ×1 and R/B are unclipped; the numbers equal a numpy computation of
  the same rectangle. The chart marks sit above the curve, with an arrow at the right edge for
  the saturated block on the zoomed axis, and reach the clipped bins on the full axis. Also
  checked at phone width.
- Manual: PINS VM / Pi with a mono and an OSC camera, Livestack with and without saved stacks.

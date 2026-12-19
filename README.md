# TwinCue

**Code Olympics Winter Championship 2026 · Sprint · 300 counted lines**

The first subtitle arrives one second late. By the end, it’s three seconds late. A single shift fixes the start and leaves the middle out of sync. TwinCue lets you pin two lines to their sounds, test a third line without using it in the calculation and save a new SRT. Your files stay on your device.

**[Try the live demo](https://qian35867-boop.github.io/TwinCue/)** · [Compare three tracks in 20 seconds](https://qian35867-boop.github.io/TwinCue/docs/timing.mp4)

## Run

Open `index.html` in a recent desktop browser. If you downloaded a ZIP, extract the entire folder first. No install, account or server is required. The local copy runs offline. The included film uses WebM with VP9 video and Opus audio.

## Try Beacon Bay

The lighthouse flashes and chimes at 2, 8 and 14 seconds. Watch **Cue 2** under the video. Its time comes from the current preview, so you can check the result without pinning that line.

1. Click **Pin first · 2s**. The shift is **−1000 ms**. Cue 2 moves from 10s to 9s. Click **Check · 8s** and the lighthouse is lit, but the caption is still a second late.
2. Click **Pin last · 14s**. The 14 seconds between subtitle starts now span 12 seconds of video. The time scale reads **0.857143×** and Cue 2 moves to **8s**.
3. Click **Check · 8s** again. This time *[Two rising notes]* appears with the light. Toggle **Show original** to see the difference at the same frame. The check button resets the test sound to 8 seconds. It never sets a pin.
4. **Export SRT** saves `Beacon Bay.synced.srt`. Even with the original preview selected, the export uses the adjusted timing.

| Caption | Original start | First pin only | Both pins |
| --- | ---: | ---: | ---: |
| One low chime | 3 s | 2 s | 2 s |
| Two rising notes | 10 s | 9 s | **8 s** |
| Three bright bells | 17 s | 16 s | 14 s |

[![At eight seconds only the two-pin track shows Two rising notes. Watch the comparison.](docs/timing.png)](https://qian35867-boop.github.io/TwinCue/docs/timing.mp4)

*The film renders three SRT files independently. Orange shows the original, purple the first pin alone and green both pins. At the middle flash only the green track has reached the caption.*

To check the download, use **Open SRT** to load it, then **Open video** to choose `beacon.webm` from this folder. Play from the beginning without setting pins. The captions should cover 2.000–3.800, 8.000–9.800 and 14.000–15.800 seconds.

### Can both pins be right while the middle is wrong?

Leave both pins in place at 2 and 14 seconds. Click **Check · 8s** and switch on **Try a 1s cut**. TwinCue now uses subtitles from an edition with one extra second between the first and second sounds. The same two pins still hit their targets, but the middle line appears at 8.400 seconds. The readout shows **3000 ms late → 400 ms late**. Turn the switch off at the same frame and the caption returns.

This is a real second input. The program recalculates the subtitle times and the SRT it exports. The extra second puts the original last end just beyond the clip. Only the preview is clipped.

## Use your own files

Open a local video and a UTF-8 SRT in either order. Pause at the start of a sound, select the matching subtitle and click **Set A**. One pin fixes a constant delay. For steady drift, add **Set B** near the opposite end. Either pin can come first.

**Measure a third sound.** Pause at a sound you can recognize independently of the subtitle, select its cue and press **Measure**. TwinCue remembers that moment and compares the original and adjusted start against it. A measurement never edits the file or adds an undo step. Change a pin or undo it and watch the same measurement update. Another measurement replaces it. Opening a new file clears it.

A cue with the same start as a pin cannot independently verify that pin. Avoid using **Go to cue** as your evidence, since that jumps to the prediction itself. If the error persists, check your marks and whether the two cuts of the film actually match.

| Control | Effect |
| --- | --- |
| Click a subtitle | Select it without moving the playhead |
| Cue range | For more than 50 cues, pick a group of 50. Its first cue becomes selected |
| Drag on the timeline | Pause and seek. Arrow keys move the slider by 1 ms |
| Find nearest | Select the closest start time in the current preview, even on another page. Ties follow file order |
| Go to cue | Seek to the selected start in the current preview |
| −100 ms / +100 ms | Pause and step through time. Hold Shift while clicking for 10 ms steps |
| A or B | Replace that pin with the selected cue and playhead time. Repeating a pin adds no undo step |
| Undo | Step back one pin edit, even after a reset. The selected cue and playhead stay where they are |
| Reset pins | Return to the imported timing. Use **Undo** to recover the previous pins |

Orange bars show the original ranges and green bars show the adjusted ranges. Gold ticks mark the two pin positions. The thick white line follows playback. Thin white lines mark the flashes in the demo. The timeline spans the clip, or both sets of subtitles if the clip has no finite duration.

Before calibration each row shows start and end. After calibration it shows the original and adjusted starts. Numbers refer to list order. Each successful import starts a new edit history. Replacing a video keeps the selection in your own SRT. A rejected subtitle file keeps both the track and its history.

## How it works

- **`sync.js`** keeps the original lines and their separators. Each cue points back to its timing line. Export replaces only the two timestamps, preserving dialogue, tags, numbering, line endings and any UTF-8 byte order mark.
- A pin pairs a subtitle start `x` with a video time `y`. One pin adds `y − x`. With two pins sorted by subtitle time, every endpoint `t` becomes `y₁ + (t − x₁) × (y₂ − y₁) / (x₂ − x₁)`. This also applies to times outside the pins.
- The signed shift is shown in milliseconds. The time scale is the ratio of the two intervals, displayed to six significant digits. The rounded display value never enters the calculation.
- Every edit starts from the imported timestamps. `BigInt` keeps the products exact on long timelines. Each endpoint rounds once to the nearest millisecond, with ties rounded up.
- **`studio.js`** connects the player and local files. A native text track previews the result, including in full screen. It shows markup as literal text. The video is never rewritten.
- The demo buttons appear once the video is ready. Reserving room for icons and the clock keeps the buttons in place as assets load. A fresh load starts at the top to avoid a late scroll during a click.
- A pin uses the browser’s click event. While you hold a pin or demo button, its edges extend about five pixels to catch a slight slip on release. The clock and slider update immediately on a seek. Later video events can refresh the clock without editing pins.
- At most 50 subtitle buttons are in the page at once. The timeline, preview, nearest-cue search and export still use the full track. Only the playhead and its clock need to move during playback.
- Undo stores just a pair of timing pins per edit. It recalculates from the original SRT and never needs a second copy of the video or subtitle file. If playback fails after a valid correction, that SRT remains available for export.

## Boundaries

Use a browser-playable video and a UTF-8 SRT up to 4 MiB and 12,000 cues. Each cue needs a `HH:MM:SS,mmm --> HH:MM:SS,mmm` range and text. Separate cues with blank lines. Numeric indices are optional. Overlaps are allowed.

Pins must have different subtitle starts and preserve time order. Negative times, intervals that round to zero and results reaching 100 hours block export. Fix the pins or reset them. Cues beyond the end of a short clip remain in the file. Seek precision depends on the browser and the video.

Two pins assume a steady change in delay. A film with cuts or inserted scenes may need each segment timed separately.

## Verification

Run `node --test` in this folder with Node.js 24. The 96 tests use only built-in modules. They cover independent measurements, edition changes, exact timing, malformed inputs, byte preservation, file-selection races, delayed metadata, 1,000 consecutive actions against a separate undo history, immediate clock updates, undo across pages, repeated pins, the live comparison, playback errors, the 4 MiB and 12,000-cue limits, and the download payload. Controller tests use in-memory substitutes for the page and player.

To check fast input, reload and click **Pin first · 2s**, **Pin last · 14s**, then **Check · 8s** in quick succession. Expect A at 2 seconds, B at 14 seconds and Cue 2 at 8 seconds. Undo once to see 9 seconds and again to see 10 seconds. Try double-clicking each pin before checking. Two undos should still clear both pins.

To check the edges with a mouse, start with just the first pin. Press near the right edge of **Pin last · 14s** and release three pixels outside it. B should register. Undo once, then click in the gap between the buttons or drag well away before releasing. Both actions should leave B unset.

For a manual error check, click **Load demo**, then **Set A** and **Set B** on the same line. Export should be disabled. Click **Undo** to recover A, then **Pin last · 14s** to complete the correction.

The [official Sprint counter](https://codeolympics.com/winter-2026/sprint_count.py) reports **300 / 300** under the [competition rules](https://codeolympics.com/winter-2026/brief/). Save the counter one directory above this folder and run `python ../sprint_count.py .` from here.

| Source | Counted lines |
| --- | ---: |
| `index.html` | 44 |
| `style.css` | 46 |
| `studio.js` | 161 |
| `sync.js` | 49 |

## AI and asset credits

OpenAI Codex designed and implemented TwinCue, wrote and ran the tests, prepared the documentation and produced the original Beacon Bay animation and chimes. Antigravity reviewed timing, file handling, narrow layouts and long tracks. Its Neon Extra High reviews also identified duplicate undo steps, late video metadata and shifting button positions as cases to test, and checked click handling near button edges. Antigravity also reviewed the independent sound check and the alternate edition. DeepSeek reviewed the first-use flow and suggested a three-event demo. Codex evaluated the suggestions and made the changes.

Custom production scripts, Pillow, NumPy and FFmpeg produced the artwork, sound and comparison film offline. The app uses built-in browser APIs and local static media. The comparison film and still are documentation only.

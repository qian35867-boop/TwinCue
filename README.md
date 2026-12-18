# TwinCue

**Code Olympics Winter Championship 2026 · Sprint · 300 counted lines**

A subtitle that starts a second late can be three seconds late by the end of a film. TwinCue lets you pin two lines to the sounds they belong to. It adjusts every start and end time and saves a new SRT, offline.

## Run

Extract the whole folder and open **`index.html`** in a recent desktop browser. Keep the files together. The app uses native browser APIs and needs no installation, account, server or network connection. The included 20-second film uses WebM with VP9 video and Opus audio.

### Try Beacon Bay

1. The demo opens paused at the first lighthouse flash. Select **First flash · 2s** if you moved the playhead. Click **Set A**.
2. Click **Last flash · 14s**, then **Set B**.
3. Click **Middle · 8s**. The second caption now starts with the light. Toggle **Show original** to see it disappear at that instant.
4. Click **Export SRT** to save `Beacon Bay.synced.srt`. The preview switch never changes the export.
5. To check the saved file, choose **Open SRT** and select the download. Choose **Open video** and select `beacon.webm` from this folder. Play from the beginning without setting any pins.

| Cue | Original start | A only | A and B |
| --- | ---: | ---: | ---: |
| One low chime | 3 s | 2 s | 2 s |
| Two rising notes | 10 s | 9 s | **8 s** |
| Three bright bells | 17 s | 16 s | 14 s |

![At eight seconds the lighthouse flashes and only the corrected track shows Two rising notes.](docs/timing.png)

*An independent render of both SRT files at eight seconds. Only the first and last cues were pinned.*

## Use your own files

Open a local video and a UTF-8 SRT in either order. Pause at the start of a sound, select the matching subtitle and set a pin. Use one pin for a fixed delay. For growing drift, add another near the opposite end. Either pin can come first.

| Control | Effect |
| --- | --- |
| Click a subtitle | Select it without moving the playhead |
| Find nearest | Select the closest start time in the current preview, breaking ties by file order |
| Go to cue | Move the playhead to the selected start time in that preview |
| −100 ms / +100 ms | Pause and step through time. Hold Shift while clicking for 10 ms steps |
| A or B | Replace that pin with the selected cue and the current playhead time |
| Reset pins | Restore the imported timing |

Rows show original and adjusted starts. Cue numbers refer to list order. Export preserves the file's own numbering, line endings, UTF-8 byte order mark, tags and dialogue. Loading another valid file resets the pins. An invalid SRT leaves the previous track in place.

## How it works

- **`sync.js`** keeps the original lines and separators. Each cue points to its timing line. Export changes just the two timestamps on that line.
- A pin pairs a subtitle start `x` with a video time `y`. One pin adds `y − x`. With two pins sorted by subtitle time, every endpoint `t` becomes `y₁ + (t − x₁) × (y₂ − y₁) / (x₂ − x₁)`, including endpoints outside the pins.
- Integer milliseconds and `BigInt` products avoid floating-point drift. Each endpoint rounds once to the nearest millisecond, with ties rounded up. Every edit starts from the imported track.
- **`studio.js`** connects local files and the player. A native text track previews the same timings used for export. Caption markup is shown as literal text. The original video is never rewritten.

## Boundaries

Use a browser-playable video and an SRT of up to 4 MiB and 12,000 cues. Separate cues with blank lines. Each needs a `HH:MM:SS,mmm --> HH:MM:SS,mmm` range and text. Numeric indices are optional. Overlaps are allowed.

Pins must preserve time order. Negative times, durations that round to zero and results reaching 100 hours block export. Correct the pins or reset them. The model assumes uniform drift. Films with insertions or cuts may need separate adjustments on each side of an edit.

## Verification

Run `node --test` in this folder with Node.js 24. The 35 tests use only built-in modules. They cover exact arithmetic, malformed files, byte preservation, file-selection races, cue cleanup during video changes, the 12,000-cue boundary and the download payload. Controller tests use in-memory substitutes for the player and page elements.

The five demo steps were also tested in the ChatGPT desktop browser on Windows using a local HTTP server. The downloaded SRT matched the expected 153 bytes. After reopening it with the video, the film played to the end with captions at 2.000–3.800, 8.000–9.800 and 14.000–15.800 seconds. Setting both pins on the same cue disabled export.

The [official Sprint counter](https://codeolympics.com/winter-2026/sprint_count.py) reports **300 / 300** under the [competition rules](https://codeolympics.com/winter-2026/brief/). Save it one directory above this folder and run `python ../sprint_count.py .` from here.

| Source | Counted lines |
| --- | ---: |
| `index.html` | 48 |
| `style.css` | 53 |
| `studio.js` | 139 |
| `sync.js` | 60 |

## AI and asset credits

OpenAI Codex designed and implemented the app, wrote and ran the tests, prepared the documentation and produced the original Beacon Bay animation and synthesized chimes. During planning, Antigravity suggested timing and file-preservation edge cases. DeepSeek reviewed the first-use flow and suggested a three-event demo. Neither auxiliary tool edited the code.

The artwork, audio and timing comparison were rendered offline using custom production scripts, Pillow, NumPy and FFmpeg. The browser app ships with static media and uses no third-party runtime code.

# TwinCue

**Code Olympics Winter Championship 2026 · Sprint · 300 counted lines**

A subtitle can be a second late at the start of a film and three seconds late at the end. TwinCue fixes both the delay and the drift. Pin two lines to the sounds they belong to, check the timing and export a new SRT. The files stay on your device.

**[Try TwinCue in your browser](https://qian35867-boop.github.io/TwinCue/)** · No account or sample files needed.

## Run

Extract the whole folder and open **`index.html`** in a recent desktop browser. Keep the files together. The app uses native browser APIs and needs no installation, account, server or network connection. The included 20-second film uses WebM with VP9 video and Opus audio.

### Try Beacon Bay

1. Click **Pin first · 2s**. The lower track shifts one second to the left. The middle cue is still a second late. Click **Check · 8s** to see the flash without its caption.
2. Click **Pin last · 14s**. The interval between the two pins shrinks from 14 to 12 seconds.
3. Click **Check · 8s**. The middle caption now appears with the light, even though you never pinned it. Toggle **Show original** to compare at that instant.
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
| Drag on the timeline | Pause and seek. The orange bars mark the original ranges and the green bars mark the adjusted ranges |
| Find nearest | Select the closest start time in the current preview, breaking ties by file order |
| Go to cue | Move the playhead to the selected start time in that preview |
| −100 ms / +100 ms | Pause and step through time. Hold Shift while clicking for 10 ms steps |
| A or B | Replace that pin with the selected cue and the current playhead time |
| Reset pins | Restore the imported timing |

The three thin lines in the demo mark the flashes. The thick white line follows playback. Use the slider’s arrow keys for 1 ms steps. If the video has no finite duration, the timeline spans the original and adjusted subtitles.

Rows show start and end times before calibration, then original and adjusted starts. Cue numbers refer to list order. Export preserves numbering, line endings, the UTF-8 byte order mark, tags and dialogue. Loading another valid file resets the pins. Replacing a video keeps the selected line in your own SRT. An invalid SRT leaves the previous track in place.

## How it works

- **`sync.js`** keeps the original lines and separators. Each cue points to its timing line. Export changes just the two timestamps on that line.
- A pin pairs a subtitle start `x` with a video time `y`. One pin adds `y − x`. With two pins sorted by subtitle time, every endpoint `t` becomes `y₁ + (t − x₁) × (y₂ − y₁) / (x₂ − x₁)`, including endpoints outside the pins.
- Integer milliseconds and `BigInt` products avoid floating-point drift. Each endpoint rounds once to the nearest millisecond, with ties rounded up. Every edit starts from the imported track.
- **`studio.js`** connects local files and the player. A native text track previews the same timings used for export. Caption markup is shown as literal text. The original video is never rewritten.

## Boundaries

Use a browser-playable video and an SRT of up to 4 MiB and 12,000 cues. Separate cues with blank lines. Each needs a `HH:MM:SS,mmm --> HH:MM:SS,mmm` range and text. Numeric indices are optional. Overlaps are allowed.

Pins must preserve time order. Negative times, durations that round to zero and results reaching 100 hours block export. Correct the pins or reset them. The model assumes uniform drift. Films with insertions or cuts may need separate adjustments on each side of an edit.

## Verification

Run `node --test` in this folder with Node.js 24. The 49 tests use only built-in modules. They cover exact arithmetic, malformed files, byte preservation, file-selection races, timeline geometry, seeking, missing durations, video changes, the 12,000-cue boundary and the download payload. Controller tests use in-memory substitutes for the player and page elements.

To verify a download, check that the three caption ranges are 2.000–3.800, 8.000–9.800 and 14.000–15.800 seconds. Setting both pins on the same cue should disable export until you correct the pins.

The [official Sprint counter](https://codeolympics.com/winter-2026/sprint_count.py) reports **300 / 300** under the [competition rules](https://codeolympics.com/winter-2026/brief/). Save it one directory above this folder and run `python ../sprint_count.py .` from here.

| Source | Counted lines |
| --- | ---: |
| `index.html` | 45 |
| `style.css` | 51 |
| `studio.js` | 152 |
| `sync.js` | 52 |

## AI and asset credits

OpenAI Codex designed and implemented the app, wrote and ran the tests, prepared the documentation and produced the original Beacon Bay animation and synthesized chimes. Antigravity suggested timing edge cases and reviewed the timeline design, file handling and playback controls. DeepSeek reviewed the first-use flow and suggested a three-event demo. Codex evaluated the suggestions and made the changes.

The artwork, audio and timing comparison were rendered offline using custom production scripts, Pillow, NumPy and FFmpeg. The browser app ships with static media and uses no third-party runtime code.

# TwinCue

**Fix subtitle drift with two pins. Check the result with a third sound.**

The first line is a second late. The last is three seconds late. Moving every line by the same amount fixes only one end. TwinCue lets you match two lines to the video, then use a sound you left out of the calculation to see how well the correction holds up.

**[Open the demo](https://qian35867-boop.github.io/TwinCue/)** · [Watch the 20-second sound check](https://qian35867-boop.github.io/TwinCue/docs/check.mp4) · [Compare one pin with two](https://qian35867-boop.github.io/TwinCue/docs/timing.mp4)

To run offline, choose **Code → Download ZIP** on GitHub, extract the folder and open `index.html` in a recent desktop browser. No installation, server or account is needed. Files stay on your device.

## Can both pins be right while the middle is wrong?

Try it on *Beacon Bay*. The lighthouse flashes and chimes at 2, 8 and 14 seconds.

1. **Pin A · 2s** moves every line one second earlier. The second cue still starts at 9 seconds.
2. **Pin B · 14s** brings the second cue to 8 seconds. Press **Check · 8s** to see *[Two rising notes]* at the flash. Only the first and last lines were pinned.
3. Turn on **Demo 1s cut**. The two pins stay put. The caption disappears at the same frame. The blue readout shows **3000 ms late → 400 ms late**.
4. Switch the cut off and the caption returns. **Show original** changes the preview. **Export SRT** always saves the adjusted times in a new file.

[![Three exported tracks at the middle flash. One caption starts early, one on time and one late. Play the comparison.](docs/check.png)](https://qian35867-boop.github.io/TwinCue/docs/check.mp4)

*The film plays three actual SRT exports against the same audio. The waveform is an illustration made from the original audio for this film. In the app you mark sounds by ear. The demo supplies the known middle sound.*

| Subtitle source | Original starts | Adjusted starts | Error at the 8 s chime |
| --- | --- | --- | --- |
| Extra second after cue 2 | 3, 10, 18 s | 2, **7.6**, 14 s | 400 ms early |
| Matching edition | 3, 10, 17 s | 2, **8.0**, 14 s | On time |
| Extra second before cue 2 | 3, 11, 18 s | 2, **8.4**, 14 s | 400 ms late |

To reproduce the early case outside demo mode, open [after-bell.srt](docs/after-bell.srt) and [beacon.webm](beacon.webm) from the downloaded folder. Mark the sound for cue 2 at 8 s, then set A on cue 1 at 2 s and B on cue 3 at 14 s. Export and reopen the SRT. Its second line starts at `00:00:07,600`.

<details>
<summary>See what each pin does in the matching edition</summary>

[![One pin fixes the first cue. Both pins put all three cues in sync.](docs/timing.png)](https://qian35867-boop.github.io/TwinCue/docs/timing.mp4)

| Line | Original | First pin | Both pins |
| --- | ---: | ---: | ---: |
| One low chime | 3 s | 2 s | 2 s |
| Two rising notes | 10 s | 9 s | 8 s |
| Three bright bells | 17 s | 16 s | 14 s |

Open the exported `Beacon Bay.synced.srt` with `beacon.webm`. Without setting any new pins, the three ranges are 2.000–3.800, 8.000–9.800 and 14.000–15.800 seconds.

</details>

## Use your own files

Open a video and a UTF-8 SRT in either order. Pause at the start of a sound, select its subtitle and click **Set A**. One pin fixes a constant delay. For steady drift, set **B** near the other end. Either pin can come first.

**Test a different line.** Pause at a recognizable sound, select the matching cue and press **Mark sound** for that cue number. Listen for the sound independently. **Go to cue** lands at a prediction. TwinCue keeps the last measurement and disables marking there until you play or seek. A nudge alone does not prove that you found the sound.

The blue readout compares the original and adjusted start with that one observation. Change or undo a pin to see the same check again. Measuring another sound replaces the observation without changing the export or undo history. A line with the same original start as a pin cannot verify that pin. A remaining error can indicate a misplaced mark or a different cut. One successful check cannot guarantee every line.

| Control | What it does |
| --- | --- |
| Timeline | Drag to seek. Orange shows the original ranges, green the correction, gold the pins and white the playhead |
| −100 ms / +100 ms | Pause and step. Hold Shift for 10 ms steps |
| Cue range | View up to 50 cues at a time. Selecting a line leaves the video in place |
| Find nearest | Find the closest start in the current preview across all pages |
| Undo / Reset pins | Reverse a pin edit or clear both pins. A reset can be undone |
| Load demo | Return to the original sample and clear the pins |

### Limits

The browser must be able to play your video. The sample uses WebM with VP9 and Opus. Seeking precision depends on the video and browser.

Use a UTF-8 SRT up to 4 MiB and 12,000 cues. Each cue needs a `HH:MM:SS,mmm --> HH:MM:SS,mmm` range and text. Separate cues with blank lines. Numbering is optional and overlaps are allowed. The preview displays markup as text.

Pins must have different subtitle starts and preserve time order. Negative starts, durations that round to zero and results reaching 100 hours block export. A short video can clip a preview while the SRT retains the full range. Inserted or missing scenes may require separate corrections for each segment.

## Read the code

[**sync.js**](sync.js) contains the timing model. It runs without the page or video player.

1. `readSrt` keeps each original line and separator. `millis` validates timestamps and converts them to integer milliseconds.
2. `calibrate` sorts the pins by subtitle time. One pin shifts the whole track. Two pins map every start and end with the same formula.

   ```text
   video time = firstSound + (subtitle time − firstSub) × videoSpan / subtitleSpan
   ```

   In the matching edition, 14 seconds of subtitles span 12 seconds of video. The middle line becomes `2 + (10 − 3) × 12 / 14 = 8` seconds. The other edition gives `2 + (11 − 3) × 12 / 15 = 8.4`. Products use `BigInt` and each endpoint rounds once. The six-digit scale shown on screen is for display only.

3. `serialize` rewrites the two timestamps in a copy. Dialogue, tags, numbering, spacing, line endings and a UTF-8 byte order mark survive.

[**studio.js**](studio.js) connects the controls, local files and native video captions.

- `pin` records a cue index and a video time. Undo stores pairs of pins. Every edit recalculates from the original input. Demo buttons supply exact times even if an earlier seek is still in progress.
- `checkTiming` compares a separate measurement with the original and adjusted cue. That measurement never enters `calibrate`.
- `update` enables controls and refreshes the preview. The playhead updates the clock, slider and measurement control without rebuilding the captions. A rejected import leaves the previous track and pins intact.

## Verify

Run `node --test` with Node.js 24. The 110 tests use built-in modules. [Timing](tests/sync.test.js), [measurements](tests/check.test.js), [rapid input and undo](tests/pins.test.js), [file handling](tests/files.test.js), [playback](tests/studio.test.js) and [packaging](tests/package.test.js) can each be run separately. The controller tests use an in-memory page and player.

For a quick browser check, double-click each demo pin in succession, then press **Check · 8s**. Expect A at 2 s, B at 14 s and cue 2 at 8 s. Undo once for 9 s and again for 10 s. Press near the edge of the last pin and release just outside it to check the small release margin. A click in the gap should do nothing.

**Code Olympics Winter Championship 2026 · Sprint.** The [official counter](https://codeolympics.com/winter-2026/sprint_count.py) reports **300 / 300** under the [competition rules](https://codeolympics.com/winter-2026/brief/). Save the counter one directory above this folder and run `python ../sprint_count.py .`. The counter flags `docs/after-bell.srt` for manual inspection. It contains three plain subtitle records. The app loads nothing from `docs/`.

| Source | Counted lines |
| --- | ---: |
| `index.html` | 42 |
| `style.css` | 43 |
| `studio.js` | 165 |
| `sync.js` | 50 |

## AI and asset credits

OpenAI Codex designed and implemented the app, tested it, wrote the documentation and produced the original animation, chimes and comparison films. Antigravity reviewed timing, file handling, layout and rapid input. Its Neon Extra High reviews also checked the independent measurement, alternate editions, variable names and feedback on pinned lines. A fresh Antigravity session proposed actions from a transcript of the first screen before seeing any source code. Codex replayed them in a browser and tested the risks of marking a predicted time. DeepSeek reviewed the first-use flow and suggested the three-event demo.

The app uses built-in Web APIs and local media. Custom production scripts, Pillow, NumPy and FFmpeg produced the assets offline. The two comparison films are documentation only.

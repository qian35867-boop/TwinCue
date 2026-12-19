# TwinCue

**Can one speed actually sync your subtitles?**

[**Open TwinCue**](https://qian35867-boop.github.io/TwinCue/) · [Watch the 15-second demo](https://qian35867-boop.github.io/TwinCue/docs/tour.mp4) · [Open 4-mark sync exercise](https://qian35867-boop.github.io/TwinCue/?four)

TwinCue fixes SRT subtitle drift offline in your browser. Pin two sounds by ear, then check a third cue independently. In the alternate cut demo, both pins match while the middle line arrives 400 ms late, and TwinCue proves no single speed and offset can put all three below 200 ms.

**Run offline** · Open `index.html` from a fresh clone or extracted ZIP in a recent desktop browser. No install or server is needed.

**Sprint** · 300 counted lines · Built-in Web APIs · [Run the tests](#verify)

[![TwinCue with the middle caption visible at 8.400 s, 400 ms after its sound. Open the demo.](docs/studio.png)](https://qian35867-boop.github.io/TwinCue/)

## Try it in 15 seconds

The *Beacon Bay* demo has a known sound at 8 s. The two pins use only the first and last sounds. Each numbered button selects its own cue and time. Use Tab and Space for keyboard control.

1. **Pin A · 2s** moves the middle line from 10 s to 9 s. One pin fixes a constant delay.
2. **Pin B · 14s** changes the speed. The middle line moves from 9 s to 8 s.
3. **Check · 8s** pauses at the flash. *[Two rising notes]* appears on time.
4. **Try a 1s cut** keeps the pins and swaps the subtitles. The blue panel now reads **3000 ms late → 400 ms late**.
5. **Compare #2 sound ↔ cue** switches between the flash at 8.000 s and the caption at 8.400 s. Press it twice to go there and back.

The [15-second walkthrough](https://qian35867-boop.github.io/TwinCue/docs/tour.mp4) uses eight views captured in the browser, with a guide pointer, captions and sound cues added for the film. The app pauses on the marked frames. Press play to listen.

## Which file should I keep?

Compare **Export SRT** with **Export copy**. The second file moves every cue 200 ms earlier. Its worst miss matches the lower bound. The cost of that improvement is visible before you download.

| Start | Sound | Export SRT | Export copy |
| --- | ---: | ---: | ---: |
| A | 2.000 s | 2.000 s | 1.800 s |
| Middle | 8.000 s | 8.400 s | 8.200 s |
| B | 14.000 s | 14.000 s | 13.800 s |
| **Worst error** | | **400 ms** | **200 ms** |

**2/3 worse** means both outer cues are now early. Choose the regular export if exact pins matter more. The copy leaves your preview, pins, checks and undo history untouched.

**Why 200 ms?** Moving the middle line earlier by 400 ms would force at least one outer line to move that far too. Splitting the difference gives 200 ms. When a copy reaches the proven minimum, its button says **limit met**. [Watch the two exports](https://qian35867-boop.github.io/TwinCue/docs/limit.mp4) or [check the rounding proof](docs/experiments.md#why-200-ms-is-unavoidable).

**What if I tapped early?** If every sound mark, including both pins, is accurate to within 50 ms, at least 150 ms of error remains here. This is a condition you can [test by moving all three marks](docs/experiments.md#could-the-difference-be-my-timing). TwinCue cannot measure your reaction time.

**What if one mark is completely wrong?** With at least two independent checks, TwinCue can show a second bound that survives discarding any one mark, including a pin. [Try four marks where at least 215 ms survives](docs/experiments.md#one-bad-mark). When this test finds no positive bound, the player still shows the ±50 ms scenario if it applies.

**Which sound should I check again?** The largest miss and the strongest evidence can come from different lines. [Try four bells](docs/experiments.md#four-bells) or [listen for a late caption among six](docs/experiments.md#six-bells-one-late-caption).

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

To work locally, choose **Code → Download ZIP** on GitHub and extract the whole folder. Keep `beacon.webm` beside `index.html` to use the example. Video and subtitle files stay in the browser.

Open a video and a UTF-8 SRT in either order. **Manual timing** opens automatically. You can also expand it during the demo. Pause at the start of a sound, select its subtitle and click **Set A**. One pin fixes a constant delay. For steady drift, set **B** near the other end. Either pin can come first.

**Replace A** or **Replace B** overwrites that pin with the selected line and current playhead time. Use **Undo** if you meant to navigate. **Show original** only switches the preview. **Export SRT** always saves the corrected times in a new file.

**Check a different line.** Find a recognizable sound on its own. **Go to cue** jumps to a prediction and temporarily locks marking. **Compare** does the same on its cue side. Its sound side returns to the stored observation. A browser seek can land a few milliseconds away, so the button treats a paused position less than 5 ms from that sound as a match. It never rounds or replaces the saved observation. Play the video, drag the app timeline or nudge to find the sound. A nudge by itself cannot confirm a match.

**Read the blue panel.** It compares the original and corrected times against the latest independent mark. With several checks it also reports the largest absolute error and its direction. **Find gap** suggests a start far from the ones you have sampled. Select a measured cue and toggle **Exclude check** to see what changes without it. Mark it again to replace the observation. Cues that share an original start count once. Pinning that start excludes it from the checks until the pin is removed.

**Set aside a suspect check.** Select its row and tick **Exclude check** in **Manual timing**. The report and **Export copy** update immediately. **Find gap** can suggest the missing start again. Untick the same box to restore the original observation, or mark that start again to replace it. The count of excluded checks stays visible. Neither action changes the pins, their undo history or **Export SRT**.

| Control | What it does |
| --- | --- |
| Timeline | Drag to seek. Orange shows the original ranges, green the correction, gold the pins and white the playhead |
| −100 ms / +100 ms | Pause and step. Hold Shift for 10 ms steps |
| Cue range | View up to 50 cues at a time. Selecting a line leaves the video in place |
| Compare sound ↔ cue | From anywhere, select the check behind the limit. At that sound, jump to its caption in the current preview. Press again to return. |
| Exclude check | Set aside or restore the selected independent check without changing its time |
| Find nearest | Select the start closest to the playhead in the current preview |
| Find gap | With at least one pin, select a cue far from all existing marks, across every page |
| Undo / Reset pins | Reverse a pin edit or clear both pins. Checks stay and are recalculated. A reset can be undone |
| Load demo | Start over with the original sample. Loading a file also clears previous pins and checks |

### Limits

The browser must be able to play your video. The sample uses WebM with VP9 and Opus. Playback and SRT downloads were tested in Chromium and Firefox on Windows. Seeking precision depends on the video and browser.

Use a UTF-8 SRT up to 4 MiB and 12,000 cues. Each cue needs a `HH:MM:SS,mmm --> HH:MM:SS,mmm` range and text. Separate cues with blank lines. Numbering is optional and overlaps are allowed. The preview displays markup as text. A line beginning with a second time range inside the dialogue is treated as a missing separator, including a mistyped range such as `0:00:03.000 -->`. A rejected SRT leaves the previous edit and its downloads intact.

Pins must have different subtitle starts and preserve time order. Negative starts, durations that round to zero and results reaching 100 hours block export. A short video can clip a preview while the SRT retains the full range. Inserted or missing scenes may require separate corrections for each segment.

## Verify

If you already have the project, run `node --test` inside its folder with Node.js 24. To check a fresh copy, start in an empty directory.

```sh
git clone https://github.com/qian35867-boop/TwinCue.git
cd TwinCue
node --test
```

The 204 tests use built-in modules. The controller tests use an in-memory page and player.

| Area | Tests |
| --- | --- |
| Calculation | [SRT and calibration](tests/sync.test.js) · [Rounding and lower bounds](tests/limits.test.js) · [Tap uncertainty](tests/uncertainty.test.js) · [One bad mark](tests/one-out.test.js) |
| Review | [Decisive check](tests/review.test.js) · [Measurement guards](tests/check.test.js) · [Several checks and gap search](tests/audit.test.js) |
| Browser and files | [Rapid input and undo](tests/pins.test.js) · [Imports and exports](tests/files.test.js) · [Playback](tests/studio.test.js) · [Packaging](tests/package.test.js) |

For a quick browser check, double-click each demo pin in succession, then press **Check · 8s**. Expect A at 2 s, B at 14 s and cue 2 at 8 s. Undo once for 9 s and again for 10 s. Press near the edge of the last pin and release just outside it to check the small release margin. A click in the gap should do nothing.

**Code Olympics Winter Championship 2026 · Sprint.** The [official counter](https://codeolympics.com/winter-2026/sprint_count.py) reports **300 / 300** under the [competition rules](https://codeolympics.com/winter-2026/brief/). Save the counter one directory above this folder and run `python ../sprint_count.py .`. The counter asks for a manual check of `docs/after-bell.srt`, `docs/four-bells.srt`, `docs/one-bad-mark.srt` and `docs/six-bells.srt`. They contain three, four, four and six plain subtitle records respectively. The films are optional viewing. No code is loaded from `docs/`.

| Source | Counted lines |
| --- | ---: |
| `index.html` | 28 |
| `style.css` | 35 |
| `studio.js` | 171 |
| `sync.js` | 66 |

## Read the code

Start with the action you want to understand. The timing model accepts ordinary arrays. Only the controller reads browser state.

| Action | Follow the code | What must stay true |
| --- | --- | --- |
| Pin A or B | [Pin buttons](studio.js#L229) → [update](studio.js#L147) → [calibrate](sync.js#L51) | Both buttons use the original cue times. Two fast clicks record two independent pins. |
| Listen for a different sound | [select](studio.js#L49) → [renderTiming](studio.js#L82) → [analyzeTiming](sync.js#L89) | Selecting a row by itself cannot create a measurement. |
| Review a sound | [Bound calculation](sync.js#L81) → [Review action](studio.js#L91) | The returned `witness` is the observation behind a positive bound. Reviewing it never records a new sound. |
| Compare the two searches | [Nearest and gap](studio.js#L213) | Both measure distance. Nearest takes the minimum, gap takes the maximum. |
| Export either file | [Download handler](studio.js#L256) → [serialize](sync.js#L39) | Only the clock fields change. The input, preview and undo stack survive. |

**Follow the 400 ms miss.** From this folder, start Node.js 24 with `node` and paste these lines. The browser calls the same two functions.

```js
const { calibrate, analyzeTiming } = require('./sync')
const cues = [3000, 11000, 18000].map(start => ({ start, end: start + 2100 }))
const pins = [[0, 2000], [2, 14000]]
const adjusted = calibrate(cues, pins).cues
const check = [1, 8000]
const report = analyzeTiming(cues, adjusted, pins, [check])
console.log(adjusted[1].start, report.errors[0], report.lowerBound, report.copy)
```

Expect `8400 400 200 { delta: -200, max: 200, worsened: 2 }`. Cue numbers on the page start at 1. Array indices start at 0. The middle sound first appears in the check, after the pins have set the new times.

### Timing model

[**sync.js**](sync.js) works with integer milliseconds and has no player or page state.

1. `readSrt` keeps each original line and separator. `timingLine` validates the complete range in one match. Each group of four numbers holds hours, minutes, seconds and milliseconds.
2. `calibrate` and `minimumMiss` share `points`, which orders measurements by subtitle start. One pin shifts the whole track. Two pins map every start and end with the same formula.

   ```text
   video time = t0 + (subtitle time − sub0) × videoSpan / subtitleSpan
   ```

   The earlier pin maps subtitle time `sub0` to video time `t0`. In the matching edition, 14 seconds of subtitles span 12 seconds of video. The middle line becomes `2 + (10 − 3) × 12 / 14 = 8` seconds. The other edition gives `2 + (11 − 3) × 12 / 15 = 8.4`. Products use `BigInt` and each endpoint rounds once. The six-digit scale shown on screen is for display only.

3. `analyzeTiming` compares each independent sound against the adjusted cue start. Positive errors mean late captions. `worstAt` indexes the checks in newest-first order. For the same absolute error, the newest check wins.
4. `minimumMiss` supplies a bound for each triple. The strongest becomes `lowerBound`. For a positive result, `witness` holds the cue index and heard time of the newest check attaining it. A missing fit or missing pin gives `null`. Zero means the test found no positive lower bound. A useful copy might still exist. With a witness and at least two checks, `oneOut` tests whether a positive bound would survive the loss of any one mark.
5. `copy` is either `null` or a whole-file shift, its new maximum error and the number of marks it makes worse. Before offering it, the model checks every timestamp, including cues nobody marked.
6. `serialize` rewrites the two timestamps in a copy. Dialogue, tags, numbering, spacing, line endings and a UTF-8 byte order mark survive.

### Browser controls

[**studio.js**](studio.js) connects the controls, local files and native video captions.

- Each pin stores a cue index and an integer video time. Undo restores a pair of pins. Every change starts from the original track. The `actions` table holds six bindings. Slot 0 or 1 edits a pin. A null slot records a check without creating an undo step. The optional exclusion flag stays on the observation until the user restores or replaces it. A demo cue supplies its exact time even while an earlier seek is still in progress.
- `select` records a sound only when it receives an explicit measurement. `sharesPin` excludes calibration points. `renderTiming` uses the report for the blue panel, lower bound and optional download. Only that second download applies the shift during `serialize`.
- **Find gap** scores each cue by its shortest distance in the original SRT to any pin or check. The highest score wins. Ties go to the first entry in file order. This also tests extrapolation when both pins are near the middle.
- `update` refreshes controls and previews. Its `locked` table spells out the input each control needs. A video error leaves a valid subtitle export available. Rebuilding the preview re-enables the text track before reading the browser’s cue list. Playback updates the clock, slider and mark button without rebuilding captions. A rejected import leaves the current track intact.

## AI and asset credits

OpenAI Codex implemented and tested TwinCue, wrote the technical notes and created the original lighthouse, chimes and films. Antigravity Neon Extra High wrote the introduction, five walkthrough captions, four-bell overview and opening of the tap experiment, reviewed pin handling and cue search, and independently calculated the 14, 100 and 105 ms bounds. DeepSeek reviewed the first-use flow and suggested the three-event demo. Antigravity reviewed timing, file handling, layout and rapid input. Antigravity Neon Extra High independently checked the lower bound, identified clipping and rounding counterexamples, and challenged the copy with cases where a different speed or a fractional shift wins. These cases are covered by tests. Its later review helped separate timing analysis from rendering, suggested reversible exclusions and the four-mark exercise, and checked the 215 ms bound.

In first-use reviews, Antigravity Neon Extra High proposed actions from visible screen text before seeing the source, the README or the expected outcomes. Codex replayed those actions in a browser. These simulated reviews led to clearer overwrite labels, the prediction guard, gap selection, the persistent worst-error report and the numbered demo with separate manual controls.

The app uses built-in Web APIs. Asset production used custom offline scripts, Pillow, NumPy, Canvas via `@napi-rs/canvas` and FFmpeg. Waveforms in the films come from the original audio. TwinCue itself relies on your listening and performs no automatic audio analysis.

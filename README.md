# TwinCue

**What if two exact pins still leave the middle late?**

[**Open TwinCue**](https://qian35867-boop.github.io/TwinCue/) · [Watch the 15-second demo](https://qian35867-boop.github.io/TwinCue/docs/limit.mp4) · [Trace the 400 ms error](#read-the-code)

TwinCue fixes SRT subtitle drift offline in your browser. Pin two sounds by ear, then check another independently. In the alternate cut demo, both pins match while the middle cue arrives 400 ms late. No single speed and offset can get all three below 200 ms. Export exact pins or a separate copy that reaches 200 ms by making them early.

**Try it now.** Press **Pin A**, **Pin B**, then **Check**. Watch the middle caption move from 10 s to 9 s to 8 s. Switch on **Try a 1s cut** without moving the playhead. Press **Compare #2** twice to see the caption appear at 8.4 s and disappear at the sound.

[![TwinCue at step 3. The second caption appears at the 8-second flash. Open the live demo.](docs/studio.png)](https://qian35867-boop.github.io/TwinCue/)

## Try it in 15 seconds

The *Beacon Bay* demo starts with the first caption one second late and the last one three seconds late. **Pin A** sets cue 1, and **Pin B** sets cue 3. Each button chooses its own cue and time. The bell labels stay out of the saved SRT.

For keyboard control, focus **Pin A** and press Space. Use Tab and Space for each following step.

1. **Pin A · 2s** shifts everything back one second. You can already export the corrected file if you only need a fixed offset.
2. **Pin B · 14s** corrects the drift. The middle sound never entered the calculation.
3. **Check · 8s** pauses at the middle flash. *[Two rising notes]* appears right on time.
4. **Try a 1s cut** swaps in subtitles for a different edit. The pins stay exact, but the middle caption starts at 8.4 s. The blue panel shows **3000 ms late → 400 ms late**. Look for **≥200 ms** above the export choices.

**Compare #2 sound ↔ cue** switches between the sound and the caption. At 8.000 s the bell rings without the caption. At 8.400 s the caption appears. Press Enter or Space to switch back. This works with the original track too, where the line starts at 11 s.

Compare **Export SRT** with **Export copy**. The second file moves every cue 200 ms earlier. Its worst miss matches the lower bound. The cost of that improvement is visible before you download.

| Start | Sound | Export SRT | Export copy |
| --- | ---: | ---: | ---: |
| A | 2.000 s | 2.000 s | 1.800 s |
| Middle | 8.000 s | 8.400 s | 8.200 s |
| B | 14.000 s | 14.000 s | 13.800 s |
| **Worst error** | | **400 ms** | **200 ms** |

**2/3 worse** means both outer cues are now early. Choose the regular export if exact pins matter more. The copy leaves your preview, pins, checks and undo history untouched.

[![Watch two real SRT exports against the same three sound marks.](docs/limit.png)](https://qian35867-boop.github.io/TwinCue/docs/limit.mp4)

The 15-second film uses the two downloaded files. Its first scene plays the original chime. The error bars illustrate the calculation. Select **15s sync demo** in the app to open it separately.

## Why 200 ms is unavoidable

With **Try a 1s cut** checked, both pins are exact and the middle line is 400 ms late. Suppose another speed and offset could put every line within 150 ms. The middle prediction is a weighted average of the two outer predictions, so its movement lies between the two outer movements. With nearest-millisecond rounding, the middle caption can move by at most 150 whole milliseconds here. That still leaves 250 ms at the middle sound. You cannot get all three within 150 ms.

The same reasoning gives **at least 200 ms** here. It applies to the marked starts, including the pins. Check your marks first. If a smaller error is essential, look for subtitles from a matching edit or time the sections separately. This test cannot identify the cause of a mismatch.

<details>
<summary>Check the proof, including the rounding rule</summary>

Sort any three marks by their original SRT starts `a < b < c`. Their observed times are `x, y, z` in integer milliseconds. The independent check can come first or last. Put `H = c − a` and `D = |(b − a)(z − x) − H(y − x)|`.

The middle observation lies `D / H` ms away from the straight line between the outer observations. A single speed and offset always put the middle prediction on the straight line between the two outer predictions. The gap is therefore the difference between the middle prediction error and a weighted average of the outer errors.

If every rounded prediction is within an integer `M` ms of its mark, the unrounded signed errors lie in `[−M − 0.5, M + 0.5)` because ties round up. Two values in this interval differ by **strictly less** than `2M + 1`. Hence `D / H < 2M + 1`, or **M ≥ floor((D + H) / (2H))**.

This assumes one straight-line correction with nearest-millisecond rounding, ties up, and no clipping. Clamping negative times to zero would add a bend to the line. With ties to even, 1.5, 2.5 and 3.5 ms could all round to the marks 2, 2 and 4 ms. Those policies fall outside this proof.

`minimumMiss` uses exact integers. TwinCue takes the strongest bound from A, B and each independent check in turn. With many marks or file constraints this bound can be lower than the best achievable result. Silence means no positive lower bound was found. Unchecked lines remain unknown.

</details>

## Could the difference be my timing?

Human taps are rarely exact. In the alternate cut demo, hold Shift to nudge and update both pins 50 ms earlier and the middle check 50 ms later. Watch the 200 ms floor drop to 150 ms, showing what still remains under 50 ms tap error.

The second line of **Compare** is a what-if calculation. It assumes **every** mark, including A and B, is within 50 ms of the real sound. TwinCue cannot measure how accurately you tapped. The first line shows a minimum worst error against your marks. Subtracting 50 ms gives a safe minimum against the actual sounds, since moving a reference by 50 ms can reduce a miss by at most 50 ms. A nonpositive result adds no second line.

<details>
<summary>Move all three marks and try to erase the mismatch</summary>

Start with the four demo steps and open **Manual timing**. Save **Export copy** once.

1. Press **Pin A** again. Hold Shift and click **−100 ms** five times. Press **Replace A** at 1.950 s.
2. Press **Pin B** and do the same. Press **Replace B** at 13.950 s.
3. Press **Check**. Hold Shift and click **+100 ms** five times. Choose **Mark sound #2** at 8.050 s.

The 400 ms miss is now 300 ms. The first line shows **≥150 ms**. The second line applies a fresh allowance around these new marks. Save **Export copy** again. The two copies are byte-for-byte identical. Moving both pins earlier by the same amount moved the whole file earlier, but the balancing shift went from −200 to −150 ms. Those changes cancel for these particular nudges.

Switch off **Try a 1s cut** without moving a mark. The matching edition now appears to miss by 100 ms. Its **≥50 ms** bound is fully explainable by the allowed tap error in this example. Press **Load demo** to restore all three reference times.

[Check all 1,030,301 combinations of integer tap errors](tests/uncertainty.test.js). They give bounds from 150 to 250 ms on the alternate cut. Independent tap errors can change the saved copy. One mark outside the allowance can break the guarantee.

</details>

## What the copy guarantees

The copy minimizes the largest absolute error on the marked starts **among whole-millisecond shifts of this export**. A different speed or a fractional shift before rounding can sometimes do better. **Limit met** appears only when the saved copy reaches the proven lower bound for any single speed and offset on these marks.

- Take the earliest and latest signed errors, including zero for both pins. Center those two extremes around zero. If two integer shifts work equally well, choose the smaller move.
- Show how many marks would move farther from their sounds. A copy is offered only for a strict improvement with valid start and end times throughout the file.
- **Export SRT** saves `.synced.srt`. **Export copy** saves `.balanced.srt`. Both preserve dialogue and formatting. Every cue moves by the displayed amount in the second file, including both pinned cues.

## Does the biggest miss always set the strongest tested bound?

With four bells, cue #1 misses by 400 ms yet proves 14 ms with A and B, while #3 misses by 200 ms and proves 100 ms. This button selects #3 to compare its heard time with its predicted start without changing marks.

**Try it offline.** Open [four-bells.srt](docs/four-bells.srt) and [beacon.webm](beacon.webm) from the extracted project. This file uses the low bell and the final three bright bells. Set the two pins close together on purpose.

| Action | Sound | Adjusted start | Error | Minimum with A and B |
| --- | ---: | ---: | ---: | ---: |
| Set A on #2 | 14.000 s | 14.000 s | 0 | |
| Set B on #4 | 14.840 s | 14.840 s | 0 | |
| Mark sound #3 | 14.420 s | 14.620 s | 200 ms late | 100 ms |
| Mark sound #1 | 2.000 s | 2.400 s | 400 ms late | 14 ms |

**Worst #1** tells you where the current file misses most. **Compare #3** takes you to the sound at 14.420 s. Press it again to see the line appear at 14.620 s. The blue panel keeps the latest check, even if the selected row is on another page. The two downloads remain identical to their respective files before review.

A small speed change moves the distant first cue a long way. It has less freedom to shift #3 between two close pins. Here A and B with #3 prove a 100 ms floor. A different triple, #1 with #2 and #3, proves 105 ms. TwinCue checks the triples containing A and B, so it makes no claim of an exact optimum here. [Reproduce both results](tests/review.test.js).

## Six bells, one late caption

[Take the 20-second listening test](https://qian35867-boop.github.io/TwinCue/docs/listen.mp4) before opening the answer. The beacon flashes at each bell and the six numbered lights follow an actual SRT exported from TwinCue.

[![Play the listening test. Which of the six captions starts late?](docs/listen.png)](https://qian35867-boop.github.io/TwinCue/docs/listen.mp4)

For a hands-on test, use **Open SRT** to choose [six-bells.srt](docs/six-bells.srt) and **Open video** to choose [beacon.webm](beacon.webm) from the extracted folder. This is an ordinary import, so the three demo buttons disappear.

1. Set A on **#1 at 2 s** and B on **#4 at 14 s**, the first bell of the final group.
2. Press **Find gap**. It selects a cue without moving the player. Listen for that sound, pause and press **Mark sound** with the matching number.
3. Repeat for the remaining cues. Watch what happens to the largest error when the last check passes.

<details>
<summary>Reveal the four checks and reproduce the exact readings</summary>

| Suggested cue | Bell time | Exported start | Error |
| --- | ---: | ---: | ---: |
| #2 | 8.000 s | 8.000 s | On time |
| #6 | 14.840 s | 14.840 s | On time |
| #3 | 8.420 s | 8.820 s | 400 ms late |
| #5 | 14.420 s | 14.420 s | On time |

These are the sound times used to make the recording. A hand mark can differ. Hold Shift while nudging for 10 ms steps. After #5 the report still reads **4 checks · Worst #3 · 400 ms late**. Compare **Export SRT** before and after the checks. Those two downloads are identical. **Export copy** offers a separate file with a 200 ms maximum and **5/6 worse**. Five previously exact starts would move earlier.

The first two checks miss the problem. Sampling across the timeline helps you choose where to listen. It cannot certify the whole film.

</details>

<details>
<summary>Compare three cuts with the same pins</summary>

[![Three exported tracks at the middle flash. One caption starts early, one on time and one late. Play the comparison.](docs/check.png)](https://qian35867-boop.github.io/TwinCue/docs/check.mp4)

*The film plays three actual SRT exports against the same audio. The waveform is an illustration made from the original audio for this film. In the app you mark sounds by ear. The demo supplies the known middle sound.*

| Subtitle source | Original starts | Adjusted starts | Error at the 8 s chime |
| --- | --- | --- | --- |
| Extra second after cue 2 | 3, 10, 18 s | 2, **7.6**, 14 s | 400 ms early |
| Matching edition | 3, 10, 17 s | 2, **8.0**, 14 s | On time |
| Extra second before cue 2 | 3, 11, 18 s | 2, **8.4**, 14 s | 400 ms late |

To reproduce the early case outside demo mode, open [after-bell.srt](docs/after-bell.srt) and [beacon.webm](beacon.webm) from the downloaded folder. Mark the sound for cue 2 at 8 s, then set A on cue 1 at 2 s and B on cue 3 at 14 s. Export and reopen the SRT. Its second line starts at `00:00:07,600`.

</details>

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

For offline use, choose **Code → Download ZIP** on GitHub, extract it and open `index.html` in a recent desktop browser.

Open a video and a UTF-8 SRT in either order. **Manual timing** opens automatically. You can also expand it during the demo. Pause at the start of a sound, select its subtitle and click **Set A**. One pin fixes a constant delay. For steady drift, set **B** near the other end. Either pin can come first.

**Replace A** or **Replace B** overwrites that pin with the selected line and current playhead time. Use **Undo** if you meant to navigate. **Show original** only switches the preview. **Export SRT** always saves the corrected times in a new file.

**Check a different line.** Find a recognizable sound on its own. **Go to cue** jumps to a prediction and temporarily locks marking. **Compare** does the same on its cue side. Its sound side returns to the stored observation. A browser seek can land a few milliseconds away, so the button treats a paused position less than 5 ms from that sound as a match. It never rounds or replaces the saved observation. Play the video, drag the app timeline or nudge to find the sound. A nudge by itself cannot confirm a match.

**Read the blue panel.** It compares the original and corrected times against the latest independent mark. With several checks it also reports the largest absolute error and its direction. **Find gap** suggests a start far from the ones you have sampled. Correct a bad mark by marking the same cue again. Cues that share an original start count once. Pinning that start excludes it from the checks until the pin is removed.

| Control | What it does |
| --- | --- |
| Timeline | Drag to seek. Orange shows the original ranges, green the correction, gold the pins and white the playhead |
| −100 ms / +100 ms | Pause and step. Hold Shift for 10 ms steps |
| Cue range | View up to 50 cues at a time. Selecting a line leaves the video in place |
| Compare sound ↔ cue | From anywhere, select the check behind the limit. At that sound, jump to its caption in the current preview. Press again to return. |
| Find nearest | Select the start closest to the playhead in the current preview |
| Find gap | With at least one pin, select a cue far from all existing marks, across every page |
| Undo / Reset pins | Reverse a pin edit or clear both pins. Checks stay and are recalculated. A reset can be undone |
| Load demo | Start over with the original sample. Loading a file also clears previous pins and checks |

### Limits

The browser must be able to play your video. The sample uses WebM with VP9 and Opus. Playback and SRT downloads were tested in Chromium and Firefox on Windows. Seeking precision depends on the video and browser.

Use a UTF-8 SRT up to 4 MiB and 12,000 cues. Each cue needs a `HH:MM:SS,mmm --> HH:MM:SS,mmm` range and text. Separate cues with blank lines. Numbering is optional and overlaps are allowed. The preview displays markup as text. A line beginning with a second time range inside the dialogue is treated as a missing separator, including a mistyped range such as `0:00:03.000 -->`. A rejected SRT leaves the previous edit and its downloads intact.

Pins must have different subtitle starts and preserve time order. Negative starts, durations that round to zero and results reaching 100 hours block export. A short video can clip a preview while the SRT retains the full range. Inserted or missing scenes may require separate corrections for each segment.

## Read the code

Start with the action you want to understand. The timing model accepts ordinary arrays. Only the controller reads browser state.

| Action | Follow the code | What must stay true |
| --- | --- | --- |
| Pin A or B | [Pin buttons](studio.js#L221) → [update](studio.js#L138) → [calibrate](sync.js#L52) | Both buttons use the original cue times. Two fast clicks record two independent pins. |
| Listen for a different sound | [select](studio.js#L48) → [renderTiming](studio.js#L74) → [analyzeTiming](sync.js#L89) | Selecting a row by itself cannot create a measurement. |
| Review a sound | [Bound calculation](sync.js#L81) → [Review action](studio.js#L81) | The returned `witness` is the observation behind a positive bound. Reviewing it never records a new sound. |
| Compare the two searches | [Nearest and gap](studio.js#L205) | Both measure distance. Nearest takes the minimum, gap takes the maximum. |
| Export either file | [Download handler](studio.js#L249) → [serialize](sync.js#L40) | Only the clock fields change. The input, preview and undo stack survive. |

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

1. `readSrt` keeps each original line and separator. `millis` checks the four time fields before combining hours, minutes, seconds and milliseconds.
2. `calibrate` and `minimumMiss` share `points`, which orders measurements by subtitle start. One pin shifts the whole track. Two pins map every start and end with the same formula.

   ```text
   video time = t0 + (subtitle time − sub0) × videoSpan / subtitleSpan
   ```

   The earlier pin maps subtitle time `sub0` to video time `t0`. In the matching edition, 14 seconds of subtitles span 12 seconds of video. The middle line becomes `2 + (10 − 3) × 12 / 14 = 8` seconds. The other edition gives `2 + (11 − 3) × 12 / 15 = 8.4`. Products use `BigInt` and each endpoint rounds once. The six-digit scale shown on screen is for display only.

3. `analyzeTiming` compares each independent sound against the adjusted cue start. Positive errors mean late captions. `worstAt` indexes the checks in newest-first order. For the same absolute error, the newest check wins.
4. `minimumMiss` supplies a bound for each triple. The strongest becomes `lowerBound`. For a positive result, `witness` holds the cue index and heard time of the newest check attaining it. A missing fit or missing pin gives `null`. Zero means the test found no positive lower bound. A useful copy might still exist.
5. `copy` is either `null` or a whole-file shift, its new maximum error and the number of marks it makes worse. Before offering it, the model checks every timestamp, including cues nobody marked.
6. `serialize` rewrites the two timestamps in a copy. Dialogue, tags, numbering, spacing, line endings and a UTF-8 byte order mark survive.

### Browser controls

[**studio.js**](studio.js) connects the controls, local files and native video captions.

- Each pin stores a cue index and an integer video time. Undo restores a pair of pins. Every change starts from the original track. The `actions` table holds six bindings. Slot 0 or 1 edits a pin. A null slot records a check without creating an undo step. A demo cue supplies its exact time even while an earlier seek is still in progress.
- `select` records a sound only when it receives an explicit measurement. `sharesPin` excludes calibration points. `renderTiming` uses the report for the blue panel, lower bound and optional download. Only that second download applies the shift during `serialize`.
- **Find gap** scores each cue by its shortest distance in the original SRT to any pin or check. The highest score wins. Ties go to the first entry in file order. This also tests extrapolation when both pins are near the middle.
- `update` refreshes controls and previews. Its `locked` table spells out the input each control needs. A video error leaves a valid subtitle export available. Rebuilding the preview re-enables the text track before reading the browser’s cue list. Playback updates the clock, slider and mark button without rebuilding captions. A rejected import leaves the current track intact.

## Verify

Run `node --test` with Node.js 24. The 179 tests use built-in modules. [Timing](tests/sync.test.js), [bounds and independent verification](tests/limits.test.js), [reviewing the decisive check](tests/review.test.js), [tap uncertainty](tests/uncertainty.test.js), [measurement guards](tests/check.test.js), [multiple checks and gap search](tests/audit.test.js), [rapid input and undo](tests/pins.test.js), [file handling](tests/files.test.js), [playback](tests/studio.test.js) and [packaging](tests/package.test.js) can each be run separately. The controller tests use an in-memory page and player.

For a quick browser check, double-click each demo pin in succession, then press **Check · 8s**. Expect A at 2 s, B at 14 s and cue 2 at 8 s. Undo once for 9 s and again for 10 s. Press near the edge of the last pin and release just outside it to check the small release margin. A click in the gap should do nothing.

**Code Olympics Winter Championship 2026 · Sprint.** The [official counter](https://codeolympics.com/winter-2026/sprint_count.py) reports **300 / 300** under the [competition rules](https://codeolympics.com/winter-2026/brief/). Save the counter one directory above this folder and run `python ../sprint_count.py .`. The counter asks for a manual check of `docs/after-bell.srt`, `docs/four-bells.srt` and `docs/six-bells.srt`. They contain three, four and six plain subtitle records respectively. The films are optional viewing. No code is loaded from `docs/`.

| Source | Counted lines |
| --- | ---: |
| `index.html` | 27 |
| `style.css` | 35 |
| `studio.js` | 172 |
| `sync.js` | 66 |

## AI and asset credits

OpenAI Codex implemented and tested TwinCue, wrote the technical notes and created the original lighthouse, chimes and films. Antigravity Neon Extra High wrote the introduction, four-bell overview and opening of the tap experiment, reviewed pin handling and cue search, and independently calculated the 14, 100 and 105 ms bounds. DeepSeek reviewed the first-use flow and suggested the three-event demo. Antigravity reviewed timing, file handling, layout and rapid input. Antigravity Neon Extra High independently checked the lower bound, identified clipping and rounding counterexamples, and challenged the copy with cases where a different speed or a fractional shift wins. These cases are covered by tests. Its later review helped separate timing analysis from rendering and identified boundary cases for the independent model tests.

In first-use reviews, Antigravity Neon Extra High proposed actions from visible screen text before seeing the source, the README or the expected outcomes. Codex replayed those actions in a browser. These simulated reviews led to clearer overwrite labels, the prediction guard, gap selection, the persistent worst-error report and the numbered demo with separate manual controls.

The app uses built-in Web APIs. Asset production used custom offline scripts, Pillow, NumPy, Canvas via `@napi-rs/canvas` and FFmpeg. Waveforms in the films come from the original audio. TwinCue itself relies on your listening and performs no automatic audio analysis.

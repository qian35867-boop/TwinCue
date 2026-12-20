# TwinCue

**Cue 3 is early. Why check cue 4?**

TwinCue syncs drifting SRT files offline in your browser from sounds you mark by ear. Two pins set the speed and offset. Extra sound marks test the fit and can point to one pair worth checking first.

[**Try the pin example**](https://qian35867-boop.github.io/TwinCue/?pin) · [Watch 18 seconds](https://qian35867-boop.github.io/TwinCue/docs/recheck.mp4) · [Sync your own SRT](https://qian35867-boop.github.io/TwinCue/) · [Test the claim](#what-can-one-bad-mark-explain) · [Trace one sound](docs/reading.md) · [Source map](#read-the-code) · [Verify](#verify)

**Code Olympics Winter 2026 · Sprint** · 300 counted lines · Built-in Web APIs

1. In the [pin example](https://qian35867-boop.github.io/TwinCue/?pin), the biggest miss is **cue 3, 494 ms early**.
2. Press **Recheck #4 (Pin B)**. The player pauses at 14 s. Row 4 shows a subtitle that originally started at 15 s. No mark changes.
3. Tick **Switch SRT**. Only the timing of the last input cue changes. Both checks now read **On time**. The original start of cue 3 was right all along.

[![Cue 2 is 462 ms early and cue 3 is 494 ms early. TwinCue suggests Pin B. Watch the 18-second walkthrough.](docs/recheck.png)](https://qian35867-boop.github.io/TwinCue/docs/recheck.mp4)

**Why #4?** Leave out #4 and one speed and offset can match every remaining start exactly. Omit any other mark and the best possible fit still misses by at least **30 ms**. That is what **Without it 0 ms · Others ≥30 ms** means. Listen to the pair before changing it. [Inspect all four calculations](docs/experiments.md#which-mark-should-i-recheck).

**Offline** · Extract the ZIP and open `index.html` in a browser. No install or server is required. The footer links **Pin example** and **4-mark test** open separate local tabs so your current work stays in place.

<details>
<summary>Check all three views offline in under a minute</summary>

Disconnect from the network, then open the local page. Each screenshot below uses the bundled clip and the regular controls.

| View | Action | What to look for |
| --- | --- | --- |
| Main page | Press the four numbered controls in order, then **Compare** | At 8.400 s, the checked row reads **400 ms late**. |
| Pin example | Read rows 2 and 3, then press **Recheck #4** | Both are early. The playhead moves to the final bells at 14 s. |
| 4-mark test | Read rows 2 and 3, then press **Switch SRT** | The checks begin on opposite sides. Row 3 changes from **429 ms late** to **1000 ms late**. |

Use **Export SRT** and open the downloaded file in a text editor. The time labels and errors belong to the editor. Only the two clock fields in each subtitle can change.

</details>

## Two files, four sounds

Open the [4-mark test](https://qian35867-boop.github.io/TwinCue/?four) with the same recording. This time the third subtitle starts at 9.420 s. Cue 2 ends up **462 ms early**.

1. Tick **Switch SRT**. Only the final cue in the input file changes. Cue 3 is now **1,000 ms late**. **Recheck #3** appears because dropping any other mark still leaves at least 404 ms.
2. Tick **Exclude cue 3’s check**. All three remaining marks line up. The caption stays in the file.
3. Clear **Switch SRT**. With that very same check excluded, cue 2 is **462 ms early** again.

[![The two checks point in opposite directions, 462 ms early and 429 ms late. Watch the 20-second comparison.](docs/contrast.png)](https://qian35867-boop.github.io/TwinCue/docs/contrast.mp4)

The larger miss **could** come from a single bad mark. In the first file, even the best single omission leaves **215 ms**. The three numbers describe different choices.

| With the first SRT | Smallest worst error on marked starts |
| --- | ---: |
| Keep both pins exactly where you put them | 462 ms |
| Allow any positive speed and offset, keep every observation | 404 ms |
| Also allow one observation to be wrong, even a pin | 215 ms |

Only the first row describes **Export SRT**. The other two test what could be fixed by retiming the file. A [convex hull calculation](docs/experiments.md#the-best-error-over-all-marked-starts) gives exact answers for rounded starts. It assumes the retained marks are accurate. Cue lengths, file limits and unmarked lines still need separate checks.

## What can one bad mark explain?

The list shows what happened at the current settings. In the pin example the four labels read **Pin A**, **462 ms early**, **494 ms early**, **Pin B**. Change the last subtitle and both middle rows read **On time**.

**Recheck** answers a different question. Could you get close to all the other sounds if you ignored just one observation and chose a new speed and offset? Try each omission in cue order. Smaller numbers mean a closer fit.

| Recording and marks | TwinCue reports | Minimum worst error after dropping each mark, in ms | Best |
| --- | --- | --- | --- |
| Pin example | Recheck #4 | 30, 247, 231, 0 | 0 ms |
| Four-mark test | At least 215 ms | 399, 215, 231, 404 | 215 ms |
| Five marks, crossed sounds | At least 30 ms | 50, 50, 50, 30, 30 | 30 ms |
| Five marks, distant cut | Recheck #4 | 50, 50, 50, 0, 49 | 0 ms |
| Five marks, rounding matters | Recheck #1 | 1, 2, 3, 3, 2 | 1 ms |
| Six marks, increasing sounds | At least 20 ms | 50, 50, 50, 50, 20, 49 | 20 ms |

**Why the last row matters.** Every sound is later than the previous one. A check near the pins can still distract from a change in speed further along the track. Leaving out #2 costs 50 ms. Even the best single omission costs 20 ms, so **Recheck** stays hidden.

Run `node --test tests/evidence.test.js` for the six rows. The [test](tests/evidence.test.js) checks the labels and verifies each number independently using positive speeds and rounded start times. File limits can add further constraints. [See the five and six inputs and the proof](docs/experiments.md#why-the-suggestion-is-conditional).

## Check the result

From the project folder, run `node --test tests/proof.test.js` with Node.js 24. It checks all four omissions in each of the three examples and compares exports in memory.

| Try it | Expected result | Evidence |
| --- | --- | --- |
| Press **Recheck #4 (Pin B)** in the [pin example](https://qian35867-boop.github.io/TwinCue/?pin) | The player selects cue 4 and pauses at 14 s. Both downloads remain byte-for-byte identical. | [Pin example](tests/proof.test.js#L178) |
| Press **Compare** twice in a fresh [4-mark test](https://qian35867-boop.github.io/TwinCue/?four) | The paused player alternates between the caption at 7.538 s and the sound at 8.000 s. Press play to listen. | [Review action](studio.js#L148) |
| Exclude cue 3’s check in each edition | With the pins fixed, one file still misses by 462 ms. The other fits the remaining marks exactly. | [SRT switch](studio.js#L322) · [analyzeTiming](sync.js#L177) |
| Use **Export SRT** before and after excluding that check | Within each edition, the two files are identical, all four captions included. **Export copy** can change. | [Export check](tests/proof.test.js#L103) |
| Allow any one observation to be wrong, then refit | The independent test finds **215 ms** and **0 ms** as the two best possible worst errors. | [All omissions](tests/proof.test.js#L61) · [Interval test](tests/test_speed_window.js#L18) |

[Watch all four omissions](https://qian35867-boop.github.io/TwinCue/docs/marks.mp4) · [Inspect the two SRT files and the numbers](docs/experiments.md#one-bad-mark) · [Run the full suite and count the source](#verify)

## Try it in 15 seconds

In the three-cue demo, both endpoint captions land on their sounds. A different cut leaves the middle line 400 ms late.

[![TwinCue with the middle caption visible at 8.400 s, 400 ms after its sound. Open the demo.](docs/studio.png)](https://qian35867-boop.github.io/TwinCue/)

Open the [guided demo](https://qian35867-boop.github.io/TwinCue/) or click **Load demo**. The *Beacon Bay* clip has a known sound at 8 s. The two pins use only the first and last sounds. Each numbered button selects its own cue and time. Use Tab and Space for keyboard control.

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

**What if one mark is completely wrong?** With two valid pins and at least two independent checks, TwinCue can show a second bound that survives discarding any one mark, including a pin. [Try four marks where at least 215 ms survives](docs/experiments.md#one-bad-mark). When the best omission allows an exact match, the player still shows the ±50 ms scenario if it applies.

**Which sound should I check again?** With two valid pins and at least two active checks at different starts, **Recheck** can point to a pin or an independent check. Leave out that mark and some forward clock can fit the remaining marked starts to within **1 ms**. Every other single omission costs **at least 2 ms**. The button shows the best error for that omission and the smallest error among the alternatives. This test allows a new speed and offset. It excludes cue lengths and file limits, and changes nothing in the export. The largest miss and the strongest evidence can also come from different lines. [Try four bells](docs/experiments.md#four-bells) or [listen for a late caption among six](docs/experiments.md#six-bells-one-late-caption).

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

**Keep your work.** With pins or checks on a personal track, TwinCue asks before replacing either file or loading the demo. Cancel to keep editing. Invalid subtitles leave the current track in place. Resetting the pins and removing every check also ends this protection, even if you can still undo the reset.

Export before leaving the page. Your browser may skip its exit warning. An SRT saves the corrected captions. Pins, checks and undo history live only in this tab.

To work locally, choose **Code → Download ZIP** on GitHub and extract the whole folder. Keep `beacon.webm` beside `index.html` to use the example. Video and subtitle files stay in the browser.

Open a video and a UTF-8 SRT in either order. Wait for the subtitle filename or count to appear before replacing the video. A new video, SRT or demo cancels any unfinished import. **Manual timing** opens automatically. You can also expand it during the demo. Pause at the start of a sound, select its subtitle and click **Set A**. One pin fixes a constant delay. For steady drift, set **B** near the other end. Either pin can come first.

**Replace A** or **Replace B** overwrites that pin with the selected line and current playhead time. Use **Undo** if you meant to navigate. **Show original** only switches the preview. **Export SRT** always saves the corrected times in a new file.

**Check a different line.** Find a recognizable sound on its own. **Go to cue** jumps to a prediction and temporarily locks **Set A**, **Set B** and **Mark sound**, including when replacing a pin. Selecting another row keeps the lock. **Compare** applies the same lock on its cue side. Its sound side returns to the stored observation. The numbered demo buttons always use the known bell times. A browser seek can land a few milliseconds away, so the button treats a paused position less than 5 ms from that sound as a match. It never rounds or replaces the saved observation. Play the video or move the playhead to find the sound. The player's native scrubber unlocks marking once it settles more than 50 ms from a predicted time. Smaller changes may come from video frame rounding. Use the app timeline or Shift and a nudge button for a deliberate 10 ms step. A step clamped at the video edge leaves the lock in place. Only **Mark sound** records a check.

**Read the list.** A time labeled **Pin A** or **Pin B** is anchored. Rows with the same original start share the anchor. **Pin A & B** means both pins landed on that start. Undo or replace one of them before exporting. The buttons in **Manual timing** identify the exact caption you used. Each checked line shows how early or late its caption appears, or **On time**. It compares the regular export against your recorded sound. Without a valid correction it uses the original times. **Show original** only changes playback. **Excluded** keeps a check out of the report. Undoing a pin restores the previous check label. These labels never enter the SRT.

**When do the extra controls appear?** With zero or one pin, the editor shows the errors you measure against the original or one-pin times. **Compare** needs two valid pins, at least one active check and a positive minimum error. **Recheck** needs a second active check and a clear winner. Pinning a measured start temporarily removes its check from the count.

**Read the blue panel.** It compares the original and corrected times against the latest independent mark. With several checks it also reports the largest absolute error and its direction. **Find gap** suggests a start far from the ones you have sampled. Cues that share an original start count once. Pinning that start excludes it from the checks until the pin is removed.

**Remove a mistaken tap.** Select the caption, open **Manual timing** and press **Delete check**. You can also hold **Shift** and click **Mark sound** when it is enabled. Only the selected row’s check disappears, even if you excluded it earlier. A caption with the same start cannot erase a neighbor’s check. Pin undo leaves checks alone. Use **Exclude check** to try a reversible change.

**Set aside a suspect check.** Select its row and tick **Exclude check** in **Manual timing**. The report and **Export copy** update immediately. **Find gap** can suggest the missing start again. Untick the same box to restore the original observation, or mark that start again to replace it. The count of excluded checks stays visible. Neither action changes the pins, their undo history or **Export SRT**.

| Control | What it does |
| --- | --- |
| Timeline | Drag to seek. Orange shows the original ranges, green the correction, gold the pins and white the playhead |
| −100 ms / +100 ms | Pause and step. Hold Shift for 10 ms steps |
| Cue range | View up to 50 cues at a time. Selecting a line leaves the video in place |
| Recheck | Select a suggested pair and pause at its saved sound. Nothing is excluded, recorded or exported. |
| Compare sound ↔ cue | From anywhere, select the check behind the limit. At that sound, jump to its caption in the current preview. Press again to return. |
| Exclude check | Set aside or restore the selected independent check without changing its time |
| Delete check or Shift + click Mark sound | Delete the check on this row, including an excluded one. This keeps both pins. Record it again to restore it. |
| Find nearest | Select the start closest to the playhead in the current preview |
| Find gap | With at least one pin, select a cue far from all existing marks, across every page |
| Undo / Reset pins | Reverse a pin edit or clear both pins. Checks stay and are recalculated. A reset can be undone |
| Load demo | Start over with the original sample. Loading a file also clears previous pins and checks |

### Limits

The browser must be able to play your video. The sample uses WebM with VP9 and Opus. Playback and SRT downloads were tested in Chromium and Firefox on Windows. Seeking precision depends on the video and browser.

Use a UTF-8 SRT up to 4 MiB and 12,000 cues. Each cue needs a `HH:MM:SS,mmm --> HH:MM:SS,mmm` range and text. Separate cues with blank lines. Numbering is optional and overlaps are allowed. The preview displays markup as text. A line beginning with a second time range inside the dialogue is treated as a missing separator, including a mistyped range such as `0:00:03.000 -->` or `00:00:03 -> 00:00:04`. Dialogue such as `12:34:56 --> meet here` is allowed. A rejected SRT leaves the previous edit and its downloads intact.

A `.txt` file with SRT content works too. For example, `edit.en.TXT` becomes `edit.en.synced.srt`. Timing lines may end in up to four position fields named `X1`, `X2`, `Y1` or `Y2`, in any order. Values may be nonnegative integers or decimals. TwinCue preserves fields such as `X1:1.5 Y2:40` without applying them to the preview.

**CC off · overlap** means the input has more than 32 simultaneous cues somewhere. Laying out hundreds of captions at once can stall the browser. TwinCue skips building native captions for this track and keeps the entire subtitle list, timeline and downloads. Adjacent cues that touch at a boundary do not overlap. A normal import restores the overlay.

Pins must have different subtitle starts and preserve time order. Negative starts, durations that round to zero and results reaching 100 hours block export. A short video can clip a preview while the SRT retains the full range. Inserted or missing scenes may require separate corrections for each segment.

## Verify

If you already have the project, run `node --test` inside its folder with Node.js 24. To check a fresh copy, start in an empty directory.

```sh
git clone https://github.com/qian35867-boop/TwinCue.git
cd TwinCue
node --test
```

The default suite uses only Node built-ins. Its controller tests supply an in-memory page, player and download sink. [Check both editions and their exports](tests/editions.test.js).

<details>
<summary>Run the same workflow in Chromium and Firefox, offline</summary>

[This optional browser test](tests/test_browser.cjs) opens the local HTML file with networking disabled. It checks rapid pinning and undo, actual playback and active native captions, Compare, a paused seek, a page reload, a failed import and three cancelled replacements. It also uses Shift and the keyboard to remove checks, then records them again. It reads the downloads from disk and checks every byte, including the BOM and mixed line endings. It also verifies that simultaneous captions remain separate in the player and the exported file.

In a disposable copy, install Playwright for this test only. The app and the default suite never load it. Installation needs a connection. The two test runs work offline.

```sh
npm install --no-save --no-package-lock playwright@1.62.1
npx playwright install chromium firefox
node tests/test_browser.cjs chromium
node tests/test_browser.cjs firefox
```

</details>

| Area | Tests |
| --- | --- |
| Calculation | [SRT and calibration](tests/sync.test.js) · [Rounding and lower bounds](tests/limits.test.js) · [All pin choices and exact omission costs](tests/clock.test.js) · [Tap uncertainty](tests/uncertainty.test.js) · [One bad mark](tests/one-out.test.js) |
| Review | [Recheck and its counterexamples](tests/recheck.test.js) · [Decisive check](tests/review.test.js) · [Measurement guards](tests/check.test.js) · [Several checks and gap search](tests/audit.test.js) |
| Browser and files | [Rapid input and undo](tests/pins.test.js) · [Imports and exports](tests/files.test.js) · [Playback](tests/studio.test.js) · [Packaging](tests/package.test.js) |

For a quick browser check, double-click each demo pin in succession, then press **Check · 8s**. Expect A at 2 s, B at 14 s and cue 2 at 8 s. Undo once for 9 s and again for 10 s. Press near the edge of the last pin and release just outside it to check the small release margin. A click in the gap should do nothing.

**Code Olympics Winter Championship 2026 · Sprint.** The [official counter](https://codeolympics.com/winter-2026/sprint_count.py) reports **300 / 300** under the [competition rules](https://codeolympics.com/winter-2026/brief/). Save the counter one directory above this folder and run `python ../sprint_count.py .`. The counter flags five plain subtitle files for manual review. [After the bell](docs/after-bell.srt) has three cues, [four bells](docs/four-bells.srt) and both [first](docs/one-bad-mark.srt) and [second](docs/one-late-cue.srt) editions each have four, and [six bells](docs/six-bells.srt) has six. All are optional examples. No code is loaded from `docs/`.

| Source | Counted lines |
| --- | ---: |
| `index.html` | 32 |
| `style.css` | 34 |
| `studio.js` | 158 |
| `sync.js` | 76 |

## Read the code

[Follow one sound through five expanded excerpts](docs/reading.md) from recording the tap to deciding which line to replay. The examples link to the running source and are checked against it by the default test suite.

[sync.js](sync.js) works with integer milliseconds. [studio.js](studio.js) connects that model to the page. Follow three values through the editor.

| Value | Who changes it | Who reads it |
| --- | --- | --- |
| `source` | Opening a file or switching editions | Calibration starts with its original cues. The serializer keeps the original lines. |
| `fit` | `update` clears the previous result before each calibration | The preview can switch back to `source`. Regular export always uses `fit`. |
| `edit.marks` | A sound replaces the observation at that start. Exclusion changes a flag. Deletion removes only the selected row’s observation. | The report uses active checks. Undo changes the pins and keeps the observations. |

Open [the data types](sync.js#L5) and [the report fields](sync.js#L160) to see what each number means. A mark pairs a zero-based cue index with a time in milliseconds. The report names both the largest measured miss (`worstAt`) and the check behind the strongest bound (`witness`). They can point to different captions.

**Which observations can matter?** Plot each marked start against its heard time. The upper and lower chains of the convex hull enclose the points. Scan the gap between each edge and the observations it spans. A separate scan catches backward jumps, since a clock must run forward. A pair or triple then proves the exact minimum for the full set of rounded starts. [Work through five marks where both the pin line and the outside line fall short](docs/experiments.md#the-best-error-over-all-marked-starts).

**Why only three more fits?** Dropping a mark outside that pair or triple leaves the proof intact. Dropping one of its members can only improve or preserve the result. Refit after each of those two or three omissions. This gives both the best and the second-best cost in O(k log k) time and O(k) space for k marks. **Recheck** appears if the first is 0 or 1 ms and the second is at least 2 ms. [Check the proof and its scope](docs/experiments.md#why-the-suggestion-is-conditional).

| Action | Follow the code | What must stay true |
| --- | --- | --- |
| Pin A or B | [Pin buttons](studio.js#L289) → [update](studio.js#L212) → [calibrate](sync.js#L87) | Both buttons use the original cue times. Two fast clicks record two independent pins. |
| Listen for a different sound | [select](studio.js#L91) → [renderTiming](studio.js#L138) → [analyzeTiming](sync.js#L177) | Selecting a row by itself cannot create a measurement. |
| Review a sound | [bestClock](sync.js#L119) → [Review action](studio.js#L148) | The returned `witness` is the observation behind a positive bound. Reviewing it never records a new sound. |
| Recheck a suggested mark | [Omission costs](sync.js#L194) → [Recheck action](studio.js#L155) | The selected mark can be a pin. The action pauses without changing the calibration or exports. |
| Compare the two searches | [Nearest and gap](studio.js#L274) | Both measure distance. Nearest takes the minimum, gap takes the maximum. |
| Export either file | [Download handler](studio.js#L312) → [serialize](sync.js#L66) | Only the clock fields change. The input, preview and undo stack survive. |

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

<details>
<summary>Reproduce all four omissions in Node.js</summary>

Each row drops one observation, including the two endpoints in turn. Each remaining triple gets its own choice of speed and offset. The smallest of the four results is the best any one omission can do.

```js
const { minimumMiss } = require('./sync')
const starts = [2000, 8000, 9420, 15000].map(start => ({ start }))
const marks = [2000, 8000, 8420, 14000].map((time, index) => [index, time])

const bounds = marks.map(omitted => {
  const remaining = marks.filter(mark => mark !== omitted)
  return minimumMiss(starts, ...remaining)
})
console.log(bounds, Math.min(...bounds))
```

Expect `[ 399, 215, 231, 404 ] 215`. The [Bound calculation](sync.js#L157) helper `minimumMiss` also works on the full set. For these four marks it returns **404**. [Check all four choices independently](docs/experiments.md#one-bad-mark).

</details>

### Timing model

[**sync.js**](sync.js) works with integer milliseconds and has no player or page state.

1. `readSrt` keeps each original line and separator. `timingLine` validates the complete range in one match. The parser converts both groups of four numbers from hours, minutes, seconds and milliseconds in one pass. To check overlap in any file order, the parser sorts the starts and ends separately. If start 33 precedes end 1, all 33 are active then. The same comparison slides along the file.
2. `calibrate` uses `points` to order the pins by subtitle start. One pin shifts the whole track. Two pins map every start and end with the same formula.

   ```text
   video time = t0 + (subtitle time − s0) × videoSpan / subtitleSpan
   ```

   The earlier pin maps subtitle time `s0` to video time `t0`. In the matching edition, 14 seconds of subtitles span 12 seconds of video. The middle line becomes `2 + (10 − 3) × 12 / 14 = 8` seconds. The other edition gives `2 + (11 − 3) × 12 / 15 = 8.4`. Products use `BigInt` and each endpoint rounds once. The six-digit scale shown on screen is for display only.

3. `analyzeTiming` compares each independent sound against the adjusted cue start. Positive errors mean late captions. `worstAt` indexes the checks in newest-first order. For the same absolute error, the newest check wins. The two four-mark examples open at the sound for cue 2. Their preset checks have no recording order, so cue 2 has priority until you record a new check.
4. `bestClock` returns the smallest worst error and two or three observations that prove it. The convenience function `minimumMiss` returns just the number. A missing fit or pin gives `null` for `lowerBound`. Zero means some forward clock agrees with every rounded marked start. The current pins may still miss. For a positive result `witness` identifies an off-time member of the proof. With at least two checks, `oneOut` gives the smallest cost of a single omission. If one choice gets within 1 ms and all alternatives cost at least 2 ms, `recheck` identifies that mark and gives the exact cost of the runner-up.
5. `copy` is either `null` or a whole-file shift, its new maximum error and the number of marks it makes worse. Before offering it, the model checks every timestamp, including cues nobody marked.
6. `serialize` rewrites the two timestamps in a copy. Dialogue, tags, numbering, spacing, line endings and a UTF-8 byte order mark survive.

### Browser controls

[**studio.js**](studio.js) connects the controls, local files and native video captions.

- `load` identifies each built-in track by its object identity. All examples share the sample recording. The two three-cue tracks set `edit.guided`. The `?pin` and `?four` experiments use different third cue times and the same four saved sounds. Both offer a shortcut to exclude cue 3's check. Opening a personal file with identical bytes cannot import those measurements.
- Each pin stores a cue index and an integer video time. Undo restores a pair of pins. Every change starts from the original track. The `actions` table holds six bindings. Slot 0 or 1 edits a pin. A null slot records a check without creating an undo step. The exclusion flag stays on a check until it is restored, replaced or removed. A demo cue supplies its exact time even while an earlier seek is still in progress.
- `select` records a sound when it receives one mark, deletes a row’s check on an empty list and leaves observations alone when navigating. `slots` lists the pin names at the original start. Only a start with no pins can be checked independently. `renderTiming` uses the report for the blue panel, lower bound and optional download. Only that second download applies the shift during `serialize`.
- **Find gap** scores each cue by its shortest distance in the original SRT to any pin or check. The highest score wins. Ties go to the first entry in file order. **All marked** stays visible as you move between rows until another edit reopens the search. This also tests extrapolation when both pins are near the middle.
- `update` compares the player's current readiness with the previous `ready` state before refreshing controls. Only a transition to ready can move the sample to its opening sound. Its `locked` table spells out the input each control needs. A video error leaves a valid subtitle export available. Rebuilding the preview re-enables the text track before reading the browser’s cue list. Playback updates the clock, slider and mark button without rebuilding captions. A rejected import leaves the current track intact.

## AI and asset credits

- **OpenAI Codex** implemented the editor and timing model, wrote the tests and technical notes, and created the original lighthouse, chimes and films. It replayed suggested actions and checked real downloads in Chromium and Firefox.
- **Antigravity Neon Extra High** drafted the introduction and walkthrough copy, reviewed the controls and timing analysis, checked error bounds independently and contributed counterexamples involving rounding, tied omissions and reversed sounds. It wrote the replacement confirmation and the **Delete check** control, fixed a race with pending file reads and revised the timing report and control states with Codex guidance. Its reviews informed the replay suggestion, check exclusions and the two-file exercise.
- **DeepSeek** reviewed the first-use flow, suggested the three-event demonstration and provided a five-mark example where two reference lines underestimated the best possible error. AI first-use reviews were simulations. The listening decisions in a real edit belong to the user.

The 18- and 20-second walkthroughs use paused browser captures with added pointers, labels, sound and charts. The expanded code tour uses Prettier for formatting and Acorn to check the excerpts against the running source. The films use the original audio for their waveforms. Asset production used custom offline scripts, Pillow, NumPy, Canvas via `@napi-rs/canvas` and FFmpeg. The app runs on built-in Web APIs and does no automatic audio analysis.

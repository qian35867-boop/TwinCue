# TwinCue

**Code Olympics Winter 2026 · Sprint** · Offline SRT timing editor

One bell rings at 2.000 seconds. You can put its caption exactly on the beat or move it 404 ms late to get a better score across the whole track. **Which would you keep?**

[Watch the 16-second comparison with sound](docs/audition.mp4) · [Try all three timings](index.html?four) · [Read the timing proof](docs/experiments.md#the-error-floor)

## Hear it in three passes

Download or clone the project, keep the files together and open [index.html](index.html) in a current desktop browser. No server, installation, account or network connection is needed. Use the extracted files if your repository viewer shows source code.

1. Click **Compare 3**. In the new tab, select **01 [Low bell]**.
2. Click **Replay #1**. Switch between **Pinned**, **Shift** and **Best fit** during playback. The video keeps running and only the subtitles change.
3. Press **Replay #1** after each switch to hear the same second of lead-in. Listen for the bell and watch when the caption appears. **Original** plays the input timings.

[![Best fit gives a smaller worst miss. Cue 1 now starts 404 ms after the low bell.](docs/refit.png)](docs/audition.mp4)

The buttons show the largest absolute miss across the two pins and the included checks. The blue report stays tied to the pinned edit. The list, replay offset, **Go to cue** and **Find nearest** follow the selected preview.

| Choice | What changes | Cue 1 | Largest miss | Download suffix |
| --- | --- | ---: | ---: | --- |
| Pinned | Keep both references exact | On time | 462 ms | `.synced.srt` |
| Shift | Keep that speed and move all captions 16 ms later | 16 ms late | 446 ms | `.balanced.srt` |
| Best fit | Change speed and offset using all four observations | 404 ms late | 404 ms | `.refit.srt` |

**Pinned** protects the two moments you trust. The other choices appear only when they legally reduce the worst miss. **Shift** warns how many observations get worse. Each named export writes that specific track regardless of the preview. Listening never changes a pin or a download.

## Can you spot the suspect mark?

Open [the pin example](index.html?pin). The four rows read **Pin A**, **462 ms early**, **494 ms early**, **Pin B**. Cue 3 has the largest miss but **Recheck #4** points to Pin B, which has zero error in the pinned version. Dropping B allows the other three sounds to line up. Dropping any other mark leaves at least 30 ms of error. Press **Recheck #4**, then **Replay #4**. Use **Switch SRT** to change only the source time of the fourth caption. Both checks now agree.

In [Compare 3](index.html?four) even the best single omission leaves **215 ms**. That difference is why TwinCue sometimes recommends a replay and sometimes gives you a lower bound. It never silently discards a mark.

## Sync a real file

1. Try the [guided demo](index.html). Click **1. Pin A**, **2. Pin B**, then **3. Check**. The three bells line up. **Try 1s cut** makes the middle caption 400 ms late. Try **Shift** and listen again.
2. Choose **Open video** and **Open SRT** in either order. Select a row, listen, and pause at the start of its sound. Use **−100 ms** or **+100 ms** for coarse adjustment. Hold Shift for 10 ms steps.
3. Set **A**. One pin shifts the file. Set **B** at a distant cue to correct drift. Use **Mark sound** on other rows to test the result. A direct **Go to cue** jumps to a prediction. Play or move the clock before recording it as evidence.
4. Select a check to **Exclude** it temporarily or **Delete check** to remove it. Shift-clicking **Mark sound** also removes that row's check. **Undo** restores pin changes, including **Reset pins**. Check changes are separate. Editing returns the preview to the pinned track when available.
5. Export the version you prefer. Reopening the page clears the session. Your files stay in the browser's memory.

[See the guided editor](docs/studio.png) · [Try the supplied SRT files](docs/experiments.md#files-for-practice) · [Read the source walkthrough](docs/reading.md)

### Limits

- Use a browser that supports ES2022, native WebVTT captions and your video's codecs. The sample uses WebM with VP9 and Opus. Manual marks depend on your hearing, the player and seek precision. The editor does no speech detection or audio analysis.
- Use UTF-8 SRT or SRT-formatted text, up to 4 MiB and 12,000 cues. Separate blocks with a blank line. Each needs text and a positive duration. Example input is `1:02:03.004 --> 01:02:05,006`. Exports normalize both clocks to `HH:MM:SS,mmm` and preserve the surrounding file. The [format notes](docs/experiments.md#files-for-practice) cover markup, coordinates and malformed input.
- At more than 32 simultaneous cues, **CC off · overlap** disables the video overlay. The list and all calculations and downloads still work. The video may end before the subtitles do.
- Pins require different starts and the same time order on both clocks. A negative start, a duration rounding to zero or a result reaching 100 hours blocks that calibration. A single speed and offset cannot generally repair cuts. The [bound](docs/experiments.md#the-error-floor) concerns the marks. A valid full-file export may be harder.

## Verify

Run these commands from the project folder with Node.js 24. The built-in test runner needs no packages.

```sh
node --test
node --test tests/proof.test.js tests/evidence.test.js
```

Two calculations you can run separately with Node show the difference between keeping pins and fitting all marks.

```js
const { calibrate } = require('./sync')
const cues = [2000, 8000, 9420, 15000].map(start => ({ start, end: start + 420 }))
const pinned = calibrate(cues, [[0, 2000], [3, 14000]])
console.log(pinned.cues.map(c => c.start).join(' '))
```

Expect `2000 7538 8849 14000`.

```js
const { bestClock } = require('./sync')
const starts = [2000, 8000, 9420, 15000].map(start => ({ start }))
const marks = [2000, 8000, 8420, 14000].map((t, i) => [i, t])
const costs = marks.map(drop => bestClock(starts, marks.filter(m => m !== drop)).cost)
console.log(bestClock(starts, marks).cost, Math.min(...costs))
```

Expect `404 215`.

<details>
<summary>Six independently checked examples</summary>

| Recording and marks | TwinCue reports | Minimum worst error after dropping each mark, in ms | Best |
| --- | --- | --- | --- |
| Pin example | Recheck #4 | 30, 247, 231, 0 | 0 ms |
| Four-mark test | At least 215 ms | 399, 215, 231, 404 | 215 ms |
| Five marks, crossed sounds | At least 30 ms | 50, 50, 50, 30, 30 | 30 ms |
| Five marks, distant cut | Recheck #4 | 50, 50, 50, 0, 49 | 0 ms |
| Five marks, rounding matters | Recheck #1 | 1, 2, 3, 3, 2 | 1 ms |
| Six marks, increasing sounds | At least 20 ms | 50, 50, 50, 50, 20, 49 | 20 ms |

[Evidence tests](tests/evidence.test.js) compare the actual interface to a separate rational speed-interval search. [All four omissions](docs/experiments.md#one-bad-mark) include the pins.

</details>

### Browser checks and line count

Optional [file and player checks](tests/test_browser.cjs) and [live comparisons](tests/test_audition.cjs) use Playwright only as an external test driver. With Playwright and the selected browser available in your test environment, run both commands. You can also use `firefox`, `chrome` or `msedge` as the last argument.

```sh
node tests/test_browser.cjs chromium
node tests/test_audition.cjs chromium
```

All runtime code uses browser APIs. Place the [official counter](https://codeolympics.com/winter-2026/sprint_count.py) beside the project directory and run `python -B ../sprint_count.py .` from inside the project. The five source files total **300 charged lines** under the [Sprint rules](https://codeolympics.com/winter-2026/brief/). The six SRTs flagged for review contain only sample subtitles.

## Read the code

| Question | Entry points |
| --- | --- |
| Where do the files and examples enter? | [readSrt](sync.js#L23) · [New session](studio.js#L130) · [Timing examples](examples.js#L11) · [SRT switch](studio.js#L134) |
| How does a click become an observation? | [Pin buttons](studio.js#L171) · [record](studio.js#L164) · [update](studio.js#L107) · [the data types](sync.js#L5) |
| What is the best possible error? | [calibrate](sync.js#L91) · [bestClock](sync.js#L124) · [analyzeTiming](sync.js#L187) · [the report fields](sync.js#L168) |
| What should I replay? | [Omission costs](sync.js#L204) · [Recheck action](studio.js#L73) · [Nearest cue](studio.js#L156) · [Pin example](tests/proof.test.js#L180) |
| Which track am I hearing? | [Review choices](studio.js#L66) · [preview](studio.js#L91) · [select](studio.js#L37) · [drawRow](studio.js#L54) |
| Will it export the same times? | [Download handler](studio.js#L196) · [serialize](sync.js#L69) · [Private files](tests/audition.test.js#L180) · [Export check](tests/proof.test.js#L103) |
| What checks the proof? | [All omissions](tests/proof.test.js#L61) · [Interval test](tests/test_speed_window.js#L18) · [How the tests differ](docs/experiments.md#independent-check) |

## AI and asset credits

- **OpenAI Codex** implemented the editor and timing model, wrote the tests and technical notes, and created the original lighthouse, chimes and films. It integrated the interface with the Sprint line limit, tested the algorithms independently and checked actual downloads in Chromium, Firefox, Chrome and Edge.
- **Antigravity Neon Extra High** drafted the introduction and walkthrough copy, reviewed the controls and timing analysis, checked error bounds independently and contributed counterexamples involving rounding, tied omissions and reversed sounds. It wrote the replacement confirmation and the **Delete check** control, fixed a race with pending file reads and revised the timing report and control states with Codex guidance. It also reviewed how to separate editing from listening and suggested displaying the cost at each pin. It extended the SRT parser, wrote the multi-point speed correction, shared download logic and simpler layout, and revised the exact rounding after a test exposed a quarter-millisecond edge case.
- **DeepSeek** reviewed the first-use flow, suggested the three-event demonstration and provided a five-mark example where two reference lines underestimated the best possible error. AI first-use reviews were simulations. The listening decisions in a real edit belong to the user.

The 16-second comparison uses native browser frames stepped along the same recording. Its waveform, labels and error bars are explanatory graphics added for the film. The audio is the same excerpt on each pass. The [earlier films](docs/experiments.md#earlier-films) document earlier controls. Asset production used original offline scripts, Pillow, NumPy, Canvas via `@napi-rs/canvas` and FFmpeg. The source tour uses Prettier and Acorn offline. None of these tools ship in the app.

# A smaller miss can sound worse

[Listen to three versions](audition.mp4) · [Open Compare 3](../index.html?four) · [Follow one cue in the source](reading.md) · [Return to the editor guide](../README.md)

## Same recording, three edits

A bell rings at 2 s. With both pins fixed, the [first file](one-bad-mark.srt) gets that bell exactly right but misses the next note by 462 ms. A different clock brings the worst miss down to 404 ms. The first bell now has to wait nearly half a second for its caption.

| Cue | Heard | Pinned | Shift | Best fit |
| --- | ---: | ---: | ---: | ---: |
| 1 · A | 2.000 s | 2.000 s | 2.016 s | 2.404 s |
| 2 | 8.000 s | 7.538 s | 7.554 s | 7.596 s |
| 3 | 8.420 s | 8.849 s | 8.865 s | 8.824 s |
| 4 · B | 14.000 s | 14.000 s | 14.016 s | 13.652 s |
| **Largest miss** | | **462 ms** | **446 ms** | **404 ms** |

Select cue 1. Switch tracks during playback for a continuous comparison. For the same lead-in each time, press **Replay #1** after switching. The right side of the film is an explanatory graphic. The editor shows the clock, caption and signed error directly.

**A useful check for an actual edit.** Find a line you trust near each end. Listen again after any change in speed. A small improvement at a noisy middle mark may cost much more at a trusted pin. If the file contains a cut, split and repair the sections separately in your editing workflow.

## One bad mark

Start with [one-bad-mark.srt](one-bad-mark.srt). Pin the first and last sounds and mark the two in between. The final column is the best possible worst error on the other three starts if you ignore just that observation.

| Mark | SRT | Sound | Pinned | If omitted |
| --- | ---: | ---: | ---: | ---: |
| A · Low bell | 2.000 s | 2.000 s | 2.000 s | 399 ms |
| Check #2 · First note | 8.000 s | 8.000 s | 7.538 s | **215 ms** |
| Check #3 · Second note | 9.420 s | 8.420 s | 8.849 s | 231 ms |
| B · Final bells | 15.000 s | 14.000 s | 14.000 s | 404 ms |

One bad tap cannot explain all of that drift. Try **Switch SRT**. Only the last source start and end move one second earlier in [one-late-cue.srt](one-late-cue.srt). The sound times stay fixed. The second caption now lands on time. The third is a full second late, but ignoring that one mark allows an exact fit.

| Minimum worst error | Omit A | Omit 2 | Omit 3 | Omit B | Best |
| --- | ---: | ---: | ---: | ---: | ---: |
| First SRT | 399 ms | 215 ms | 231 ms | 404 ms | **215 ms** |
| Second SRT | 500 ms | 500 ms | 0 ms | 404 ms | **0 ms** |

Select cue 3 and toggle **Exclude**. The report changes immediately while every cue remains in the pinned download. Restore the check to include it again. Removing a pin from the calculation above is a hypothetical test. The editor only changes a pin when you edit it.

## Why recheck a perfect pin?

In the [pin example](../index.html?pin) the third source start is 8.420 s. The last is still 15 s. Fixing the last to 14 s pulls the two middle captions early by 462 and 494 ms. Releasing the last observation instead of either middle one leaves a straight line through the other three.

| Drop A | Drop 2 | Drop 3 | Drop B |
| ---: | ---: | ---: | ---: |
| 30 ms | 247 ms | 231 ms | **0 ms** |

**Recheck #4** selects that row and seeks to the saved sound. **Replay #4** includes a second of lead-in. The suggestion is conditional. With at least four independent marks, one omission must allow an error of at most 1 ms and every other omission must require more than 1 ms. Ties stay undecided. The calculation can reveal inconsistent evidence. It cannot identify who or what caused it.

## The error floor

A mark pairs a source start `s` with an observed sound `t`, both in milliseconds. A clock maps `s` to `r × s + b` for a positive speed `r` and offset `b`. Round each result once to the nearest millisecond with ties up. The error is the rounded result minus `t`. A positive value means late.

### How a clock can fit all marks

For a fixed speed, each mark asks for an offset `t − r × s`. To miss by at most an integer `E`, the common offset must lie in the half-open interval

```text
[t − r × s − E − 0.5, t − r × s + E + 0.5)
```

All intervals overlap exactly when the largest requested offset minus the smallest, called `W(r)`, is **strictly less than `2E + 1`**. Two intervals touching at an excluded endpoint cannot share that endpoint. This is why rounding a real-valued estimate after the fact can be wrong by 1 ms.

### Why pairs and triples suffice

1. **Reversals.** If the sounds run backward by `D`, a forward clock needs a spread of at least `D`. It forces at least `ceil(D / 2)` ms of integer error. Equal source times are sorted by decreasing sound, so their complete spread is included.
2. **A middle point off a chord.** Draw a straight line between two outer observations. If a third, intermediate observation sits `d` above or below it, subtracting any clock preserves that gap. Its three requested offsets therefore span at least `d`. For outer start separation `dx` and absolute cross product `gap`, the smallest integer error allowed by this constraint is `floor((gap + dx) / (2 × dx))`. The solver uses integer arithmetic.
3. **The bound is tight for the observations.** Allow zero speed temporarily. The spread is continuous and piecewise linear. With distinct starts it grows without limit at large speeds. At a positive minimum, the intervals of source starts achieving the highest and lowest requested offsets must overlap. If they were disjoint, a small speed adjustment toward the other interval would shrink the spread. An endpoint of one interval lies inside the other. The corresponding mark and the other interval's supporting edge exhibit the whole spread. If they touch at a shared start, the equal-start pair covers it. Zero spread already means an exact clock.
4. **The zero-speed boundary.** At a minimum attained only at zero, some latest sound must occur at or before an earliest sound in source order. Otherwise a small positive speed would improve the fit. That pair witnesses the full spread. The strict interval inequality lets any feasible integer budget at zero work at a sufficiently small positive speed. If all starts coincide the spread is independent of speed.

[bestClock](../sync.js) sorts by subtitle time, scans for backward pairs, then builds the upper and lower convex hulls. Each point enters and leaves each stack at most once. Edge interiors on a given side are disjoint. After sorting, the chord comparisons therefore take linear time. A vertical edge is covered by the reversal scan.

For `k` observations the work is `O(k log k)` and storage is `O(k)`. A positive optimum has a supporting pair or triple. Removing any mark outside that set leaves its proof intact, and removing a mark cannot increase the optimum. The lowest and second-lowest omission costs can therefore be found by rerunning the solver at most three times. At zero all omissions already cost zero.

**What the result covers.** This is exact for the marked starts with free speed and offset. A full SRT must also respect every unmarked line, duration and boundary. A real tap can be inaccurate. If each observation is within 50 ms of its true sound, a reported floor of 200 ms still guarantees at least 150 ms against those sounds, by the triangle inequality. The 50 ms allowance is hypothetical.

## How the alternatives are built

**Pinned** uses the ratio of the two time spans. One pin gives speed one. Both starts and ends are mapped from their original values using a shared integer denominator. No intermediate rounding is used. Changing pins never stretches a previously exported copy in memory.

**Shift** takes the minimum and maximum signed errors, including the two zero pin errors. It negates their midpoint and rounds toward zero at a tie. The legal shift is limited by the earliest rounded start and the latest rounded end across the entire track. The nearest shift in that interval is optimal at this speed. For example, a 400 ms late check suggests −200 ms. If the earliest start is 100 ms, −100 ms is legal and still reduces the worst miss to 300 ms.

**Best fit** tries a supporting hull edge and shifts it by half its exact vertical gap. It uses a doubled denominator so even a fractional shift is applied before rounding. It is offered only when the resulting track passes every file constraint, reaches the proven bound and strictly beats the other available edits. The program does not search all equally good clocks when this particular candidate fails. A hidden option gives no guarantee about whether another file-safe clock exists.

## Independent check

Run `node --test tests/proof.test.js tests/evidence.test.js` in the project directory. The [test solver](../tests/test_speed_window.js) intersects rational speed intervals for pairs of marks. It does not import the hull calculation. [Proof tests](../tests/proof.test.js) search integer error budgets, reject the next smaller budget when applicable and exhibit a clock at the claimed one. [Browser checks](../tests/test_audition.cjs) also parse the actual downloads independently and compare their starts and ends to the browser's native text track.

## Files for practice

![Target](../icons/locate.svg) Use **Open video** to select [beacon.webm](../beacon.webm) and **Open SRT** to select an example. This runs the ordinary import path. Practice times below use the actual bell onsets. Your taps may differ.

| File | Pins | Check |
| --- | --- | --- |
| [Drift](drift.srt) | #1 at 2 s, #3 at 14 s | #2 at 8 s is 10 ms late. |
| [After the bell](after-bell.srt) | #1 at 2 s, #3 at 14 s | #2 at 8 s is 400 ms early. |
| [Four bells](four-bells.srt) | #2 at 14 s, #4 at 14.840 s | #1 at 2 s and #3 at 14.420 s force a 105 ms floor together with the pins. |
| [Six bells](six-bells.srt) | #1 at 2 s, #4 at 14 s | Mark #2 at 8 s, #3 at 8.420 s, #5 at 14.420 s and #6 at 14.840 s. Only #3 misses, by 400 ms. |
| [First four-mark file](one-bad-mark.srt) | #1 at 2 s, #4 at 14 s | #2 at 8 s and #3 at 8.420 s produce all three choices. |
| [Second four-mark file](one-late-cue.srt) | Same | Omitting #3 allows an exact fit. |

Numbers are optional in SRT blocks. Hours may have one or two digits, minutes and seconds two, and milliseconds three with a comma or dot. UTF-8 BOMs, mixed line breaks, spaces around arrows, numbering, dialogue tags and optional position fields survive export. Up to four fields named `X1`, `X2`, `Y1` and `Y2` can follow the clocks with nonnegative integer or decimal values. The preview treats dialogue as plain text and ignores positioning.

The parser rejects several signs of joined blocks, including another pair of clocks with `-- >` between them. Dialogue such as `12:34:56 --> look up` remains valid. A timing-like line used as dialogue may be rejected. Malformed files leave the current edit intact. A large overlap disables the caption overlay only. The browser uses object URLs and UTF-8 decoding locally.

## Earlier films

These optional experiments show earlier controls. For the current interface use [the 16-second comparison](audition.mp4) above.

| Question | Earlier recording |
| --- | --- |
| How do two pins change the track? | [First edit](tour.mp4) · [Timing](timing.mp4) |
| Can you hear a late cue? | [Listening test](listen.mp4) · [Check the answer](check.mp4) |
| How much drift is unavoidable? | [The 200 ms limit](limit.mp4) · [Different cuts](contrast.mp4) |
| Which observation matters? | [Four omissions](marks.mp4) · [Recheck the pin](recheck.mp4) |

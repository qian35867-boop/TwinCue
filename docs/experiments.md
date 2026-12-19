# How much drift can you fix?

[Open TwinCue](https://qian35867-boop.github.io/TwinCue/) · [Back to the guide](../README.md) · [Run the tests](../README.md#verify)

The examples use the same 20-second recording. Start with the [five demo steps](../README.md#try-it-in-15-seconds), then change one thing at a time.

| Question | Try this |
| --- | --- |
| Why can’t a different speed fix all three lines? | [Derive the 200 ms minimum](#why-200-ms-is-unavoidable) |
| What if I tapped early? | [Move all three marks by 50 ms](#could-the-difference-be-my-timing) |
| Is the shifted copy always optimal? | [Check the conditions](#what-the-copy-guarantees) |
| Could a single bad mark explain it? | [Try all four omissions](#one-bad-mark) |
| Which sound is worth revisiting? | [Four bells and two different answers](#four-bells) |
| Will the last check hide an earlier miss? | [Try the six-bell listening test](#six-bells-one-late-caption) |

<details>
<summary>Watch the five demo steps</summary>

[![TwinCue showing the 400 ms miss after changing cuts.](tour.png)](https://qian35867-boop.github.io/TwinCue/docs/tour.mp4)

The walkthrough uses eight real browser views. The pointer, captions and sound cues were added for this film. The player pauses on each marked frame.

</details>

## Why 200 ms is unavoidable

With **Try a 1s cut** checked, both pins are exact and the middle line is 400 ms late. Suppose another speed and offset could put every line within 150 ms. The middle prediction is a weighted average of the two outer predictions, so its movement lies between the two outer movements. With nearest-millisecond rounding, the middle caption can move by at most 150 whole milliseconds here. That still leaves 250 ms at the middle sound. You cannot get all three within 150 ms.

The same reasoning gives **at least 200 ms** here. It applies to the marked starts, including the pins. Check your marks first. If a smaller error is essential, look for subtitles from a matching edit or time the sections separately. This test cannot identify the cause of a mismatch.

<details>
<summary>Check the proof, including the rounding rule</summary>

Sort any three marks by their original SRT starts `a < b < c`. Their observed times are `x, y, z` in integer milliseconds. The independent check can come first or last. Put `H = c − a` and `D = |(b − a)(z − x) − H(y − x)|`.

The middle observation lies `D / H` ms away from the straight line between the outer observations. A single speed and offset always put the middle prediction on the straight line between the two outer predictions. The gap is therefore the difference between the middle prediction error and a weighted average of the outer errors.

If every rounded prediction is within an integer `M` ms of its mark, the unrounded signed errors lie in `[−M − 0.5, M + 0.5)` because ties round up. Two values in this interval differ by **strictly less** than `2M + 1`. Hence `D / H < 2M + 1`, or **M ≥ floor((D + H) / (2H))**.

This assumes one straight-line correction with nearest-millisecond rounding, ties up, and no clipping. Clamping negative times to zero would add a bend to the line. With ties to even, 1.5, 2.5 and 3.5 ms could all round to the marks 2, 2 and 4 ms. Those policies fall outside this proof.

**A clock must run forward.** After rounding, a later subtitle cannot appear earlier. If two recorded sounds run backwards by `R` ms, the two corrections together must cover at least `R`. One must reach **ceil(R / 2)**. Take the larger of the straight-line bound and the largest such pair bound. For equally spaced starts with sounds at 4001, 3000 and 3100 ms, the straight line alone gives 275 ms. The first pair forces at least **501 ms**, even though the last two sounds make a valid pair of pins.

[Check all 24,010 triples](../tests/limits.test.js) against an independent calculation that intersects the admissible speed intervals with positive speeds, including cases where recording order goes backwards.

`minimumMiss` uses integer arithmetic. For a fast lower bound, TwinCue tests every mark against two pairs, the pins and the earliest and latest marked starts. It also checks every sound against the latest earlier sound in subtitle order. These tests can underestimate the true minimum. Silence means no positive bound was found. Unchecked lines remain unknown.

</details>

[![Watch two real SRT exports against the same three sound marks.](limit.png)](https://qian35867-boop.github.io/TwinCue/docs/limit.mp4)

The film compares the two SRT downloads against the original chime. The error bars illustrate the calculation.

## Could the difference be my timing?

Human taps are rarely exact. In the alternate cut demo, hold Shift to nudge and update both pins 50 ms earlier and the middle check 50 ms later. Watch the 200 ms floor drop to 150 ms, showing what still remains under 50 ms tap error.

On the three-mark demo, the second line of **Compare** is a what-if calculation. It assumes **every** mark, including A and B, is within 50 ms of the real sound. TwinCue cannot measure how accurately you tapped. The first line shows a minimum worst error against your marks. Subtracting 50 ms gives a safe minimum against the actual sounds, since moving a reference by 50 ms can reduce a miss by at most 50 ms. A nonpositive result adds no second line.

<details>
<summary>Move all three marks and try to erase the mismatch</summary>

Start with the four demo steps and open **Manual timing**. Save **Export copy** once.

1. Press **Pin A** again. Hold Shift and click **−100 ms** five times. Press **Replace A** at 1.950 s.
2. Press **Pin B** and do the same. Press **Replace B** at 13.950 s.
3. Press **Check**. Hold Shift and click **+100 ms** five times. Choose **Mark sound #2** at 8.050 s.

The 400 ms miss is now 300 ms. The first line shows **≥150 ms**. The second line applies a fresh allowance around these new marks. Save **Export copy** again. The two copies are byte-for-byte identical. Moving both pins earlier by the same amount moved the whole file earlier, but the balancing shift went from −200 to −150 ms. Those changes cancel for these particular nudges.

Switch off **Try a 1s cut** without moving a mark. The matching edition now appears to miss by 100 ms. Its **≥50 ms** bound is fully explainable by the allowed tap error in this example. Press **Load demo** to restore all three reference times.

[Check all 1,030,301 combinations of integer tap errors](../tests/uncertainty.test.js). They give bounds from 150 to 250 ms on the alternate cut. Independent tap errors can change the saved copy. One mark outside the allowance can break the guarantee.

</details>

## What the copy guarantees

The copy minimizes the largest absolute error on the marked starts **among whole-millisecond shifts of this export**. A different speed or a fractional shift before rounding can sometimes do better. **Limit met** appears only when the saved copy reaches the proven lower bound for any single speed and offset on these marks.

- Take the earliest and latest signed errors, including zero for both pins. Center those two extremes around zero. If two integer shifts work equally well, choose the smaller move.
- Show how many marks would move farther from their sounds. A copy is offered only for a strict improvement with valid start and end times throughout the file.
- **Export SRT** saves `.synced.srt`. **Export copy** saves `.balanced.srt`. Both preserve dialogue and formatting. Every cue moves by the displayed amount in the second file, including both pinned cues.

## One bad mark

A single bad tap can make a good subtitle file look wrong. This experiment asks whether **any** one mistake could explain the whole discrepancy.

[**Open 4-mark sync exercise**](https://qian35867-boop.github.io/TwinCue/?four) or click **4-mark test** in the footer. The link opens a separate tab, keeping your work in place.

This exercise preloads pins at 2s and 14s plus checks at 8s and 8.420s. Both subtitle files use those same four sounds. The only change is when the final caption begins and ends. The final sound stays at 14s.

| File | All four marks, both pins fixed | With cue 3’s check set aside | Best possible worst miss after dropping one mark |
| --- | --- | --- | --- |
| [First SRT](one-bad-mark.srt) | Cue 2 is 462 ms early | Cue 2 is still 462 ms early | 215 ms |
| [Switch SRT](one-late-cue.srt) | Cue 3 is 1,000 ms late | The other three agree | 0 ms |

[Watch the 20-second comparison](https://qian35867-boop.github.io/TwinCue/docs/contrast.mp4) or tick **Switch SRT** and press **Compare #3** to visit the second note at 8.420s. Press it again to visit the caption at 9.420s. Play from just before each time to listen. Tick **Exclude cue 3’s check** to see what the remaining marks can tell you.

**Switch back with cue 3 still excluded.** The current pins miss cue 2 by 462 ms. Even with both speed and offset free, the remaining three marks force a miss of at least **231 ms**. Restore the check to see **215 ms** again. That figure covers every possible single omission, including either pin.

**What changed?** Setting aside one observation tests an explanation. It cannot identify a bad tap or fix the third caption. Save with **Export SRT** before and after excluding the check. Within either edition, the two downloads are byte-for-byte identical and contain all four captions. **Export copy** can change because it uses the active checks. [Inspect the export tests](../tests/editions.test.js).

**Why zero in the second file?** After omitting cue 3, the subtitle times and sound times match at 2, 8 and 14 seconds. The identity mapping works. In general, failing to find a positive lower bound does not prove an exact fit.

Restore both checkboxes for the original experiment below. **Exclude check** in Manual timing works on the selected cue. The exercise shortcut always targets cue 3.

[![Watch the four omissions and try Exclude check. The bounds are 399, 215, 231 and 404 ms.](marks.png)](https://qian35867-boop.github.io/TwinCue/docs/marks.mp4)

The [15-second walkthrough](https://qian35867-boop.github.io/TwinCue/docs/marks.mp4) shows four actual browser views, including the cue at 7.538 s and the sound at 8 s. The chart uses the same calculation as the app. The chart, pointer, captions and chimes were added for the film. The paused player lets you inspect each time.

**Recreate it manually.** Open [one-bad-mark.srt](one-bad-mark.srt) and [beacon.webm](../beacon.webm) from the extracted project. Set A and B on the first and last rows. Mark #3, then #2. Hold Shift while nudging to move by 10 ms at a time.

| Mark | SRT time | Sound | Adjusted time | Lower bound if this mark is removed |
| --- | ---: | ---: | ---: | ---: |
| A · Low bell | 2.000 s | 2.000 s | 2.000 s | 399 ms |
| Check #2 · First note | 8.000 s | 8.000 s | 7.538 s | **215 ms** |
| Check #3 · Second note | 9.420 s | 8.420 s | 8.849 s | 231 ms |
| B · Final bells | 15.000 s | 14.000 s | 14.000 s | 404 ms |

The first check is 462 ms early and the second is 429 ms late. A single speed and offset must miss at least one mark by **231 ms** using the triples tested with A and B. Omit any one mark and at least **215 ms** still remains among the other three. This conclusion assumes the remaining marks are accurate. It cannot identify the cause or detect which mark is wrong.

Select #2 and tick **Exclude check**. The top bound changes to 215 ms on the remaining three marks. Untick the box, select #3 and repeat for 231 ms. The calculation also covers either pin being wrong. The checkbox only changes independent checks. **Export SRT** keeps the pins in all three cases.

### Verify the two files independently

Run `node --test tests/proof.test.js` from the project root on Node.js 24. The [test](../tests/proof.test.js) searches for the smallest feasible error without using the app's answer. Each column removes the named observation, then fits a new speed and offset to the other three.

| Minimum worst error | Omit A | Omit 2 | Omit 3 | Omit B | Best |
| --- | ---: | ---: | ---: | ---: | ---: |
| First SRT | 399 ms | 215 ms | 231 ms | 404 ms | **215 ms** |
| Second SRT | 500 ms | 500 ms | 0 ms | 404 ms | **0 ms** |

The [independent check](../tests/test_speed_window.js) starts with a proposed error budget. Each pair of marks constrains how fast the subtitle clock can run. If those ranges have no common positive speed, the budget is impossible.

For each of the eight cases the test constructs a working clock at the reported minimum and checks every start and end. When the minimum is positive it also rejects a budget one millisecond smaller. Finally it checks the app's calculation and compares regular exports in memory. A zero result in the second file needs no rounding trick. Leave out check 3 and all three sound times already equal their subtitle times.

<details>
<summary>Why only three kinds of omission need a new calculation</summary>

Call the strongest tested triple U, V and W. Removing a different mark leaves all three in place, so their bound still holds. There are only three ways to break that triple by dropping one mark. In each case, test the remaining pair alongside the outermost surviving pair. Keep the smaller of the original bound and the cheapest of these three results. [Follow the two baselines through a full example](#why-the-suggestion-is-conditional).

The calculation can be conservative with more than four marks. For subtitle starts of 10, 11, 12, 13 and 14 seconds and observations of 10, 10.6, 11.8, 13.2 and 14 seconds, pin the endpoints. TwinCue proves 100 ms after any one omission. An independent calculation using all remaining marks gives 167 ms as the best achievable maximum error in the most favorable case.

[Check all four omissions and 5,850 randomized cases](../tests/one-out.test.js). The tests independently ask whether any positive speed has a valid offset by intersecting allowed speed intervals. They ignore file boundaries and subtitle ends. A valid export can have extra constraints.

</details>

## Which mark should I recheck?

[Try the pin example](https://qian35867-boop.github.io/TwinCue/?pin) · [Watch 18 seconds](https://qian35867-boop.github.io/TwinCue/docs/recheck.mp4) · [Check the calculation](../tests/proof.test.js)

Choose **Pin example** in the footer to try this offline. You hear the second note, cue 3, at 8.420 s. Its original caption starts exactly there. Pinning the last line to the final bells pulls that third line almost half a second early.

| Cue | Subtitle start | Saved sound | Adjusted start | Miss |
| --- | ---: | ---: | ---: | ---: |
| 1 · Pin A | 2.000 s | 2.000 s | 2.000 s | 0 ms |
| 2 · First note | 8.000 s | 8.000 s | 7.538 s | 462 ms early |
| 3 · Second note | 8.420 s | 8.420 s | 7.926 s | **494 ms early** |
| 4 · Pin B | 15.000 s | 14.000 s | 14.000 s | 0 ms |

**Compare #3** alternates between the saved sound and its preview time. **Recheck #4** selects the last row and pauses at 14 s. Play from just before it to hear the bells. Both exports, the pins and every check stay unchanged. **Switch SRT** changes the input timing of the last caption from 15 s to 14 s, keeping its duration. The same four sounds now line up.

What makes #4 worth checking? Give each possible omission its own best speed and offset. The smallest achievable worst error among the three remaining observations is different for each choice.

| Omit A | Omit #2 | Omit #3 | Omit B |
| ---: | ---: | ---: | ---: |
| 30 ms | 247 ms | 231 ms | **0 ms** |

Keeping B leaves at least 30 ms even after discarding the most helpful alternative mark. That makes #4 the only single observation that could change to bring the error below 30 ms. In this example, the sound mark was accurate. The input cue paired with it was late.

### Why the suggestion is conditional

A mark pairs a subtitle start with the time of a sound. The calculation assumes the other pairs are accurate and seeks one speed and offset. It checks three different questions.

| Question | Code | Answer in this example |
| --- | --- | --- |
| Which cue misses most at the current speed and offset? | `worstAt` | #3, 494 ms early |
| Which tested triple gives the strongest limit at any speed and offset? | `witness`, `lowerBound` | A, B and #3 force at least 247 ms |
| Which single pair could we reconsider to get below 30 ms? | `recheck` | #4, even though B has zero error at the current settings |

Call the strongest positive bound **L**. Its three marks U, V and W may come from the pins and a check, the outer marks and a third mark, or a backward jump and a pin. At least one is an independent check. **Compare** takes you to a check whose sound differs from the calibrated start. It skips an on-time endpoint even when that endpoint helps prove the bound.

| Omission | What remains | Lower bound used |
| --- | --- | --- |
| U | V and W | Largest bound from V, W and a third survivor |
| V | U and W | Largest bound from U, W and a third survivor |
| W | U and V | Largest bound from U, V and a third survivor |
| Any other mark | U, V and W | L |

For each of the first three rows, all survivors are tested against the indicated pair. A second test looks beyond that pair. The last row needs no new calculation.

**Test the full span too.** Sort once by subtitle start. After each of the three omissions, use the first and last surviving starts as a second baseline. Test every survivor against that line. In the same pass compare each sound with the latest sound seen so far. A backward jump of R ms forces at least **ceil(R / 2)** ms of error under any forward clock. Keep the largest of these bounds for each omission. Three passes after one sort take O(k log k) time and O(k) space for k checks.

1. If all three tested omissions have positive bounds, dropping any one mark still leaves a miss. Keep the cap at L, even if all three exceed it.
2. If exactly one bound is zero, take the smaller of L and the second-lowest bound. Offer **Recheck** only when this floor for the alternatives is at least 2 ms.
3. With two or more zeros, the evidence cannot single out one pair. No replay is suggested. The same applies if the pins are invalid, the original bound is zero, or there are fewer than two independent checks.

**When do the two baselines disagree?** Try starts `[100, 110, 120, 130]` ms with sounds `[100, 110, 128, 130]` ms. Pin the first two. The pins alone prove 2 ms. The outer line proves 4 ms. The four omission costs are 4, 4, 0 and 2 ms, so the alternative to rechecking #3 costs at least **2 ms**.

**Try two internal checks that cross.** Use starts `[0, 5000, 5001, 10000]` ms, sounds `[0, 5100, 4900, 10000]` ms and pins at both ends. Testing either internal observation alone proves at most 51 ms. Together they run backward by 200 ms. A forward clock must miss by at least **100 ms**. The [independent interval test](../tests/recheck.test.js) verifies the 100 ms result is attainable.

**Try two distant checks that cross.** For starts `[0, 50, 100, 10000, 10001]` ms and sounds `[0, 110, 100, 10099, 10000]` ms, pin #1 and #3. The pin test points at #2 and proves 30 ms. The outer test points at #4 and proves 50 ms because the last two sounds run backwards by 99 ms. The five independent minima for omitting #1 through #5 are **50, 50, 50, 30 and 30 ms**. TwinCue reports at least **30 ms** after any single omission and offers no replay.

**Try a cut well beyond both pins.** Pair starts `[0, 100, 10000, 10001, 10101]` ms with sounds `[0, 100, 10000, 10100, 10101]` ms. Pin the first two. The pins alone prove zero for every check. The outer line now proves **50 ms**. Rechecking #4 is justified because leaving it out permits an exact fit. Leaving out any other mark costs at least 49 ms.

**Try six increasing sounds.** Use starts `[0, 50, 100, 10000, 10001, 10101]` ms and sounds `[0, 90, 100, 10000, 10100, 10101]` ms. Pin #1 and #3. Drop #2 and the local test alone sees no obstacle, but the outer line misses #5 by 99 ms. It proves a 50 ms floor for that omission. Dropping #5 instead permits 20 ms. The overall result is at least **20 ms**, without a replay suggestion.

#### Why one millisecond is enough to choose a replay

Suppose just one tested omission has zero cost. Write S for the gap between the first and last surviving starts. A zero bound on the outer line means that the absolute cross product in `minimumMiss` is strictly less than S for every remaining mark. Divide by S. Each predicted sound is less than 1 ms from the observation. Rounding to the nearest millisecond leaves an error of **at most 1 ms**.

There is no backward jump. If the outer sounds differ, the line has positive speed. If they agree, all sounds agree. A positive speed small enough to span less than half a millisecond also rounds every start to that sound.

A competing floor of 2 ms or more makes this the unique best choice for rounded starts. A floor of 1 ms could tie. For example, starts `[0, 10, 20, 30, 40]` ms and sounds `[3, 9, 18, 25, 34]` ms cost exactly 1 ms whichever single mark you omit. Pin the endpoints and no replay is offered. The calculation does not identify a cause or guarantee a valid whole SRT. Unmarked cues, duration and file boundaries need separate checks.

**Can the 1 ms be necessary?** Pin the last and first cues of `[10000, 10010, 10020, 10030, 10040]` ms to the corresponding sounds in `[10008, 10009, 10018, 10025, 10034]` ms. The independent minima by omission are **1, 2, 3, 3, 2 ms**. Leaving out #1 really does cost one millisecond.

Run `node --test tests/recheck.test.js` on Node.js 24. The [tests](../tests/recheck.test.js) cover opposite pin orders, ties, long files, 4,800 generated cases and all 7,203 valid assignments of seven sound times to five specified starts with the first and last pinned. They check each proposed floor against a [separate speed-interval calculation](../tests/test_speed_window.js) that never calls the app's three-point formula.

## Four bells

### Does the biggest miss always set the strongest tested bound?

![Target](../icons/locate.svg) **Compare #3 sound ↔ cue**

With four bells, cue #1 misses by 400 ms yet proves 14 ms with A and B, while #3 misses by 200 ms and proves 100 ms. This button selects #3 to compare its heard time with its predicted start without changing marks.

**Try it offline.** Open [four-bells.srt](four-bells.srt) and [beacon.webm](../beacon.webm) from the extracted project. This file uses the low bell and the final three bright bells. Set the two pins close together on purpose.

| Action | Sound | Adjusted start | Error | Minimum with A and B |
| --- | ---: | ---: | ---: | ---: |
| Set A on #2 | 14.000 s | 14.000 s | 0 | |
| Set B on #4 | 14.840 s | 14.840 s | 0 | |
| Mark sound #3 | 14.420 s | 14.620 s | 200 ms late | 100 ms |
| Mark sound #1 | 2.000 s | 2.400 s | 400 ms late | 14 ms |

**Worst #1** tells you where the current file misses most. **Compare #3** takes you to the sound at 14.420 s. Press it again to see the line appear at 14.620 s. The blue panel keeps the latest check, even if the selected row is on another page. The two downloads remain identical to their respective files before review.

Select #1 and tick **Exclude check**. The remaining check still proves 100 ms. The offered copy now shifts by −100 ms and meets that limit on the three retained marks. It no longer promises anything about #1. Restore #1 and exclude #3 instead. Now the strongest tested bound is 14 ms even though the worst miss is still 400 ms. **Export SRT** stays identical throughout.

A small speed change moves the distant first cue a long way. It has less freedom to shift #3 between two close pins. Here A and B with #3 prove a 100 ms floor. A different triple, #1 with #2 and #3, proves 105 ms. This last triple uses neither the two pins nor both outer marks, so TwinCue can still understate the exact optimum. [Reproduce both results](../tests/review.test.js).

## Six bells, one late caption

[Take the 20-second listening test](https://qian35867-boop.github.io/TwinCue/docs/listen.mp4) before opening the answer. The beacon flashes at each bell and the six numbered lights follow an actual SRT exported from TwinCue.

[![Play the listening test. Which of the six captions starts late?](listen.png)](https://qian35867-boop.github.io/TwinCue/docs/listen.mp4)

For a hands-on test, use **Open SRT** to choose [six-bells.srt](six-bells.srt) and **Open video** to choose [beacon.webm](../beacon.webm) from the extracted folder. This is an ordinary import, so the three demo buttons disappear.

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

[![Three exported tracks at the middle flash. One caption starts early, one on time and one late. Play the comparison.](check.png)](https://qian35867-boop.github.io/TwinCue/docs/check.mp4)

*The film plays three actual SRT exports against the same audio. The waveform is an illustration made from the original audio for this film. In the app you mark sounds by ear. The demo supplies the known middle sound.*

| Subtitle source | Original starts | Adjusted starts | Error at the 8 s chime |
| --- | --- | --- | --- |
| Extra second after cue 2 | 3, 10, 18 s | 2, **7.6**, 14 s | 400 ms early |
| Matching edition | 3, 10, 17 s | 2, **8.0**, 14 s | On time |
| Extra second before cue 2 | 3, 11, 18 s | 2, **8.4**, 14 s | 400 ms late |

To reproduce the early case outside demo mode, open [after-bell.srt](after-bell.srt) and [beacon.webm](../beacon.webm) from the downloaded folder. Mark the sound for cue 2 at 8 s, then set A on cue 1 at 2 s and B on cue 3 at 14 s. Export and reopen the SRT. Its second line starts at `00:00:07,600`.

</details>

# How much drift can you fix?

[Open TwinCue](https://qian35867-boop.github.io/TwinCue/) · [Back to the guide](../README.md) · [Run the tests](../README.md#verify)

The examples use the same 20-second recording. Start with the [five demo steps](../README.md#try-it-in-15-seconds), then change one thing at a time.

| Question | Try this |
| --- | --- |
| Why can’t a different speed fix all three lines? | [Derive the 200 ms minimum](#why-200-ms-is-unavoidable) |
| What if I tapped early? | [Move all three marks by 50 ms](#could-the-difference-be-my-timing) |
| Can changing the speed beat a shift? | [Compare three downloads](#three-downloads-from-one-track) |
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

`bestClock` uses integer cross products and division. The scalar helper `minimumMiss` runs that same solver for the small examples in this guide.

</details>

[![Watch two real SRT exports against the same three sound marks.](limit.png)](https://qian35867-boop.github.io/TwinCue/docs/limit.mp4)

The film compares the two SRT downloads against the original chime. The error bars illustrate the calculation.

## The best error over all marked starts

**What can any speed and offset achieve?** Imagine moving every caption at one constant speed, then shifting the whole track. Minimize the largest error after rounding each marked start to the nearest millisecond, with ties up. Both pins count as observations and can move in this thought experiment. **Export SRT** still keeps them fixed.

Plot each subtitle start horizontally and its sound vertically. A straight line represents a clock. The [solver](../sync.js) finds a pair or triple that forces the exact minimum on all these observations. With many marks, the decisive line can pass through two checks. Looking only at the pins and the two outermost marks can miss it.

| Start (ms) | 0 | 1 | 2 | 3 | 4 |
| --- | ---: | ---: | ---: | ---: | ---: |
| Sound (ms) | 44 | 50 | 56 | 74 | 80 |

Pin the starts at 1 and 3 ms. Checking each sound against those pins proves only 3 ms. The outside pair gives the same answer. The line between (0, 44) and (3, 74) predicts 64 ms at start 2, which is 8 ms from the saved sound. Those three observations require **4 ms**. The clock `10 × start + 40` gives 40, 50, 60, 70 and 80 ms. Its largest error is exactly **4 ms**. [Run this example for all 20 ordered pin choices](../tests/clock.test.js).

<details>
<summary>Why the two hull chains and one scan for backward jumps are enough</summary>

For a speed `r`, each observation `(s, t)` wants the offset `t − r × s`. Let `W(r)` be the largest requested offset minus the smallest. A single offset can hit every rounded start within `E` milliseconds exactly when **W(r) < 2E + 1**. This is the strict intersection test for the half-open intervals above.

**A lower bound.** Two sounds running backward by `R` require a spread of at least `R` at every positive speed. Any middle mark at vertical distance `d` from the chord of two others forces a spread of at least `d` for every speed, since subtracting the same straight line preserves this distance.

**Where the minimum occurs.** First allow speed zero. The spread is continuous and piecewise linear. With distinct starts it eventually grows without limit. At a positive minimum, take the range of starts requesting the highest offset and the range requesting the lowest. These ranges have to intersect. If one lay entirely to the right of the other, a small increase or decrease in speed would bring the extremes closer. Finitely many marks means a small enough change keeps all other marks away from the extremes.

An endpoint of one range lies inside the other. It is an actual observation. The endpoints of the other range make a supporting edge of the convex hull. At that observation the vertical gap to this edge equals the entire minimum spread. If the spread is zero, every point is already on one line. If the minimum occurs at speed zero with positive spread, one of the latest recorded times must precede one of the earliest in subtitle order, or a small speed increase would help. Their backward jump is the entire spread. The strict inequality above means any budget that works at zero also works at a sufficiently small positive speed.

**How to find it.** Sort once by subtitle start and maintain the largest sound seen so far for the backward case. Build the lower and upper hulls with a stack. Each mark is pushed once and popped at most once per side. For each edge, test every start strictly between its ends using the integer chord formula. Edge interiors on the same side are disjoint, so these tests take linear time after sorting. The largest required error is both necessary and attainable on the marked starts.

The editor counts a shared subtitle start once. For callers of `minimumMiss`, repeated starts must receive identical predictions. Sorting tied starts by decreasing sound time makes their full spread a backward jump. The scan therefore covers vertical hull edges without dividing by zero. [Check 4,096 repeated-start cases in both orders](../tests/clock.test.js).

The offset is unrestricted in this calculation. A real file also needs nonnegative starts, positive durations after rounding and times below 100 hours. An unmarked line can still be wrong. The calculation makes no claim about the accuracy of a human tap.

[Check all 5,520 ordered pin choices](../tests/clock.test.js) across 180 generated tracks. A separate solver tests pairwise intervals and searches integer budgets. It never builds a hull.

</details>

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

## Three downloads from one track

In the extracted folder open `index.html`, then **4-mark test**. Leave both boxes clear and download all three files. Read the start times in a text editor. The player stays on your pinned version.

| Cue | Sound | `.synced.srt` | `.balanced.srt` | `.refit.srt` |
| --- | ---: | ---: | ---: | ---: |
| 1 · A | 2.000 s | 2.000 s | 2.016 s | 2.404 s |
| 2 | 8.000 s | 7.538 s | 7.554 s | 7.596 s |
| 3 | 8.420 s | 8.849 s | 8.865 s | 8.824 s |
| 4 · B | 14.000 s | 14.000 s | 14.016 s | 13.652 s |
| **Largest miss** | | **462 ms** | **446 ms** | **404 ms** |

A smaller peak can come at a price. Cue 1 now arrives 404 ms late. Keep the pinned file if those two sounds are essential. Keep the new speed if every sound matters equally and you trust the marks.

**How the new speed is found.** The two hulls identify an edge and an observation furthest from it at the same subtitle time. Compare the vertical gaps as fractions by cross multiplication. This preserves differences that disappear when gaps are rounded to milliseconds. Move the line through the edge halfway toward the opposite observation. For these four sounds the edge joins cues 1 and 3. Its speed is 6420/7420 and the shift is about 404.313 ms.

**Why round only once?** Suppose the original starts are 0, 100 and 200 ms and the sounds are 100, 200 and 321 ms. The line through the outer sounds predicts 210.5 ms for the middle. Shifting that line by −5 ms gives 205.5 ms, which rounds to 206. Centering it by exactly −5.25 ms gives 205.25 ms, which rounds to 205. The exported starts become **95, 205, 316**. The largest miss falls to **5 ms**.

**What is certified?** The editor maps both ends of every cue, rejects invalid files and checks the actual rounded starts against all included observations. It offers the file only if it attains the mathematical bound and strictly improves on the available downloads. The check covers agreement with the marks. It cannot tell if you heard the right sound. A reversal, a boundary problem or a tie can leave the button hidden. The editor does not search for a separate clock for each scene.

### Try it with the bells

Use **Open video** for [beacon.webm](../beacon.webm) and **Open SRT** for [drift.srt](drift.srt). This exercise gives the exact sound times so you can reproduce the calculation. For your own video, listen independently for each sound.

1. Select cue 1 and press **Go to cue**. Press **+100 ms**, then **−100 ms** to return to the known 2.000 s sound. Set **A**.
2. Repeat on cue 2 and set **B** at 8.000 s.
3. Select cue 3 and press **Go to cue**. Hold Shift and click **+100 ms** twice. At 14.000 s press **Mark sound**.
4. Compare the three files. The first misses the last bell by **20 ms**. Shifting every cue by 10 ms halves the largest miss. The new speed yields starts of **1.995, 8.005 and 13.995 s**, within **5 ms** of every bell.

[Run the export checks](../tests/refit.test.js) with `node --test tests/refit.test.js`. A separate [interval solver](../tests/test_speed_window.js) checks that no speed and offset can reach 4 ms here. The tests also check early starts, 100-hour overflows, vanishing cue lengths and output that is read back from SRT.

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

**Why zero in the second file?** After omitting cue 3, the subtitle times and sound times match at 2, 8 and 14 seconds. The identity mapping works. A zero optimum means the rounded marked starts can all agree. Other cues and file boundaries can still restrict the export.

Restore both checkboxes for the original experiment below. **Exclude check** in Manual timing works on the selected cue. The exercise shortcut always targets cue 3.

[![Watch the four omissions and try Exclude check. The bounds are 399, 215, 231 and 404 ms.](marks.png)](https://qian35867-boop.github.io/TwinCue/docs/marks.mp4)

The [15-second walkthrough](https://qian35867-boop.github.io/TwinCue/docs/marks.mp4) shows four actual browser views, including the cue at 7.538 s and the sound at 8 s. The chart uses the same calculation as the app. The chart, pointer, captions and chimes were added for the film. The paused player lets you inspect each time.

**Recreate it manually.** Open [one-bad-mark.srt](one-bad-mark.srt) and [beacon.webm](../beacon.webm) from the extracted project. Set A and B on the first and last rows. Mark #3, then #2. Hold Shift while nudging to move by 10 ms at a time.

| Mark | SRT time | Sound | Adjusted time | Minimum worst error if this mark is removed |
| --- | ---: | ---: | ---: | ---: |
| A · Low bell | 2.000 s | 2.000 s | 2.000 s | 399 ms |
| Check #2 · First note | 8.000 s | 8.000 s | 7.538 s | **215 ms** |
| Check #3 · Second note | 9.420 s | 8.420 s | 8.849 s | 231 ms |
| B · Final bells | 15.000 s | 14.000 s | 14.000 s | 404 ms |

The first check is 462 ms early and the second is 429 ms late. Holding both pins gives that **462 ms** worst miss. Letting all four marks move gives **404 ms** as the smallest possible worst error. Letting one mark go as well brings it down to **215 ms**. That last number assumes the remaining marks are accurate. It cannot identify the cause of the mismatch.

Select #2 and tick **Exclude check**. The top bound changes to 215 ms on the remaining three marks. Untick the box, select #3 and repeat for 231 ms. The calculation also covers either pin being wrong. The checkbox only changes independent checks. **Export SRT** keeps the pins in all three cases.

### Verify the two files independently

Run `node --test tests/proof.test.js` from the project root on Node.js 24. The [test](../tests/proof.test.js) searches for the smallest feasible error without using the app's answer. Each column removes the named observation, then fits a new speed and offset to the other three.

| Minimum worst error | Omit A | Omit 2 | Omit 3 | Omit B | Best |
| --- | ---: | ---: | ---: | ---: | ---: |
| First SRT | 399 ms | 215 ms | 231 ms | 404 ms | **215 ms** |
| Second SRT | 500 ms | 500 ms | 0 ms | 404 ms | **0 ms** |

The [independent check](../tests/test_speed_window.js) starts with a proposed error budget. Each pair of marks constrains how fast the subtitle clock can run. If those ranges have no common positive speed, the budget is impossible.

For the two full sets and their eight omissions, the test constructs a working clock at the reported minimum and checks every start and end. When the minimum is positive it also rejects a budget one millisecond smaller. Finally it checks the app's calculation and compares regular exports in memory. A zero result in the second file needs no rounding trick. Leave out check 3 and all three sound times already equal their subtitle times.

<details>
<summary>Why at most three omissions need a new calculation</summary>

A backward pair or three points on opposite sides of the hull already require the full minimum. Removing anything else keeps those marks and cannot improve the result. Refit all remaining marks after dropping each member of the pair or triple. [See which two results determine the button](#why-the-suggestion-is-conditional).

For subtitle starts of 10, 11, 12, 13 and 14 seconds and sounds at 10, 10.6, 11.8, 13.2 and 14 seconds, pin the endpoints. The five possible omission costs are **167, 167, 233, 200 and 233 ms**. Even the best single omission leaves **167 ms**. The two cheapest options tie.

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
| Which observations force the best possible error? | `witness`, `lowerBound` | A, B and #3 require 247 ms |
| Which single pair could we reconsider to get below 30 ms? | `recheck` | #4, even though B has zero error at the current settings |

Let **L** be the [smallest possible worst error](#the-best-error-over-all-marked-starts). If L is positive, a pair or a triple already forces it. **Compare** chooses a member of that group whose sound differs from the calibrated start. This skips both pins and any on-time check.

| Mark removed | What the solver does | Cost |
| --- | --- | --- |
| A member of the pair or triple | Refit all surviving observations | At most L |
| Any other mark | Reuse the proof, since it survives intact | Exactly L |

Dropping a constraint can never make the optimum worse. All the untested positions cost L, and at least two tested positions cost L or less. The two smallest costs among the tested positions are therefore the two smallest overall, including ties. After the first fit it takes at most three more solves, even with thousands of checks. Total work is O(k log k) time and O(k) space for k marked starts.

1. Show the best remaining error when it is positive. Every single omission leaves at least that much.
2. Offer **Recheck** if the best omission costs 0 or 1 ms and the runner-up costs at least 2 ms. **Without it** shows the exact first cost. **Others** shows the minimum over every other omission.
3. Leave the button hidden if the choice is ambiguous, the pins are invalid, the original error floor is zero or there are fewer than two independent checks.

**When do the two baselines disagree?** Try starts `[100, 110, 120, 130]` ms with sounds `[100, 110, 128, 130]` ms. Pin the first two. The pins alone prove 2 ms. The outer line proves 4 ms. The four omission costs are 4, 4, 0 and 2 ms, so the alternative to rechecking #3 costs at least **2 ms**.

**Try two internal checks that cross.** Use starts `[0, 5000, 5001, 10000]` ms, sounds `[0, 5100, 4900, 10000]` ms and pins at both ends. Testing either internal observation alone proves at most 51 ms. Together they run backward by 200 ms. A forward clock must miss by at least **100 ms**. The [independent interval test](../tests/recheck.test.js) verifies the 100 ms result is attainable.

**Try two distant checks that cross.** For starts `[0, 50, 100, 10000, 10001]` ms and sounds `[0, 110, 100, 10099, 10000]` ms, pin #1 and #3. The pin test points at #2 and proves 30 ms. The outer test points at #4 and proves 50 ms because the last two sounds run backwards by 99 ms. The five independent minima for omitting #1 through #5 are **50, 50, 50, 30 and 30 ms**. TwinCue reports at least **30 ms** after any single omission and offers no replay.

**Try a cut well beyond both pins.** Pair starts `[0, 100, 10000, 10001, 10101]` ms with sounds `[0, 100, 10000, 10100, 10101]` ms. Pin the first two. The pins alone prove zero for every check. The outer line now proves **50 ms**. Rechecking #4 is justified because leaving it out permits an exact fit. Leaving out any other mark costs at least 49 ms.

**Try six increasing sounds.** Use starts `[0, 50, 100, 10000, 10001, 10101]` ms and sounds `[0, 90, 100, 10000, 10100, 10101]` ms. Pin #1 and #3. Drop #2 and the local test alone sees no obstacle, but the outer line misses #5 by 99 ms. It proves a 50 ms floor for that omission. Dropping #5 instead permits 20 ms. The overall result is at least **20 ms**, without a replay suggestion.

#### Why one millisecond is enough to choose a replay

The editor uses 1 ms, the resolution of an SRT timestamp, as the threshold for proposing a single replay. The best remaining error can be zero or one. The next candidate must cost at least two.

If every remaining sound is identical, a sufficiently small positive speed can still round every start to that sound. A zero result is possible even for a flat series.

A second option within 1 ms keeps the button hidden. For example, starts `[0, 10, 20, 30, 40]` ms and sounds `[3, 9, 18, 25, 34]` ms cost exactly 1 ms whichever single mark you omit. Pin the endpoints and no replay is offered. Unmarked cues, duration and file boundaries need separate checks.

**Can the 1 ms be necessary?** Pin the last and first cues of `[10000, 10010, 10020, 10030, 10040]` ms to the corresponding sounds in `[10008, 10009, 10018, 10025, 10034]` ms. The independent minima by omission are **1, 2, 3, 3, 2 ms**. Leaving out #1 really does cost one millisecond.

Run `node --test tests/recheck.test.js` on Node.js 24. The [tests](../tests/recheck.test.js) cover opposite pin orders, ties, long files, 4,800 generated cases and all 7,203 valid assignments of seven sound times to five specified starts with the first and last pinned. They check each proposed floor against a [separate speed-interval calculation](../tests/test_speed_window.js) that never calls the app’s hull solver.

## Four bells

### Does the biggest miss always set the best possible error?

![Target](../icons/locate.svg) **Compare #3 sound ↔ cue**

With four bells, cue #1 misses by 400 ms and cue #3 misses by 200 ms. Together with Pin A they force a minimum of **105 ms**. The button selects #3 to compare its heard time with its predicted start without changing marks.

**Try it offline.** Open [four-bells.srt](four-bells.srt) and [beacon.webm](../beacon.webm) from the extracted project. This file uses the low bell and the final three bright bells. Set the two pins close together on purpose.

| Action | Sound | Adjusted start | Error | Minimum with A and B |
| --- | ---: | ---: | ---: | ---: |
| Set A on #2 | 14.000 s | 14.000 s | 0 | |
| Set B on #4 | 14.840 s | 14.840 s | 0 | |
| Mark sound #3 | 14.420 s | 14.620 s | 200 ms late | 100 ms |
| Mark sound #1 | 2.000 s | 2.400 s | 400 ms late | 14 ms |

**Worst #1** tells you where the current file misses most. **Compare #3** takes you to the sound at 14.420 s. Press it again to see the line appear at 14.620 s. The blue panel keeps the latest check, even if the selected row is on another page. The two downloads remain identical to their respective files before review.

Select #1 and tick **Exclude check**. The remaining check still proves 100 ms. The offered copy now shifts by −100 ms and meets that limit on the three retained marks. It no longer promises anything about #1. Restore #1 and exclude #3 instead. Now the minimum is 14 ms even though the worst miss is still 400 ms. **Export SRT** stays identical throughout.

A small speed change moves the distant first cue a long way. It has less freedom to shift #3 between two close pins. A and B with #3 prove a 100 ms floor. The stronger triple of #1, #2 and #3 omits Pin B and proves **105 ms**, which the editor reports for all four. [Reproduce both results](../tests/review.test.js).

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

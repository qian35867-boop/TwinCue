# How much drift can you fix?

[Open TwinCue](https://qian35867-boop.github.io/TwinCue/) · [Back to the guide](../README.md) · [Run the tests](../README.md#verify)

The examples use the same 20-second recording. Start with the [five demo steps](../README.md#try-it-in-15-seconds), then change one thing at a time.

| Question | Try this |
| --- | --- |
| Why can’t a different speed fix all three lines? | [Derive the 200 ms minimum](#why-200-ms-is-unavoidable) |
| What if I tapped early? | [Move all three marks by 50 ms](#could-the-difference-be-my-timing) |
| Is the shifted copy always optimal? | [Check the conditions](#what-the-copy-guarantees) |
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

`minimumMiss` uses exact integers. TwinCue takes the strongest bound from A, B and each independent check in turn. With many marks or file constraints this bound can be lower than the best achievable result. Silence means no positive lower bound was found. Unchecked lines remain unknown.

</details>

[![Watch two real SRT exports against the same three sound marks.](limit.png)](https://qian35867-boop.github.io/TwinCue/docs/limit.mp4)

The film compares the two SRT downloads against the original chime. The error bars illustrate the calculation.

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

[Check all 1,030,301 combinations of integer tap errors](../tests/uncertainty.test.js). They give bounds from 150 to 250 ms on the alternate cut. Independent tap errors can change the saved copy. One mark outside the allowance can break the guarantee.

</details>

## What the copy guarantees

The copy minimizes the largest absolute error on the marked starts **among whole-millisecond shifts of this export**. A different speed or a fractional shift before rounding can sometimes do better. **Limit met** appears only when the saved copy reaches the proven lower bound for any single speed and offset on these marks.

- Take the earliest and latest signed errors, including zero for both pins. Center those two extremes around zero. If two integer shifts work equally well, choose the smaller move.
- Show how many marks would move farther from their sounds. A copy is offered only for a strict improvement with valid start and end times throughout the file.
- **Export SRT** saves `.synced.srt`. **Export copy** saves `.balanced.srt`. Both preserve dialogue and formatting. Every cue moves by the displayed amount in the second file, including both pinned cues.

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

A small speed change moves the distant first cue a long way. It has less freedom to shift #3 between two close pins. Here A and B with #3 prove a 100 ms floor. A different triple, #1 with #2 and #3, proves 105 ms. TwinCue checks the triples containing A and B, so it makes no claim of an exact optimum here. [Reproduce both results](../tests/review.test.js).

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

# Follow one subtitle through TwinCue

[Open Compare 3](../index.html?four) and click the first row. The sound stays at **2,000 ms**. The same line starts at 2,000 ms in Pinned, 2,016 ms in Shift and 2,404 ms in Best fit. This walkthrough follows those numbers from a click to a file.

These excerpts wrap the running code for a narrow page. The links go to the exact source ranges. [A test](../tests/reading.test.js) compares each excerpt with its source, including strings and templates. Surrounding comments and type annotations live in the files.

## What can change?

| State | Owner | When it changes |
| --- | --- | --- |
| `source` | `load` or the example switch | The original SRT remains the basis of every export. |
| `edit.history` | Set, replace, reset and undo | The last pair holds the A and B pins. |
| `edit.marks` | Mark, exclude and delete | One independent check per start. A pin temporarily takes priority. |
| `fit` | `update` | Recalibration after a pin, file or media change. |
| `active` | `preview` | The input times or one of the computed arrays. |
| `selected` | `select` | Which row is in focus. Navigation never changes the evidence. |

The browser loads [the timing model](../sync.js), [the examples](../examples.js) and [the controller](../studio.js) in that order. Native scripts work directly from a local file. The model has no DOM or audio dependencies.

## 1. Record a sound

A mark is a pair `[zero-based cue index, sound in milliseconds]`. Two cues with the same start must get the same predicted time. A new mark replaces an observation at that start so the two rows cannot vote twice. Deletion targets only the selected row, even if a sibling happens to begin there.

[studio.js · lines 164–168](../studio.js#L164-L168)

~~~js
function record(index, ms) {
  edit.marks = edit.marks.filter(([i]) =>
    ms == null ? i !== index : startOf(i) !== startOf(index)
  )
  if (ms != null) edit.marks.unshift([index, ms])
  review(index)
}
~~~

Four fields matter when a button is pressed. The slot determines whether it sets a pin or a check. A demo index supplies both a row and a known recording time. Manual actions use the selected row and the paused player time. Pushing a fresh pair keeps the previous pair intact for Undo.

[studio.js · lines 171–180](../studio.js#L171-L180)

~~~js
const actions = [
  ['a', 0],
  ['b', 1],
  ['check', null],
  ['first', 0, 0],
  ['last', 1, 2],
  ['middle', null, 1]
]
for (const [id, slot, cue] of actions)
  $(id).onclick = e => {
    pauseAt(bells[cue])
    const i = cue ?? selected,
      ms = bells[cue] ?? now(),
      prior = pins()[slot]
    if (slot === null) return record(i, id === 'check' && e.shiftKey ? null : ms)
    if (prior?.[0] === i && prior[1] === ms) return select(i)
    edit.history.push(pins().map((pin, k) => (k === slot ? [i, ms] : pin)))
    update(i)
  }
~~~

The demo takes its times from the recording even if a seek has not finished. That lets a second quick click record B without accidentally using A's playback time. For manual input the browser pauses first.

## 2. Protect the reference points

One pin keeps the rate at one. The synthetic second point advances both clocks by 1 ms. Two different pins determine the rate. Both paths map each endpoint independently from the original. A negative exact start is rejected even if it would round up to zero.

[sync.js · lines 91–115](../sync.js#L91-L115)

~~~js
function calibrate(cues, pins, bias = 0n) {
  const [[s0, t0] = [0, 0], [s1, t1] = [s0 + 1, t0 + 1]] = points(
    cues,
    pins.filter(p => p != null)
  )
  if (s1 === s0) throw Error('Pick two subtitles with different start times.')
  if (t1 <= t0) throw Error('The later subtitle must be pinned to a later moment.')

  const subtitleSpan = 2n * BigInt(s1 - s0),
    videoSpan = 2n * BigInt(t1 - t0)
  const numerator = time =>
    BigInt(t0) * subtitleSpan + BigInt(time - s0) * videoSpan + bias

  const adjusted = cues.map((cue, index) => {
    const label = 'Subtitle ' + (index + 1),
      exactStart = numerator(cue.start)
    if (exactStart < 0n) throw Error(label + ' would start before zero.')
    const [start, end] = [exactStart, numerator(cue.end)].map(n =>
      Number((n + subtitleSpan / 2n) / subtitleSpan)
    )
    if (end >= MAX_SRT_MS) throw Error(label + ' would reach 100 hours.')
    if (start === end)
      throw Error(label + ' would be shorter than 1 ms after rounding.')
    return { ...cue, start, end }
  })

  return {
    cues: adjusted,
    shift: t0 - s0 + Number(bias) / Number(subtitleSpan),
    scale: (t1 - t0) / (s1 - s0)
  }
}
~~~

A doubled denominator lets the speed correction split a gap in half without rounding it first. Only the display ratio and summary shift use floating point. The [error derivation](experiments.md#the-error-floor) explains why that distinction matters.

## 3. Find what the observations force

The model tests backward pairs and interior points against the two convex hulls. `cost` is an integer error bound. `via` stores a small set of marks forcing it. `span` remembers the chord with the largest exact gap, which can give a candidate speed. A tie in rounded cost need not be a tie in exact gap.

[sync.js · lines 124–164](../sync.js#L124-L164)

~~~js
function bestClock(src, marks) {
  const list = [...marks].sort(([i, t], [j, u]) => src[i].start - src[j].start || u - t)
  const x = list.map(([i]) => BigInt(src[i].start)),
    y = list.map(([, t]) => BigInt(t))
  const turn = (a, b, c) =>
    (x[b] - x[a]) * (y[c] - y[a]) - (x[c] - x[a]) * (y[b] - y[a])
  let via = [],
    cost = 0,
    peak = list[0],
    span = null

  for (const m of list)
    if (m[1] >= peak[1]) peak = m
    else if (peak[1] - m[1] > 2 * cost)
      [cost, via] = [Math.ceil((peak[1] - m[1]) / 2), [peak, m]]

  for (const side of [1n, -1n]) {
    const hull = []
    for (const i of list.keys()) {
      while (
        hull.length >= 2 &&
        side * turn(hull[hull.length - 2], hull[hull.length - 1], i) <= 0n
      )
        hull.pop()
      hull.push(i)
    }

    for (let j = 1; j < hull.length; j++)
      for (let b = hull[j - 1] + 1; b < hull[j]; b++) {
        const a = hull[j - 1],
          c = hull[j],
          dx = x[c] - x[a],
          gap = -side * turn(a, b, c)
        const miss = dx ? Number((dx + gap) / (2n * dx)) : 0
        if (miss > cost) [cost, via] = [miss, [list[b], list[c], list[a]]]
        if (gap > 0n && (!span || gap * span.den > span.num * dx))
          span = { a: list[a], c: list[c], side, num: gap, den: dx }
      }
  }
  return { cost, via, span }
}
~~~

Deleting an observation outside `via` leaves the proof intact. This is why the editor can test one suspect mark without running one fit for every observation. The first two costs decide whether to show a unique replay suggestion.

[sync.js · lines 204–207](../sync.js#L204-L207)

~~~js
const omit = mark => ({
  mark,
  cost: bestClock(
    src,
    all.filter(m => m !== mark)
  ).cost
})
const [pick, next] =
  checks.length > 1 ? via.map(omit).sort((x, y) => x.cost - y.cost) : []
if (all.length && checks.length > 1) report.oneOut = pick ? pick.cost : 0
if (pick && pick.cost <= 1 && next.cost > 1)
  report.recheck = { mark: pick.mark, floor: next.cost }
~~~

For a uniform shift, start with the midpoint of the extreme errors. Include both pins at zero. Every cue narrows the legal interval, including cues that have never been marked. The two pins count as worse for any nonzero shift.

[sync.js · lines 210–214](../sync.js#L210-L214)

~~~js
const ideal = all.length && -Math.trunc((high + low) / 2)
const delta =
  ideal &&
  track.reduce((d, c) => Math.max(-c.start, Math.min(d, MAX_SRT_MS - 1 - c.end)), ideal)
const worse = errors.filter((e, i) => Math.abs(e + delta) > misses[i]).length
if (delta)
  report.copy = {
    delta,
    max: Math.max(high + delta, -low - delta),
    worsened: worse + 2
  }
~~~

The final part of [analyzeTiming](../sync.js) accepts a new speed only after calibrating the full file and checking the claimed bound against every included mark.

## 4. Listen without changing the edit

`review` receives the current calibration and filters the stored checks. It prepares the shifted cues once. Both the Shift button and its download close over the same array. The same is true for the fitted copy. The dedicated pinned download always reads `fit.cues`.

[studio.js · lines 75–85](../studio.js#L75-L85)

~~~js
const shifted =
  copy &&
  fit.cues.map(c => ({ ...c, start: c.start + copy.delta, end: c.end + copy.delta }))
bind(
  $('balance'),
  copy
    ? `Export Shift ${signed(copy.delta)} ms · ${copy.worsened}/${errors.length + 2} worse`
    : '',
  () => exportSrt(shifted, 'balanced')
)
bind($('refit'), refit ? `Export best fit · ±${bound} ms · May move pins` : '', () =>
  exportSrt(refit, 'refit')
)
const peak = worst
  ? `Worst #${checks[worstAt][0] + 1} · ${offset(worst)}`
  : checks.length
    ? 'On time'
    : ''
$('reading').textContent = bound
  ? `Pins · ${peak}\nAny fit misses ≥${bound} ms${note}`
  : peak || 'Mark another sound'
const choices = [
  ['Original', source?.cues],
  ['Pinned', fit?.cues, Math.abs(worst || 0)],
  ['Shift', shifted, copy?.max],
  ['Best fit', refit, bound]
]
$('mix').replaceChildren(
  ...choices
    .filter(([, cues]) => cues)
    .map(([name, cues, ms]) =>
      set(make('button'), {
        cues,
        textContent: ms ? `${name} · ${ms} ms` : name,
        onclick: () => preview(cues)
      })
    )
)
preview(fit?.cues || source?.cues, index)
~~~

`preview` changes which array is active. The native text track belongs to the video for the entire session. Only its cues are replaced. It never calls `play`, `pause` or a seek during a switch. A weak cache reuses native cues on subsequent switches and allows obsolete choices to be collected.

[studio.js · lines 91–101](../studio.js#L91-L101)

~~~js
function preview(cues, index = selected) {
  active = cues
  for (const b of $('mix').children) b.ariaPressed = String(b.cues === cues)
  if (index != null) select(index)
  track.mode = source?.crowded ? 'hidden' : 'showing'
  for (const cue of Array.from(track.cues).reverse()) track.removeCue(cue)
  if (!ready || source?.crowded || !cues) return
  const cue = c =>
    set(new VTTCue(c.start / 1000, c.end / 1000, plain(c.text)), { line: -4 })
  if (!cache.has(cues)) cache.set(cues, cues.map(cue))
  for (const entry of cache.get(cues)) track.addCue(entry)
}
~~~

## 5. Replay the same second

`select` redraws at most 50 rows. The reference for Replay is the recorded sound. The start used for the offset comes from the active preview. Selecting a different proposal thus keeps the lead-in fixed.

[studio.js · lines 37–51](../studio.js#L37-L51)

~~~js
function select(index, reveal) {
  selected = index
  showTime()
  const base = index - (index % 50),
    list = source?.cues.slice(base, base + 50) || [],
    m = markAt(index)
  const sound = pins().find(p => p?.[0] === index)?.[1] ?? m?.[1]
  const replay =
    sound == null
      ? ''
      : `Replay #${index + 1} · ${clock(sound)} · ${offset(active[index].start - sound)}`
  bind(
    $('replay'),
    replay,
    () =>
      set(video, { currentTime: Math.max(0, sound / 1000 - 1) })
        .play()
        .catch(() => show('Press Play to listen.')),
    !ready
  )
  $('skip').checked = !!m?.skip
  $('skip').disabled = $('del-check').disabled = !m || slots(index).length > 0
  set(page, { value: base, hidden: page.children.length < 2 })
  if (rows.children.length !== list.length)
    rows.replaceChildren(...list.map(() => make('button')))
  list.forEach((cue, j) => drawRow(rows.children[j], cue, base + j))
  if (reveal) rows.children[index - base].scrollIntoView({ block: 'nearest' })
}
~~~

Row labels show the difference, including any cost at the pins. For the low bell the label changes from **Pin A** to **Pin A · 404 ms late** when you select Best fit. HTML-like subtitle text is inserted as text.

[studio.js · lines 54–59](../studio.js#L54-L59)

~~~js
function drawRow(row, { start, end, text }, i) {
  const t = active[i].start,
    pin = slots(i).join(' & '),
    m = pins().find(p => p && startOf(p[0]) === start) || markAt(i)
  const tag =
    (pin ? ' · Pin ' + pin : '') +
    (m && (!pin || t !== m[1]) ? ' · ' + offset(t - m[1], m.skip) : '')
  const time = set(make('small'), {
    textContent: clock(start) + (fit ? ' → ' + clock(t) : ' – ' + clock(end)) + tag
  })
  set(row, { ariaPressed: i === selected, onclick: () => select(i) }).replaceChildren(
    `${pad(i + 1)} ${text}`,
    time
  )
}
~~~

## 6. Download the chosen track

The filename reflects the export button. Delaying URL revocation gives the browser time to start the download. Repeating the operation removes known suffixes before adding the new one.

[studio.js · lines 196–201](../studio.js#L196-L201)

~~~js
function exportSrt(cues, tag) {
  const href = URL.createObjectURL(
    new Blob([serialize(source.lines, cues)], { type: 'application/x-subrip' })
  )
  const base = source.name.replace(
    /(?:\.(?:synced|balanced|refit))*\.(?:srt|txt)$/i,
    ''
  )
  set(make('a'), { href, download: `${base}.${tag}.srt` }).click()
  setTimeout(() => URL.revokeObjectURL(href), 30000)
}
~~~

The serializer copies the original line array, then replaces its time fields. `$1` is the original separator, including the arrow and whitespace. The optional shift is useful to model callers. The UI already materialized each choice, so it supplies only the first two arguments.

[sync.js · lines 69–72](../sync.js#L69-L72)

~~~js
function serialize([...copy], cues, ms = 0) {
  for (const c of cues)
    copy[c.line] = copy[c.line].replace(
      clocks,
      stamp(c.start + ms) + '$1' + stamp(c.end + ms)
    )
  return copy.join('')
}
~~~

[Live switching and real file checks](../tests/test_audition.cjs) · [Editor tests](../tests/audition.test.js) · [Return to the project](../README.md)

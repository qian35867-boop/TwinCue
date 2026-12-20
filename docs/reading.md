# Follow one sound through TwinCue

Here are five excerpts from the running program with wider spacing. Each link goes to the exact source lines. The [test](../tests/reading.test.js) checks them against the two JavaScript files.

Start with [the four saved sounds](experiments.md#which-mark-should-i-recheck). Cue 3 starts 494 ms early, yet the recommended replay is cue 4. To see why, follow the observations instead of the playhead.

## 1. Record the sound once

Every command names its button, pin slot and optional demo cue. A demo uses its known time even if the previous seek has not finished. A second click at an unchanged time leaves undo history alone. A check changes the evidence without moving a pin. Shift on the manual button passes an empty list to remove a check.

[studio.js · lines 289–297](../studio.js#L289-L297)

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
    const erase = id === 'check' && e.shiftKey
    pauseAt(bells[cue], cue == null ? undefined : false)
    const i = cue ?? selected,
      ms = bells[cue] ?? now(),
      prior = pins()[slot],
      isCheck = slot === null
    if (isCheck || (prior?.[0] === i && prior[1] === ms))
      return select(i, erase ? [] : isCheck ? [[i, ms]] : null)
    edit.history.push(pins().with(slot, [i, ms]))
    update(i)
  }
~~~

## 2. Decide which checks count

The index identifies the caption. Its original start identifies the sound being checked. A new mark at the same start replaces the old one, while only the exact recorded row can exclude or remove it. Both checkboxes look up that same observation. **Delete check** uses the same permission as **Exclude check**. It stays available on a predicted frame because removing evidence never records a new sound.

[studio.js · lines 94–103](../studio.js#L94-L103)

~~~js
if (add)
  edit.marks = add.concat(
    edit.marks.filter(([i]) =>
      add.length ? startOf(i) !== startOf(index) : i !== index
    )
  )

const base = index - (index % pageSize),
  list = source?.cues.slice(base, base + pageSize) || [],
  [a, b] = pins()
const kept = edit.marks.filter(m => !m.skip),
  count = edit.marks.length - kept.length,
  demo = edit.guided && ready
const byRow = new Map(edit.marks.map(m => [m[0], m])),
  hint = i => (demo ? ` · Bell at ${bells[i] / 1000}s` : '')
for (const [box, m] of [
  [$('skip'), byRow.get(index)],
  [$('third'), byRow.get(2)]
])
  set(box, {
    checked: !!m?.skip,
    disabled: !m || slots(m[0]).length > 0,
    onchange() {
      m.skip = box.checked
      select(m[0], null, 'edit')
    }
  })

set($('del-check'), {
  disabled: $('skip').disabled,
  onclick() { select(index, []) }
})
~~~

## 3. Find the best possible error

Plot each subtitle start against its heard time. The two chains of the convex hull enclose every mark. At a given start the most distant possible straight line through two other observations lies on one of the chains. Check each edge and each point under it or above it. Separately measure the largest backward jump, since playback must move forward. Each pass uses integer arithmetic. [See the derivation](experiments.md#the-best-error-over-all-marked-starts).

[sync.js · lines 119–153](../sync.js#L119-L153)

~~~js
function bestClock(src, marks) {
  const list = marks.toSorted(
    ([i, t], [j, u]) => src[i].start - src[j].start || u - t
  )
  const x = list.map(([i]) => BigInt(src[i].start)),
    y = list.map(([, t]) => BigInt(t))
  const turn = (a, b, c) =>
    (x[b] - x[a]) * (y[c] - y[a]) - (x[c] - x[a]) * (y[b] - y[a])
  let via = [],
    cost = 0,
    peak = list[0]

  for (const m of list)
    if (m[1] >= peak[1]) peak = m
    else if (peak[1] - m[1] > 2 * cost) {
      cost = Math.ceil((peak[1] - m[1]) / 2)
      via = [peak, m]
    }

  for (const side of [1n, -1n]) {
    const hull = []
    for (let i = 0; i < list.length; hull.push(i++))
      while (
        hull.length > 1 &&
        side * turn(hull[hull.length - 2], hull[hull.length - 1], i) <= 0n
      )
        hull.pop()

    for (let j = 1; j < hull.length; j++)
      for (let b = hull[j - 1] + 1; b < hull[j]; b++) {
        const a = hull[j - 1],
          c = hull[j],
          dx = x[c] - x[a],
          miss = Number(dx && (dx - side * turn(a, b, c)) / (2n * dx))
        if (miss > cost) {
          cost = miss
          via = [list[b], list[c], list[a]]
        }
      }
  }
  return { cost, via }
}
~~~

## 4. Choose an audible comparison

A pair or triple called via proves the best possible error. Any clock through the two pins already hits both of them. At least one other member of a positive proof therefore misses. Compare chooses such an observation and skips any on-time member. The largest miss in the current export can be elsewhere.

[sync.js · lines 185–186](../sync.js#L185-L186)

~~~js
const all = fit && a && b ? [...checks, a, b] : [],
  { cost, via } = bestClock(src, all)
const witness = via.find(([i, t]) => track[i].start !== t) || null,
  worstAt = misses.indexOf(Math.max(-low, high))
~~~

## 5. Decide what to replay

Omitting a mark outside the proof leaves the same optimum. Rerun the solver for each of the two or three marks inside it. These are enough to recover the best and second-best omission costs. Suggest a replay only if one omission gets within 1 ms and every alternative costs at least 2 ms. [See why this works](experiments.md#why-the-suggestion-is-conditional).

[sync.js · lines 194–197](../sync.js#L194-L197)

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
if (pick) report.oneOut = pick.cost
if (pick && pick.cost <= 1 && next.cost > 1)
  report.recheck = { mark: pick.mark, floor: next.cost }
~~~

In this example, ignoring cue 4 permits an exact fit to the other three starts. Each alternative leaves at least 30 ms. The button only takes you to the sound. It never drops evidence or rewrites a subtitle.

[Check the result in the editor](../README.md#what-can-one-bad-mark-explain) · [Run the tests](../README.md#verify)

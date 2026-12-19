# Follow one sound through TwinCue

Here are five excerpts from the running program with wider spacing. Each link goes to the exact source lines. The [test](../tests/reading.test.js) checks them against the two JavaScript files.

Start with [the four saved sounds](experiments.md#which-mark-should-i-recheck). Cue 3 starts 494 ms early, yet the recommended replay is cue 4. To see why, follow the observations instead of the playhead.

## 1. Record the sound once

Every command names its button, pin slot and optional demo cue. A demo uses its known time even if the previous seek has not finished. A second click at an unchanged time leaves undo history alone. A check changes the evidence without moving a pin.

[studio.js · lines 290–297](../studio.js#L290-L297)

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
  $(id).onclick = () => {
    pauseAt(bells[cue], cue == null ? undefined : false)
    const i = cue ?? selected,
      ms = bells[cue] ?? now(),
      prior = pins()[slot],
      isCheck = slot === null
    if (isCheck || (prior?.[0] === i && prior[1] === ms))
      return select(i, isCheck ? ms : null)
    edit.history.push(pins().with(slot, [i, ms]))
    update(i)
  }
~~~

## 2. Decide which checks count

The index identifies the caption. Its original start identifies the sound being checked. A new mark at the same start replaces the old one, while only the exact recorded row can exclude it. Both checkboxes look up that same observation.

[studio.js · lines 93–101](../studio.js#L93-L101)

~~~js
if (heard != null)
  edit.marks = [
    [index, heard],
    ...edit.marks.filter(([i]) => startOf(i) !== startOf(index))
  ]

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
~~~

## 3. Put a floor under the error

Order three marks by subtitle time. Measure how far the middle observation sits from the straight line through its neighbors. The integer arithmetic keeps the fraction exact. A backward jump also costs at least half its size. [Derive the bound](experiments.md#why-200-ms-is-unavoidable).

[sync.js · lines 125–129](../sync.js#L125-L129)

~~~js
function minimumMiss(cues, ...marks) {
  const [[a, x], [b, y], [c, z]] = points(cues, marks),
    reversal = Math.max(x - y, y - z, x - z)
  const span = BigInt(c - a),
    gap = BigInt(b - a) * BigInt(z - x) - span * BigInt(y - x)
  return Math.max(
    Math.ceil(reversal / 2),
    Number(((gap < 0n ? -gap : gap) + span) / (2n * span))
  )
}
~~~

## 4. Find evidence beyond the pins

A long extrapolation can magnify a small change of speed. Test both the pin pair and the outermost marked starts. For each backward jump, try the pair with both pins. Sorting by cost gives a winning triple. Compare chooses a member of that triple with nonzero error. It skips both pins and any check that already matches.

[sync.js · lines 160–173](../sync.js#L160-L173)

~~~js
const all = fit && a && b ? [...checks, a, b] : [],
  list = all.toSorted(([i], [j]) => src[i].start - src[j].start)
const test = (p, q, xs) =>
  xs.map(m => ({
    via: [m, p, q],
    cost: m === p || m === q ? 0 : minimumMiss(src, p, q, m)
  }))
let top = list[0],
  cases =
    a && b
      ? test(a, b, all).concat(test(list[0], list[all.length - 1], all))
      : []

for (const m of list)
  if (m[1] >= top[1]) top = m
  else if (a && b) cases.push(...test(m, top, [a, b]))
const { cost: best = null, via: triple = [] } =
  cases.sort((x, y) => y.cost - x.cost)[0] || {}
const witness = best
    ? triple.find(([i, t]) => track[i].start !== t) || null
    : null,
  [u, v, w] = triple
~~~

## 5. Decide what to replay

Omitting anything outside the winning triple leaves its bound intact. For the other three choices, test the two surviving members and the outermost marks. Check for reversals as well. A replay needs a strict separation. The chosen omission can reach 1 ms or better, and every other choice costs at least 2 ms. [See why this works](experiments.md#why-the-suggestion-is-conditional).

[sync.js · lines 177–200](../sync.js#L177-L200)

~~~js
if (best && checks.length > 1) {
  const omit = (mark, p, q) =>
    list
      .filter(m => m !== mark)
      .reduce(
        ({ peak, cost }, m, _, kept) => ({
          mark,
          peak: Math.max(peak, m[1]),
          cost: Math.max(
            cost,
            Math.ceil((peak - m[1]) / 2),
            minimumMiss(src, p, q, m),
            minimumMiss(src, kept[0], kept[kept.length - 1], m)
          )
        }),
        { mark, peak: -Infinity, cost: 0 }
      )

  const [pick, next] = [omit(u, v, w), omit(v, u, w), omit(w, u, v)].sort(
    (x, y) => x.cost - y.cost
  )
  report.oneOut = Math.min(best, pick.cost)

  if (!pick.cost && best > 1 && next.cost > 1)
    report.recheck = { mark: pick.mark, floor: Math.min(best, next.cost) }
}
~~~

In this example, ignoring cue 4 permits an exact fit to the other three starts. Each alternative leaves at least 30 ms. The button only takes you to the sound. It never drops evidence or rewrites a subtitle.

[Check the result in the editor](../README.md#what-can-one-bad-mark-explain) · [Run the tests](../README.md#verify)

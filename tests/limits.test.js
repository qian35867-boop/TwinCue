const { test } = require('node:test')
const assert = require('node:assert/strict')
const { minimumMiss, stamp, calibrate } = require('../sync')
const { studio, clip, srt } = require('./test_fixture')

// Independent feasibility test. For a slope to work, the three allowed intervals for the offset
// must intersect. Eliminate the offset pairwise and intersect the resulting open intervals of slopes.
// Use integer cross-products, even for times near the limits. Permit any slope and ignore unmarked
// lines here. Extra constraints can raise the real minimum but must never make the bound unsafe.
function attainable(starts, times, tolerance) {
  if (tolerance < 0) return false
  const width = 2n * BigInt(tolerance) + 1n
  const intervals = [[0, 1], [1, 2], [0, 2]].map(([i, j]) => {
    const dx = BigInt(starts[j] - starts[i]), dy = BigInt(times[j] - times[i])
    return { min: dy - width, max: dy + width, dx }
  })
  return intervals.every(a => intervals.every(b => a.min * b.dx < b.max * a.dx))
}

function compare(starts, times) {
  const input = starts.map(start => ({ start })), marks = times.map((t, i) => [i, t])
  const got = minimumMiss(input, ...marks)
  assert.ok(Number.isSafeInteger(got) && got >= 0)
  assert.equal(attainable(starts, times, got - 1), false)
  assert.equal(attainable(starts, times, got), true)
  return got
}

test('an independent offset-and-speed search agrees on 24,010 triples including half-millisecond ties', () => {
  for (let a = 1; a <= 7; a++) for (let b = 1; b <= 7; b++) {
    for (let x = 0; x < 7; x++) for (let y = 0; y < 10; y++) for (let z = 0; z < 7; z++)
      compare([0, a, a + b], [x, y, z])
  }
})

test('half-up SRT rounding, very long tracks and near-cancellation stay exact', () => {
  assert.equal(compare([0, 1, 2], [0, 2, 2]), 1)
  assert.equal(compare([0, 1, 3], [0, 1, 1]), 0)
  assert.equal(compare([0, 1, 3], [0, 2, 1]), 1)
  const last = 359999990
  for (const delta of [-3, -2, -1, 0, 1, 2, 3])
    for (const ms of [-2, -1, 0, 1, 2]) compare([0, last - 7, last], [1, last - 7 + delta, last + ms])
  assert.equal(compare([0, last - 1, last], [0, 0, last - 1]), 179999994)
})

test('which two of the same three marks are pins cannot change their lower bound', () => {
  const cues = [{ start: 11000 }, { start: 18000 }, { start: 3000 }]
  const marks = [[0, 8000], [1, 14000], [2, 2000]]
  for (const a of marks) for (const b of marks) if (a !== b) {
    const c = marks.find(p => p !== a && p !== b)
    assert.equal(minimumMiss(cues, a, b, c), 200)
  }
})

function demo(cut = true) {
  const ui = studio()
  ui.ready()
  ui.first.click()
  ui.last.click()
  ui.middle.click()
  ui.cut.checked = cut
  ui.cut.onchange()
  return ui
}

async function open(starts, length = 250) {
  const content = starts.map((t, i) => [i + 1, stamp(t) + ' --> ' + stamp(t + length), 'Line ' + (i + 1)].join('\n'))
  const ui = studio()
  await ui.choose(ui.file, srt(content.join('\n\n')))
  await ui.choose(ui.media, clip)
  ui.ready(360000)
  return ui
}

function mark(ui, i, button, ms) {
  ui.rows.children[i].click()
  ui.player.currentTime = ms / 1000
  ui.player.ontimeupdate()
  assert.equal(ui[button].disabled, false)
  ui[button].click()
}

test('only valid pairs with an incompatible third mark can show a positive bound', () => {
  const ui = demo(false)
  assert.equal(ui.limit.textContent, '')
  ui.cut.checked = true
  ui.cut.onchange()
  assert.match(ui.limit.textContent, /≥200 ms/)
  assert.match(ui.reading.textContent, /400 ms late$/)
  const proof = ui.limit.textContent
  ui.original.checked = true
  ui.original.onchange()
  assert.equal(ui.limit.textContent, proof)
  ui.undo.click()
  assert.equal(ui.limit.textContent, '')
  ui.last.click()
  assert.equal(ui.limit.textContent, proof)
  ui.reset.click()
  assert.equal(ui.limit.textContent, '')
  ui.undo.click()
  assert.equal(ui.limit.textContent, proof)
  mark(ui, 0, 'b', 2200)
  assert.equal(ui.limit.textContent, '')
  assert.ok(ui.save.disabled)
  ui.undo.click()
  assert.equal(ui.limit.textContent, proof)
  ui.demo.click()
  assert.equal(ui.limit.textContent, '')
})

test('extrapolating across nine pin spans never turns an outside miss of 400 ms into a claim of 200 ms', async () => {
  const ui = await open([11000, 2000, 3000])
  mark(ui, 2, 'b', 3000)
  mark(ui, 1, 'a', 2000)
  mark(ui, 0, 'check', 10600)
  assert.match(ui.reading.textContent, /400 ms late$/)
  assert.match(ui.limit.textContent, /≥22 ms/)
  mark(ui, 0, 'check', 11000)
  assert.equal(ui.limit.textContent, '')
})

test('a smaller interior miss can give the strongest proof, even after a successful recheck', async () => {
  const ui = await open([2000, 2500, 3000, 12000, 14000])
  mark(ui, 0, 'a', 2000)
  mark(ui, 2, 'b', 3000)
  mark(ui, 1, 'check', 2600)
  mark(ui, 3, 'check', 11600)
  mark(ui, 4, 'check', 14000)
  assert.match(ui.reading.textContent, /Worst #4 · 400 ms late/)
  assert.match(ui.limit.textContent, /≥50 ms/)
  mark(ui, 1, 'check', 2500)
  assert.match(ui.limit.textContent, /≥20 ms/)
  mark(ui, 3, 'check', 12000)
  assert.equal(ui.limit.textContent, '')
})

test('a check sharing a pin start is excluded, then recovered on undo', async () => {
  const ui = await open([3000, 11000, 11000, 18000])
  mark(ui, 0, 'a', 2000)
  mark(ui, 3, 'b', 14000)
  mark(ui, 1, 'check', 8000)
  assert.match(ui.limit.textContent, /≥200 ms/)
  mark(ui, 2, 'b', 8000)
  assert.equal(ui.limit.textContent, '')
  ui.undo.click()
  assert.match(ui.limit.textContent, /≥200 ms/)
})

test('neither clipping nor ties-to-even can be substituted in the timing proof', () => {
  // A clock that clips at zero is no longer affine. Reject it before rounding any start.
  const starts = [0, 1, 2], clipped = starts.map(t => Math.max(0, 2 * t - 2))
  assert.deepEqual(clipped, [0, 0, 2])
  assert.equal(compare(starts, clipped), 1)
  const cues = starts.map(start => ({ start, end: start + 4 }))
  assert.throws(() => calibrate(cues, [[1, 0], [2, 2]]), /before zero/)
  // At 1.5, 2.5 and 3.5 ms, ties-to-even would hit all three observations below.
  assert.equal(compare(starts, [2, 2, 4]), 1)
  assert.deepEqual([1.5, 2.5, 3.5].map(Math.round), [2, 3, 4])
})

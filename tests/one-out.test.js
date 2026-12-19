// Independent feasibility checks for the "any one mark" claim.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { readFileSync } = require('node:fs')
const { join } = require('node:path')
const { readSrt, calibrate, analyzeTiming, serialize, minimumMiss } = require('../sync')
const { studio, srt, clip } = require('./test_fixture')

const text = readFileSync(join(__dirname, '../docs/one-bad-mark.srt'), 'utf8')
const { cues } = readSrt(text)
const observed = [2000, 8000, 8420, 14000].map((ms, i) => [i, ms])
const pins = [observed[0], observed[3]]
const adjusted = calibrate(cues, pins).cues

// Ask a different question from the app. Is there any positive speed with a common
// offset putting all rounded times within 'error'? Ignore file edges and end times.
// Two open speed constraints per pair follow from the half-open offset intervals.
// If the intervals all intersect pairwise they share an offset on the real line.
function fits(starts, marks, error) {
  const order = marks.map(([i, time]) => [starts[i].start, time]).sort((a, b) => a[0] - b[0])
  let lower = [0n, 1n]
  let upper = null
  const less = ([a, b], [c, d]) => a * d < c * b
  for (let j = 1; j < order.length; j++) {
    for (let i = 0; i < j; i++) {
      const span = BigInt(order[j][0] - order[i][0])
      const difference = BigInt(order[j][1] - order[i][1])
      const radius = BigInt(2 * error + 1)
      assert.ok(span > 0n)
      const left = [difference - radius, span]
      const right = [difference + radius, span]
      if (less(lower, left)) lower = left
      if (!upper || less(right, upper)) upper = right
      if (!less(lower, upper)) return false
    }
  }
  return true
}

function except(list, index) {
  return list.filter((_, i) => i !== index)
}

function reportFor(starts, marks, i, j) {
  const pair = [marks[i], marks[j]]
  const checks = marks.filter((_, k) => k !== i && k !== j)
  const result = calibrate(starts, pair)
  return analyzeTiming(starts, result.cues, pair, checks)
}

test('any of the four marks can be removed, including either pin', () => {
  assert.deepEqual(cues.map(c => c.start), [2000, 8000, 9420, 15000])
  assert.deepEqual(adjusted.map(c => c.start), [2000, 7538, 8849, 14000])
  const floors = [399, 215, 231, 404]
  for (const [i, bound] of floors.entries()) {
    assert.ok(fits(cues, except(observed, i), bound))
    assert.ok(!fits(cues, except(observed, i), bound - 1))
  }
  const report = reportFor(cues, observed, 0, 3)
  assert.deepEqual(report.errors, [-462, 429])
  assert.equal(report.lowerBound, 231)
  assert.equal(report.oneOut, 215)
  assert.deepEqual(report.copy, { delta: 16, max: 446, worsened: 3 })
})

test('changing the order of pins or checks does not affect the four-mark result', () => {
  for (const pair of [pins, pins.toReversed()]) {
    for (const checks of [observed.slice(1, 3), observed.slice(1, 3).reverse()]) {
      assert.equal(analyzeTiming(cues, adjusted, pair, checks).oneOut, 215)
    }
  }
})

test('a single slipped pin or check can explain the entire miss', () => {
  for (let j = 0; j < 4; j++) {
    const times = cues.map(({ start }, i) => [i, start + (i === j ? 300 : 0)])
    const report = reportFor(cues, times, 0, 3)
    assert.ok(report.lowerBound > 0)
    assert.equal(report.oneOut, 0)
  }
})

test('an absent pair, a bad fit or a single check supplies no one-out claim', () => {
  const one = observed.slice(1, 2)
  const two = observed.slice(1, 3)
  for (const report of [
    analyzeTiming(cues, null, [], two),
    analyzeTiming(cues, null, pins, two),
    analyzeTiming(cues, adjusted, pins, one),
    analyzeTiming(cues, adjusted, pins, [])
  ]) assert.equal(report.oneOut, undefined)
})

test('the second four-bell example keeps a 14 ms lower bound when any one mark is removed', () => {
  const example = readSrt(readFileSync(join(__dirname, '../docs/four-bells.srt'), 'utf8'))
  const marks = [2000, 14000, 14420, 14840].map((t, i) => [i, t])
  const report = reportFor(example.cues, marks, 1, 3)
  assert.equal(report.lowerBound, 100)
  assert.equal(report.oneOut, 14)
})

test('the one-out result may be weaker than the best possible claim for more than four marks', () => {
  const starts = [0, 1, 2, 3, 4].map(i => ({ start: 10000 + i * 1000, end: 10300 + i * 1000 }))
  const times = [10000, 10600, 11800, 13200, 14000].map((ms, i) => [i, ms])
  const bound = reportFor(starts, times, 0, 4).oneOut
  assert.equal(bound, 100)
  const exact = [167, 167, 233, 200, 233]
  for (const [i, minimum] of exact.entries()) {
    assert.ok(!fits(starts, except(times, i), minimum - 1))
    assert.ok(fits(starts, except(times, i), minimum))
  }
  assert.equal(Math.min(...exact), 167)
})

test('independent speed intervals verify randomized deletions and nearly 100-hour timestamps', () => {
  let seed = 27
  const random = n => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return Math.floor(seed * n / 2 ** 32)
  }
  let checked = 0
  for (let n = 4; n <= 9; n++) {
    for (let trial = 0; trial < 150; trial++) {
      const step = trial % 2 ? 5000 : Math.floor(359000000 / (n - 1))
      const starts = Array.from({ length: n }, (_, i) => {
        const start = 10000 + step * i + random(80)
        return { start, end: start + 400 }
      })
      const times = starts.map(({ start }, i) => [i, start - 900 + random(1801)])
      const report = reportFor(starts, times, 0, n - 1)
      const floor = report.oneOut || 0
      assert.ok(floor >= 0 && floor <= report.lowerBound)
      let attainable = false
      for (let i = 0; i < n; i++) {
        const others = except(times, i)
        if (floor) assert.ok(!fits(starts, others, floor - 1))
        if (fits(starts, others, floor)) attainable = true
        checked++
      }
      // With four strictly ordered marks, the four remaining triples cover every possibility.
      if (n === 4) assert.ok(attainable)
    }
  }
  assert.equal(checked, 5850)
})

test('the UI switches back to the tap allowance after a real exclusion, then restores the claim', async () => {
  const ui = studio()
  await ui.choose(ui.file, srt(text))
  await ui.choose(ui.media, clip)
  ui.ready()
  for (const [i, action] of [[0, 'a'], [3, 'b'], [2, 'check'], [1, 'check']]) {
    ui.rows.children[i].click()
    ui.player.currentTime = observed[i][1] / 1000
    ui[action].click()
  }
  const read = ui.limit.textContent
  assert.match(read, /≥231 ms.*\n.*1 mark.*≥215 ms/)
  ui.skip.checked = true
  ui.skip.onchange()
  assert.match(ui.limit.textContent, /≥215 ms.*\n.*±50 ms.*≥165 ms/)
  assert.doesNotMatch(ui.limit.textContent, /1 mark/)
  ui.skip.checked = false
  ui.skip.onchange()
  assert.equal(ui.limit.textContent, read)
  ui.reset.click()
  assert.equal(ui.limit.textContent, '')
  ui.undo.click()
  assert.equal(ui.limit.textContent, read)
})

// A self-contained example opens in another tab. It still uses the normal editor.
test('four-mark startup separates measured times from the native track until metadata arrives', () => {
  const ui = studio('?four')
  assert.equal(ui.limit.disabled, true)
  assert.equal(ui.track.cues.length, 0)
  assert.equal(ui.count.textContent, 'one-bad-mark.srt · 4')
  ui.ready()
  assert.equal(ui.player.currentTime, 8)
  assert.equal(ui.manual.open, true)
  assert.equal(ui.steps.hidden, true)
  assert.equal(ui.rows.children[1].attributes['aria-pressed'], 'true')
  assert.equal(ui.limit.disabled, false)
  assert.match(ui.limit.textContent, /≥231 ms.*\n.*≥215 ms/)
  assert.match(ui.reading.textContent, /Worst #2 · 462 ms early/)
  assert.deepEqual(ui.track.cues.map(c => c.startTime), [2, 7.538, 8.849, 14])
  ui.original.checked = true
  ui.original.onchange()
  assert.deepEqual(ui.track.cues.map(c => c.startTime), [2, 8, 9.42, 15])
  assert.equal(ui.player.currentTime, 8)
})

test('the two exercise downloads match the plain SRT example through the production serializer', async () => {
  const ui = studio('?four')
  ui.ready()
  ui.save.click()
  ui.balance.click()
  const [primary, copy] = ui.downloads
  const { lines } = readSrt(text)
  assert.equal(primary.name, 'one-bad-mark.synced.srt')
  assert.equal(copy.name, 'one-bad-mark.balanced.srt')
  assert.equal(await primary.blob.text(), serialize(lines, adjusted, 0))
  assert.equal(await copy.blob.text(), serialize(lines, adjusted, 16))
  assert.deepEqual(ui.track.cues.map(c => c.startTime), [2, 7.538, 8.849, 14])
})

test('one Undo removes the two preloaded pins together, leaving both independent checks', () => {
  const ui = studio('?four')
  ui.ready()
  ui.undo.click()
  assert.equal(ui.undo.disabled, true)
  assert.equal(ui.a.textContent, 'Set A')
  assert.equal(ui.b.textContent, 'Set B')
  assert.equal(ui.save.disabled, true)
  assert.match(ui.reading.textContent, /2 raw checks/)
  assert.equal(ui.limit.hidden, true)
  assert.equal(ui.player.currentTime, 8)
})

test('reset and undo preserve an excluded observation and restore the other one', () => {
  const ui = studio('?four')
  ui.ready()
  ui.skip.checked = true
  ui.skip.onchange()
  const after = ui.limit.textContent
  ui.reset.click()
  assert.equal(ui.limit.hidden, true)
  ui.undo.click()
  assert.equal(ui.skip.checked, true)
  assert.equal(ui.limit.textContent, after)
  assert.match(after, /≥215 ms.*\n.*≥165 ms/)
  ui.skip.checked = false
  ui.skip.onchange()
  assert.match(ui.limit.textContent, /≥231 ms.*\n.*≥215 ms/)
})

test('importing even the identical SRT starts clean and detaches the exercise video', async () => {
  const ui = studio('?four')
  ui.ready()
  await ui.choose(ui.file, new File([text], 'one-bad-mark.srt'))
  assert.equal(ui.player.src, '')
  assert.equal(ui.track.cues.length, 0)
  assert.equal(ui.undo.disabled, true)
  assert.equal(ui.save.disabled, true)
  await ui.choose(ui.media, clip)
  ui.ready()
  assert.equal(ui.rows.children.length, 4)
  assert.equal(ui.skip.disabled, true)
  assert.equal(ui.limit.hidden, true)
  assert.equal(ui.player.currentTime, 0)
  assert.deepEqual(ui.track.cues.map(c => c.startTime), [2, 8, 9.42, 15])
})

test('a personal video never inherits exercise subtitles, pins or measurements', async () => {
  const ui = studio('?four')
  ui.ready()
  await ui.choose(ui.media, clip)
  ui.ready()
  assert.equal(ui.film.textContent, clip.name)
  assert.equal(ui.rows.children.length, 0)
  assert.equal(ui.track.cues.length, 0)
  assert.equal(ui.skip.disabled, true)
  assert.equal(ui.save.disabled, true)
  assert.equal(ui.limit.hidden, true)
  assert.equal(ui.undo.disabled, true)
})

test('Load demo leaves the exercise and supersedes an unfinished file read', async () => {
  const ui = studio('?four')
  ui.ready()
  let finish
  const pending = ui.choose(ui.file, {
    name: 'late.srt', size: 32, arrayBuffer: () => new Promise(resolve => { finish = resolve })
  })
  ui.demo.click()
  ui.ready()
  finish(await srt(text).arrayBuffer())
  await pending
  assert.equal(ui.steps.hidden, false)
  assert.equal(ui.manual.open, false)
  assert.equal(ui.rows.children.length, 3)
  assert.equal(ui.player.currentTime, 2)
  assert.equal(ui.save.disabled, true)
  ui.first.click()
  ui.last.click()
  ui.middle.click()
  assert.match(ui.reading.textContent, /On time$/)
})

test('only the fixed four-mark query selects the exercise', () => {
  for (const search of ['', '?four=1', '?four&extra', '?file=other.srt', '?FOUR']) {
    const ui = studio(search)
    ui.ready()
    assert.equal(ui.rows.children.length, 3)
    assert.equal(ui.steps.hidden, false)
    assert.equal(ui.save.disabled, true)
    assert.equal(ui.player.src, 'beacon.webm')
  }
})

test('the four table rows reproduce the actual SRT, preview, checks and omission bounds', () => {
  const guide = readFileSync(join(__dirname, '../docs/experiments.md'), 'utf8')
  const example = guide.split('## One bad mark')[1].split('## ')[0]
  const rows = example.split('\n').filter(line => line.startsWith('| ') && line.includes(' s |'))
  assert.equal(rows.length, 4)
  for (const [i, row] of rows.entries()) {
    const cells = row.split('|').slice(2, 6).map(cell => cell.trim().replaceAll('*', ''))
    const clocks = [cues[i].start, observed[i][1], adjusted[i].start].map(ms => (ms / 1000).toFixed(3) + ' s')
    const left = except(observed, i)
    const floor = minimumMiss(cues, ...left)
    assert.deepEqual(cells, [...clocks, floor + ' ms'])
  }
})

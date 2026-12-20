// Run just this demonstration with node --test tests/proof.test.js.
// Compare the app with a separate calculation that never calls its convex hull solver.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { readFileSync } = require('node:fs')
const { join } = require('node:path')
const { readSrt, calibrate, analyzeTiming, bestClock } = require('../sync')
const { studio } = require('./test_fixture')
const { fits, speedWindow } = require('./test_speed_window')

const sounds = [2000, 8000, 8420, 14000]
const marks = sounds.map((time, index) => [index, time])
const pins = [marks[0], marks[3]]
const checks = [marks[1], marks[2]]

// Search from zero without using the app's answer. Unchanged subtitles give a finite upper bound.
function smallestMiss(cues, remaining) {
  const identityError = remaining.map(([i, sound]) => Math.abs(cues[i].start - sound))
  let high = Math.max(...identityError)
  let low = 0
  while (low < high) {
    const mid = Math.floor((low + high) / 2)
    if (fits(cues, remaining, mid)) high = mid
    else low = mid + 1
  }
  return low
}

// Exhibit a clock attaining the claimed error, including a valid start and end for every cue.
// The midpoint of two rational bounds is strictly inside their open interval.
// Use a common even denominator so half a millisecond is exact throughout.
function verifyClock(cues, remaining, error) {
  const { lower, upper } = speedWindow(cues, remaining, error)
  const [a, b] = lower
  const [c, d] = upper
  const numerator = a * d + c * b
  const denominator = 2n * b * d
  const half = denominator / 2n
  const scaled = time => BigInt(time) * numerator

  // The latest of the allowed offset starts belongs to their intersection.
  const offsets = remaining.map(([i, sound]) =>
    BigInt(sound - error) * denominator - half - scaled(cues[i].start))
  const offset = offsets.reduce((x, y) => x > y ? x : y)
  const rounded = time => Number((scaled(time) + offset + half) / denominator)

  for (const { start, end } of cues) {
    assert.ok(scaled(start) + offset >= 0n)
    assert.ok(rounded(start) < rounded(end))
    assert.ok(rounded(end) < 360_000_000)
  }
  const misses = remaining.map(([i, sound]) => Math.abs(rounded(cues[i].start) - sound))
  assert.equal(Math.max(...misses), error)
}

const examples = [
  { name: 'one-bad-mark', last: 15000, errors: [-462, 429], exact: [399, 215, 231, 404] },
  { name: 'one-late-cue', last: 14000, errors: [0, 1000], exact: [500, 500, 0, 404] }
]

test('both files, every omission, one independent clock for each attainable result', t => {
  t.diagnostic('Omit one mark and refit the other three. Values are milliseconds.')
  t.diagnostic('File             Drop A    Drop 2    Drop 3    Drop B    Best')
  for (const example of examples) {
    const input = readFileSync(join(__dirname, '..', 'docs', example.name + '.srt'), 'utf8')
    const { cues } = readSrt(input)
    assert.deepEqual(cues.map(c => c.start), [2000, 8000, 9420, example.last])
    const minima = marks.map(omitted => {
      const remaining = marks.filter(mark => mark !== omitted)
      const error = smallestMiss(cues, remaining)
      if (error > 0) assert.equal(fits(cues, remaining, error - 1), false)
      verifyClock(cues, remaining, error)
      return error
    })
    assert.deepEqual(minima, example.exact)

    // Only now ask the application. Check all four triples as well as the combined claim.
    const appBounds = marks.map(omitted => bestClock(cues, marks.filter(mark => mark !== omitted)).cost)
    assert.deepEqual(appBounds, minima)
    const adjusted = calibrate(cues, pins).cues
    const result = analyzeTiming(cues, adjusted, pins, checks)
    assert.deepEqual(result.errors, example.errors)
    const full = smallestMiss(cues, marks)
    assert.equal(result.lowerBound, full)
    assert.equal(full, example.last === 14000 ? 500 : 404)
    assert.ok(!fits(cues, marks, full - 1))
    verifyClock(cues, marks, full)
    assert.equal(result.oneOut, Math.min(...minima))
    const expected = example.last === 14000 ? { mark: marks[2], floor: 404 } : undefined
    assert.deepEqual(result.recheck, expected)
    const row = minima.map(value => String(value).padStart(10)).join('')
    t.diagnostic(example.name.padEnd(13) + row + String(result.oneOut).padStart(8))
  }
})

async function exportBytes(ui, button = ui.save) {
  assert.equal(button.disabled, false)
  button.click()
  const download = ui.downloads.at(-1)
  return Buffer.from(await download.blob.arrayBuffer())
}

test('the report changes while each regular SRT retains the same bytes and all four cues', async t => {
  const ui = studio('?four')
  ui.ready()
  for (const [index, example] of examples.entries()) {
    ui.variant.checked = index === 1
    ui.variant.onchange()
    const before = await exportBytes(ui)
    const copy = await exportBytes(ui, ui.balance)
    const peak = ui.reading.textContent
    ui.rows.children[2].click()
    ui.skip.checked = true
    ui.skip.onchange()
    const after = await exportBytes(ui)
    assert.deepEqual(after, before)
    const lines = after.toString('utf8').split(/\r?\n/)
    assert.equal(lines.filter(line => line.includes('-->')).length, 4)
    assert.ok(lines.includes('[Second note]'))
    if (index === 0) {
      assert.notDeepEqual(await exportBytes(ui, ui.balance), copy)
    } else {
      assert.match(lines[lines.indexOf('[Second note]') - 1], /^00:00:09,420 -->/)
      assert.equal(ui.balance.hidden, true)
      assert.equal(ui.balance.disabled, true)
    }
    assert.match(ui.reading.textContent, index ? /^On time$/ : /Worst #2 · 462 ms early/)
    t.diagnostic(example.name + '   ' + peak + ' -> ' + ui.reading.textContent)
    t.diagnostic('Export SRT   ' + before.length + ' identical bytes   4 captions')
    ui.skip.checked = false
    ui.skip.onchange()
  }
})

test('switch back while cue three is excluded, then restore the full four-mark claim', () => {
  const ui = studio('?four')
  ui.ready()
  assert.match(ui.reading.textContent, /≥215 ms/)
  ui.variant.checked = true
  ui.variant.onchange()
  assert.match(ui.reading.textContent, /1000 ms late/)
  ui.rows.children[2].click()
  ui.skip.checked = true
  ui.skip.onchange()
  assert.equal(ui.reading.textContent, 'On time')
  ui.variant.checked = false
  ui.variant.onchange()
  assert.match(ui.reading.textContent, /462 ms early/)
  assert.match(ui.reading.textContent, /≥231 ms/)
  assert.doesNotMatch(ui.reading.textContent, /≥215 ms/)
  ui.skip.checked = false
  ui.skip.onchange()
  assert.match(ui.reading.textContent, /≥215 ms/)
})

test('a single common speed at two touching open endpoints is infeasible', () => {
  // The first pair requires speed < 1. The second requires speed > 1.
  const cues = [0, 10, 20].map(start => ({ start }))
  const observations = [[0, 0], [1, 9], [2, 20]]
  assert.equal(fits(cues, observations, 0), false)
  assert.equal(fits(cues, observations, 1), true)
})

// Keep the figures a reader sees in the guide tied to the independently checked cases above.
test('the guide prints every omission in the same order as the calculation', () => {
  const guide = readFileSync(join(__dirname, '..', 'docs', 'experiments.md'), 'utf8')
  const rows = guide.split(/\r?\n/)
  const heading = rows.indexOf('| Minimum worst error | Omit A | Omit 2 | Omit 3 | Omit B | Best |')
  assert.ok(heading >= 0)
  for (const [index, { exact }] of examples.entries()) {
    const label = index === 0 ? 'First SRT' : 'Second SRT'
    const entries = exact.map(value => value + ' ms')
    const best = '**' + Math.min(...exact) + ' ms**'
    const row = rows[heading + 2 + index] // Skip the heading and the Markdown alignment row.
    assert.equal(row, '| ' + [label, ...entries, best].join(' | ') + ' |')
  }
})

// Keep the sounds fixed. Move only the last subtitle. The largest symptom now points at the wrong row.
test('cue 3 misses by 494 ms, yet pin B is the only single observation worth replaying first', t => {
  const cues = [2000, 8000, 8420, 15000].map(start => ({ start, end: start + 420 }))
  const minima = marks.map(omitted => {
    const rest = marks.filter(mark => mark !== omitted)
    const minimum = smallestMiss(cues, rest)
    verifyClock(cues, rest, minimum)
    return minimum
  })
  assert.deepEqual(minima, [30, 247, 231, 0])

  const adjusted = calibrate(cues, pins).cues
  const report = analyzeTiming(cues, adjusted, pins, checks)
  assert.deepEqual(adjusted.map(cue => cue.start), [2000, 7538, 7926, 14000])
  assert.deepEqual(report.errors, [-462, -494])
  assert.equal(report.worstAt, 1)
  assert.equal(report.witness, marks[2])
  assert.equal(report.lowerBound, 247)
  assert.equal(report.oneOut, 0)
  assert.deepEqual(report.recheck, { mark: pins[1], floor: 30 })
  t.diagnostic('Late end       ' + minima.map(v => String(v).padStart(8)).join('') + ' ms   Recheck #4')
})

test('replaying pin B leaves every byte unchanged and switching the last subtitle fixes both checks', async t => {
  const ui = studio('?pin')
  ui.ready()
  assert.match(ui.reading.textContent, /Worst #3 · 494 ms early/)
  assert.match(ui.reading.textContent, /≥247 ms/)
  assert.match(ui.listen.textContent, /Recheck #4 \(Pin B\).*≥30 ms/)
  const regular = await exportBytes(ui)
  const copy = await exportBytes(ui, ui.balance)
  const pins = [ui.a.textContent, ui.b.textContent]
  ui.rows.children[2].click()
  ui.replay.click()
  assert.match(ui.replay.textContent, /08.420/)
  assert.equal(ui.player.currentTime, 7.42)
  ui.jump.click()
  assert.equal(ui.player.currentTime, 7.926)
  ui.listen.click()
  assert.equal(ui.player.currentTime, 14)
  assert.equal(ui.player.paused, true)
  assert.equal(ui.rows.children[3].attributes['aria-pressed'], 'true')
  assert.equal(ui.check.disabled, true)
  assert.deepEqual([ui.a.textContent, ui.b.textContent], pins)
  assert.deepEqual(await exportBytes(ui), regular)
  assert.deepEqual(await exportBytes(ui, ui.balance), copy)
  ui.variant.checked = true
  ui.variant.onchange()
  assert.equal(ui.reading.textContent, 'On time')
  assert.equal(ui.listen.hidden, true)
  assert.equal(ui.reading.textContent.includes('≥'), false)
  assert.equal(ui.balance.hidden, true)
  assert.deepEqual(ui.track.cues.map(cue => cue.startTime), [2, 8, 8.42, 14])
  t.diagnostic('Recheck #4   Paused at 14 s   Both downloads unchanged   Switch SRT   0 ms')
})

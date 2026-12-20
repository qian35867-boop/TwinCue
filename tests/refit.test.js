const { test } = require('node:test')
const assert = require('node:assert/strict')
const { readFileSync } = require('node:fs')
const { join } = require('node:path')
const { readSrt, calibrate, analyzeTiming, serialize, stamp } = require('../sync')
const { fits } = require('./test_speed_window')

function examine(cues, times, a = 0, b = 1) {
  const marks = times.map((t, i) => [i, t])
  const pins = [marks[a], marks[b]]
  const checks = marks.filter(mark => !pins.includes(mark))
  const original = calibrate(cues, pins).cues
  return { original, marks, report: analyzeTiming(cues, original, pins, checks) }
}

const triple = [0, 100, 200].map(start => ({ start, end: start + 50 }))

test('the three bells give independent peaks of 20, 10 and 5 ms in the three files', () => {
  const raw = readFileSync(join(__dirname, '..', 'docs', 'drift.srt'), 'utf8')
  const { lines, cues } = readSrt(raw)
  const sounds = [2000, 8000, 14000]
  const { original, report, marks } = examine(cues, sounds)
  const outputs = [
    [serialize(lines, original), [2000, 8000, 13980], 20],
    [serialize(lines, original, report.copy.delta), [2010, 8010, 13990], 10],
    [serialize(lines, report.refit), [1995, 8005, 13995], 5]
  ]
  for (const [file, starts, peak] of outputs) {
    const reopened = readSrt(file)
    assert.deepEqual(reopened.cues.map(c => c.start), starts)
    assert.equal(Math.max(...starts.map((ms, i) => Math.abs(ms - sounds[i]))), peak)
  }
  assert.ok(!fits(cues, marks, 4))
  assert.equal(serialize(lines, original), raw)
})

test('changing speed in either direction can beat every shift at the pinned speed', () => {
  const raw = triple.map(({ start, end }, i) => stamp(start) + ' --> ' + stamp(end) + '\r\ncue ' + i).join('\r\n\r\n')
  const { lines, cues } = readSrt(raw)
  for (const [final, starts, ends] of [
    [320, [95, 205, 315], [150, 260, 370]],
    [280, [105, 195, 285], [150, 240, 330]]
  ]) {
    for (const [a, b] of [[0, 1], [1, 0]]) {
      const { report, original, marks } = examine(cues, [100, 200, final], a, b)
      assert.equal(report.copy.max, 10)
      assert.equal(report.lowerBound, 5)
      assert.equal(fits(cues, marks, 4), false)
      assert.equal(fits(cues, marks, 5), true)
      const output = serialize(lines, report.refit)
      const reopened = readSrt(output).cues
      assert.deepEqual(reopened.map(c => c.start), starts)
      assert.deepEqual(reopened.map(c => c.end), ends)
      assert.deepEqual(reopened.map(c => c.text), cues.map(c => c.text))
      assert.deepEqual(original.map(c => c.start), [100, 200, 300])
      assert.equal(serialize(lines, cues), raw)
    }
  }
})

test('the four-mark example reaches 404 ms even though the best integer shift costs 446 ms', () => {
  const { lines, cues } = readSrt(readFileSync(join(__dirname, '..', 'docs', 'one-bad-mark.srt'), 'utf8'))
  const targets = [2000, 8000, 8420, 14000]
  const { report, original, marks } = examine(cues, targets, 0, 3)
  const saved = readSrt(serialize(lines, report.refit)).cues
  assert.deepEqual(saved.map(c => c.start), [2404, 7596, 8824, 13652])
  assert.deepEqual(saved.map(c => c.start).map((t, i) => t - targets[i]), [404, -404, 404, -348])
  assert.equal(report.lowerBound, 404)
  assert.equal(report.copy.max, 446)
  assert.deepEqual(original.map(c => c.start), [2000, 7538, 8849, 14000])
  assert.equal(fits(cues, marks, 403), false)
  assert.equal(fits(cues, marks, 404), true)
})

test('center the edge exactly before rounding once, even a quarter millisecond below zero', () => {
  // At 321 ms the edge runs through 210.5 where the middle sound is 200.
  // An integer shift of -5 would round 205.5 to 206. The exact offset is -5.25.
  for (const [sound, error, starts, ends] of [
    [321, 5, [95, 205, 316], [150, 261, 371]],
    [279, 5, [105, 195, 284], [150, 240, 329]],
    [301, 0, [100, 200, 301], [150, 251, 351]]
  ]) {
    const { report, marks } = examine(triple, [100, 200, sound])
    assert.equal(report.lowerBound, error)
    assert.deepEqual(report.refit.map(c => c.start), starts)
    assert.deepEqual(report.refit.map(c => c.end), ends)
    assert.ok(fits(triple, marks, error))
    if (error) assert.ok(!fits(triple, marks, error - 1))
  }
  const { report } = examine(triple, [5, 105, 226])
  assert.equal(report.lowerBound, 5)
  assert.equal(report.refit, undefined, 'an exact negative start cannot be rounded into the file')
})

test('omit a refit when even one unmarked cue would leave the format or lose its duration', () => {
  for (const [extra, final] of [
    [{ start: 359999800, end: 359999850 }, 320],
    [{ start: 5, end: 6 }, 280]
  ]) {
    const { report } = examine([...triple, extra], [100, 200, final])
    assert.equal(report.lowerBound, 5)
    assert.equal(report.copy.max, 10)
    assert.equal(report.refit, undefined)
  }
  // A uniformly shifted track is legal here, but the best unconstrained line starts before zero.
  const { report } = examine(triple, [3, 103, 223])
  assert.equal(report.lowerBound, 5)
  assert.equal(report.refit, undefined)
})

test('no redundant export for a tie, missing pair or a perfectly aligned track', () => {
  const four = [...triple, { start: 300, end: 350 }]
  const clean = examine(four, [100, 200, 300, 400]).report
  assert.equal(clean.oneOut, 0)
  assert.equal(clean.refit, undefined)
  const tie = examine(triple, [100, 195, 300], 0, 2).report
  assert.equal(tie.lowerBound, tie.copy.max)
  assert.equal(tie.refit, undefined)
  assert.equal(analyzeTiming(triple, null, [], [[2, 320]]).refit, undefined)
})

test('every offered refit reaches the exact mark bound and saves a complete valid SRT', () => {
  // Independent all-pairs feasibility checks cover every accepted export, not just the three supporting marks.
  let seed = 928, offered = 0
  function random(n) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed % n
  }
  for (let trial = 0; trial < 500; trial++) {
    const step = trial % 2 ? 300 : 30000000
    const starts = Array.from({ length: 4 + random(5) }, (_, i) => (i + 1) * step + random(50))
    const raw = starts.map((t, i) => stamp(t) + ' --> ' + stamp(t + 50) + '\nrow ' + i).join('\n\n')
    const { cues, lines } = readSrt(raw)
    const events = starts.map((t, i) => t + 5000 + random(61) + i * i * 4)
    const { report, marks } = examine(cues, events)
    if (!report.refit) continue
    offered++
    const downloaded = readSrt(serialize(lines, report.refit)).cues
    assert.equal(downloaded.length, cues.length)
    assert.deepEqual(downloaded.map(c => c.text), cues.map(c => c.text))
    const peak = Math.max(...marks.map(([i, ms]) => Math.abs(downloaded[i].start - ms)))
    assert.equal(peak, report.lowerBound)
    assert.ok(peak < Math.max(...report.errors.map(Math.abs)))
    if (report.copy) assert.ok(peak < report.copy.max)
    assert.ok(fits(cues, marks, peak))
    if (peak) assert.equal(fits(cues, marks, peak - 1), false)
  }
  assert.ok(offered > 150, 'exercise many short and long exports')
})

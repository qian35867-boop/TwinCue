// The 50 ms allowance is a user hypothesis on ALL marks, including both pins.
// These tests change the measured inputs themselves and recompute the bound from scratch.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { minimumMiss, analyzeTiming, calibrate } = require('../sync')
const { studio } = require('./test_fixture')

const cut = [3000, 11000, 18000].map(start => ({ start, end: start + 2100 }))
const sounds = [[0, 2000], [1, 8000], [2, 14000]]

test('the cut retains 150 ms even in the most favorable of 1,030,301 integer tap combinations', () => {
  const baseline = minimumMiss(cut, ...sounds)
  const marks = structuredClone(sounds)
  let smallest = Infinity, largest = 0, count = 0
  for (let x = 1950; x <= 2050; x++) {
    marks[0][1] = x
    for (let y = 7950; y <= 8050; y++) {
      marks[1][1] = y
      for (let z = 13950; z <= 14050; z++) {
        marks[2][1] = z
        const bound = minimumMiss(cut, ...marks)
        smallest = Math.min(smallest, bound)
        largest = Math.max(largest, bound)
        count++
      }
    }
  }
  assert.equal(count, 101 ** 3)
  assert.equal(baseline, 200)
  assert.deepEqual([smallest, largest], [150, 250])
})

test('inside and outside checks tolerate either sign of tap error even near the 100-hour boundary', () => {
  // Independent of cue order and of which two points are the pins.
  for (const last of [18000, 359999900]) {
    for (const interior of [3001, 8420, last - 1]) {
      const cues = [3000, interior, last].map(start => ({ start }))
      for (const y of [2001, 8000, 13999, 350000000]) {
        const observed = [[0, 2000], [1, y], [2, 14000]]
        const floor = minimumMiss(cues, ...observed) - 50
        for (let mask = 0; mask < 8; mask++) {
          const trueTimes = observed.map(([i, time]) => [i, time + (mask & (1 << i) ? 50 : -50)])
          assert.ok(minimumMiss(cues, ...trueTimes) >= floor)
        }
      }
    }
  }
})

function shiftFive(button) {
  for (let i = 0; i < 5; i++) button.onclick({ shiftKey: true, currentTarget: button })
}

test('the actual manual controls reproduce the experiment in both editions without treating a nudge as a mark', () => {
  const ui = studio()
  ui.ready()
  ui.first.click()
  ui.last.click()
  ui.middle.click()
  ui.cut.checked = true
  ui.cut.onchange()
  assert.match(ui.limit.textContent, /≥200 ms.*\n.*±50 ms.*≥150 ms/)
  ui.first.click()
  shiftFive(ui.back)
  assert.equal(ui.clock.textContent, '00:00:01.950')
  ui.a.click()
  ui.last.click()
  shiftFive(ui.back)
  assert.equal(ui.clock.textContent, '00:00:13.950')
  ui.b.click()
  ui.middle.click()
  const prior = ui.reading.textContent
  shiftFive(ui.ahead)
  assert.equal(ui.clock.textContent, '00:00:08.050')
  assert.equal(ui.reading.textContent, prior)
  ui.check.click()
  assert.match(ui.reading.textContent, /300 ms late$/)
  assert.match(ui.limit.textContent, /≥150 ms.*\n.*±50 ms.*≥100 ms/)
  ui.cut.checked = false
  ui.cut.onchange()
  assert.match(ui.reading.textContent, /100 ms early$/)
  assert.match(ui.limit.textContent, /≥50 ms/)
  assert.doesNotMatch(ui.limit.textContent, /±50 ms|≥0 ms/)
  ui.demo.click()
  ui.ready()
  assert.equal(ui.limit.hidden, true)
})

test('slipping a single mark beyond the stated tolerance can invalidate the 150 ms guarantee', () => {
  const outside = [[0, 1950], [1, 8100], [2, 13950]]
  assert.equal(minimumMiss(cut, ...outside), 125)
  const predicted = [2000, 8400, 14000].map(start => ({ start, end: start + 1680 }))
  const report = analyzeTiming(cut, predicted, [sounds[0], sounds[2]], [sounds[1]])
  assert.equal(report.lowerBound, 200)
  assert.equal(report.copy.max, 200)
  assert.equal(report.copy.delta, -200)
})

test('opposite, equal nudges leave the demo compromise unchanged, independent nudges need not', () => {
  const originalPins = [sounds[0], sounds[2]]
  const baseline = calibrate(cut, originalPins).cues.map(({ start, end }) => [start - 200, end - 200])
  const shiftedTimes = (movePins, moveMiddle) => {
    const pins = originalPins.map(([i, t]) => [i, t + movePins])
    const file = calibrate(cut, pins).cues
    const report = analyzeTiming(cut, file, pins, [[1, 8000 + moveMiddle]])
    assert.equal(report.copy.max, report.lowerBound)
    return file.map(({ start, end }) => [start + report.copy.delta, end + report.copy.delta])
  }
  for (let ms = -50; ms <= 50; ms++) assert.deepEqual(shiftedTimes(-ms, ms), baseline)
  assert.notDeepEqual(shiftedTimes(0, 50), baseline)
})

// Cross-check the hull algorithm against a different question. For each integer error E, is there
// any positive speed whose offset intervals intersect? This search never builds a convex hull.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { calibrate, analyzeTiming, bestClock } = require('../sync')
const { fits } = require('./test_speed_window')

// The identity map is an attainable upper bound. A miss of -1 ms is impossible by definition.
function exactError(cues, marks) {
  let low = -1
  let high = Math.max(...marks.map(([i, t]) => Math.abs(cues[i].start - t)))
  while (high - low > 1) {
    const mid = Math.floor((high + low) / 2)
    if (fits(cues, marks, mid)) high = mid
    else low = mid
  }
  return high
}

function independent(cues, marks) {
  const full = exactError(cues, marks)
  const costs = marks.map(drop => exactError(cues, marks.filter(m => m !== drop)))
  const [best, second] = costs.toSorted((a, b) => a - b)
  const recheck = best <= 1 && second >= 2 ? { mark: marks[costs.indexOf(best)], floor: second } : undefined
  return { full, best, second, costs, recheck }
}

function verify(cues, marks, pins, reference) {
  const checks = marks.filter(m => !pins.includes(m))
  const fit = calibrate(cues, pins).cues
  const result = analyzeTiming(cues, fit, pins, checks)
  assert.equal(result.lowerBound, reference.full)
  assert.equal(result.oneOut ?? 0, reference.best)
  assert.deepEqual(result.recheck, reference.recheck)
  if (reference.full) {
    assert.ok(checks.includes(result.witness))
    const [index, sound] = result.witness
    assert.notEqual(fit[index].start, sound)
  } else {
    assert.equal(result.witness, null)
  }

  // Check the optional copy against the actual shifted starts, pins included.
  const copy = result.copy
  if (copy) {
    const errors = marks.map(([i, t]) => fit[i].start - t)
    const worst = shift => Math.max(...errors.map(e => Math.abs(e + shift)))
    assert.equal(copy.max, worst(copy.delta))
    const legal = delta => fit.every(c => c.start + delta >= 0 && c.end + delta < 360000000)
    assert.ok(legal(copy.delta))
    for (const neighbor of [copy.delta - 1, copy.delta + 1]) {
      if (legal(neighbor)) assert.ok(copy.max <= worst(neighbor))
    }
    assert.equal(copy.worsened, errors.filter(e => Math.abs(e + copy.delta) > Math.abs(e)).length)
    assert.ok(copy.max >= reference.full)
  }
  return result
}

test('two internal pins and the outermost line both miss the decisive edge', () => {
  const cues = [0, 1, 2, 3, 4].map(start => ({ start, end: start + 1 }))
  const marks = [44, 50, 56, 74, 80].map((t, i) => [i, t])
  const reference = independent(cues, marks)
  assert.deepEqual(reference.costs, [3, 4, 2, 3, 4])
  assert.equal(reference.full, 4)
  const triple = (...ids) => bestClock(cues, ids.map(i => marks[i])).cost
  assert.equal(Math.max(triple(0, 1, 3), triple(1, 2, 3), triple(1, 3, 4)), 3)
  assert.equal(Math.max(triple(0, 1, 4), triple(0, 2, 4), triple(0, 3, 4)), 3)
  assert.equal(triple(0, 2, 3), 4)
  for (const a of marks) {
    for (const b of marks) {
      if (a === b) continue
      verify(cues, marks, [a, b], reference)
    }
  }
})

test('every ordered pin pair on five to seven marks agrees with the independent interval search', t => {
  let seed = 41227
  function random(n) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return Math.floor(seed * n / 2 ** 32)
  }
  let pairs = 0, copies = 0, suggestions = 0, internal = 0
  for (const n of [5, 6, 7]) {
    for (let trial = 0; trial < 60; trial++) {
      const bad = random(n)
      const cues = Array.from({ length: n }, (_, i) => {
        // Give extrapolated pins enough room to keep even the first cue and any shifted copy positive.
        const start = 10000 + 2000 * i + random(100)
        return { start, end: start + 240 }
      })
      const marks = cues.map(({ start }, i) => {
        const noise = [random(501) - 250, random(5) - 2, i === bad ? 410 : random(2), 0][trial % 4]
        return [i, start + 500 + noise]
      })
      const reference = independent(cues, marks)
      for (const a of marks) {
        for (const b of marks) {
          if (a === b) continue
          const sequence = a[0] < b[0] ? marks : marks.toReversed()
          const result = verify(cues, sequence, [a, b], reference)
          if (a[0] > 0 && b[0] > 0 && a[0] < n - 1 && b[0] < n - 1) internal++
          if (result.copy) copies++
          if (result.recheck) suggestions++
          pairs++
        }
      }
    }
  }
  assert.equal(pairs, 5520)
  assert.equal(internal, 2280)
  assert.ok(copies && suggestions)
  t.diagnostic(JSON.stringify({ pairs, internal, copies, suggestions }))
})

test('an interior hull corner remains decisive near the last millisecond of a two-digit SRT clock', () => {
  const starts = [0, 990001, 110000000, 239999997, 359000000, 359999995]
  const cues = starts.map(start => ({ start, end: start + 1 }))
  const pins = [0, starts.length - 1]
  for (const sounds of [
    [0, 990000, 109999998, 239999999, 358999999, 359999995],
    [0, 170000000, 500, 195000000, 760, 359999995],
    [0, 200000000, 200000000, 200000000, 200000000, 359999995]
  ]) {
    const marks = sounds.map((t, i) => [i, t])
    const expected = independent(cues, marks)
    verify(cues, marks, pins.map(i => marks[i]), expected)
    assert.equal(bestClock(cues, marks.toReversed()).cost, expected.full)
  }
})

test('the scalar solver accepts repeated starts, including a fully vertical hull', t => {
  // The UI keeps one observation per start. Direct callers can pass several sounds for that start.
  // Enumerate 4,096 sets with duplicates on the left, right, inside and across the entire track.
  let cases = 0
  for (const starts of [[8, 8, 8, 8, 8], [2, 2, 2, 5, 8], [2, 5, 8, 8, 8], [2, 5, 5, 5, 8]]) {
    const cues = starts.map(start => ({ start }))
    for (let sample = 0; sample < 4 ** starts.length; sample++) {
      const marks = cues.map((_, i) => [i, 3 * (Math.floor(sample / 4 ** i) % 4)])
      const expected = exactError(cues, marks)
      assert.equal(bestClock(cues, marks).cost, expected)
      assert.equal(bestClock(cues, marks.toReversed()).cost, expected)
      cases++
    }
  }
  assert.equal(cases, 4096)
  t.diagnostic(cases + ' repeated-start sets in both input orders')
})

// Shared test helper for the two-file proof and the randomized omission tests.
// No code from the player or its timing model.
// All times are milliseconds. A rate is a rational [numerator, positive denominator].
// The bounds are open. Cross-multiply so even the last millisecond of a long file is exact.
const assert = require('node:assert/strict')

function less([a, b], [c, d]) {
  return a * d < c * b
}

// A mark at sound t is within E after rounding if the unrounded prediction lies in
// [t - E - 1/2, t + E + 1/2). At a given speed each mark therefore allows an interval
// of offsets. A common offset exists precisely when all these intervals overlap pairwise.
//
// For two marks with subtitle gap dx and sound gap dt, this requires
//     dt - (2E + 1) < speed * dx < dt + (2E + 1).
// Intersect these open intervals with speed > 0. File boundaries are checked separately.
function speedWindow(cues, marks, error) {
  assert.ok(Number.isSafeInteger(error) && error >= 0)
  const events = marks.map(([index, sound]) => ({ start: cues[index].start, sound }))
  events.sort((a, b) => a.start - b.start)

  const radius = 2n * BigInt(error) + 1n
  let lower = [0n, 1n]
  let upper = null

  for (let j = 1; j < events.length; j++) {
    const later = events[j]
    for (let i = 0; i < j; i++) {
      const earlier = events[i]
      const dx = BigInt(later.start - earlier.start)
      const dt = BigInt(later.sound - earlier.sound)
      // At equal starts the predictions coincide regardless of speed. Only the sound gap matters.
      if (dx === 0n) {
        if (dt <= -radius || dt >= radius) return null
        continue
      }

      const left = [dt - radius, dx]
      const right = [dt + radius, dx]
      if (less(lower, left)) lower = left
      if (!upper || less(right, upper)) upper = right
      if (!less(lower, upper)) return null
    }
  }
  return { lower, upper }
}

function fits(cues, marks, error) {
  return speedWindow(cues, marks, error) !== null
}

module.exports = { fits, speedWindow }

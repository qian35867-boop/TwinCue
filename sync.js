// Preserve the SRT, map its clocks, then test the map against new observations.
// Times are integer milliseconds. All indices are zero-based.
// A cue points to its timing line in the original file. A mark points to a cue.
/**
 * @typedef {{start: number, end: number}} Span
 * @typedef {Span & {line: number, text: string}} Cue
 * @typedef {[cueIndex: number, soundMs: number]} Mark
 * @typedef {Array<Mark | null>} Pins  Slots A and B, either of which may be empty.
 */

// 1. SRT input and output
// Each input clock captures 1-2 hour digits, minutes, seconds and dot/comma milliseconds.
// Treat up to four X1/X2/Y1/Y2 fields as opaque metadata. Noncapturing groups keep the eight clock fields stable.
// For export, match only the validated clock pair. Keep the exact spaces and arrow captured between them.
const clockPart = /(\d{1,2}):([0-5]\d):([0-5]\d)[.,](\d{3})/.source, clockPair = /\S{11,12}(\s*-->\s*)\S{11,12}/
const timingLine = new RegExp(String.raw`^${clockPart}\s*-->\s*${clockPart}(?:\s+[XY][12]:\d+(?:\.\d+)?){0,4}$`)

// Split with a capture group to keep the original line separators, even for mixed CRLF and LF.
/**
 * @param {string} raw
 * @param {string} [name]
 */
function readSrt(raw, name) {
  /** @type {Cue[]} */
  const cues = [], lines = raw.split(/(\r\n?|\n)/), runOn = /^\s*\d+:\d+:\d+(?:[.,]\d+)?\s*(?:[-=]+>|[→⇒])\s*(?:\d+:|$)/
  // Even indices are content lines. Each nonempty block starts with an optional number, then the time range.
  for (let i = 0; i < lines.length; i += 2) if (lines[i].trim()) {
    if (/^\s*\d+\s*$/.test(lines[i])) i += 2

    // Keep the timing line for export. The two four-number groups are the start and end clocks.
    // Convert both in the same order, including hours beyond midnight.
    const line = i, where = `SRT line ${i / 2 + 1}`, pair = lines[i]?.trim().match(timingLine)?.slice(1).map(Number)
    if (!pair) throw Error(where + ' needs HH:MM:SS,mmm.')
    const [start, end] = [pair.slice(0, 4), pair.slice(4)].map(([h, m, s, ms]) => ((h * 60 + m) * 60 + s) * 1000 + ms)
    if (end <= start) throw Error(where + ' must end after it starts.')

    // A second timing line usually means two blocks ran together. Catch near misses too.
    // Look for a second clock or a dangling arrow. A clock and an arrow followed by words can be dialogue.
    // Advance over one preserved separator at a time. Leave i on the blank line or past the file.
    while (lines[i += 2]?.trim()) if (runOn.test(lines[i])) throw Error('Missing blank before line ' + (i / 2 + 1))
    if (i === line + 2) throw Error('Missing subtitle text after ' + where)
    if (cues.length >= 12000) throw Error('Use a track with at most 12,000 subtitles.')
    cues.push({ line, start, end, text: lines.slice(line + 2, i - 1).join('') })
  }
  if (!cues.length) throw Error('No subtitles found. Choose a UTF-8 SRT file.')
  // At the 33rd start the first cue by end time must already have finished.
  // Slide this test along the file. Equal edges only touch. A common increasing map preserves that.
  /** @param {'start' | 'end'} field */
  const sorted = field => cues.map(c => c[field]).sort((a, b) => a - b), ends = sorted('end')
  return { name, lines, cues, crowded: sorted('start').some((t, i) => i >= 32 && t < ends[i - 32]) }
}

// The SRT clock has two hour digits. Its first unrepresentable value is 100 hours.
/** @param {number} n */
const pad = (n, size = 2) => String(Math.floor(n)).padStart(size, '0'), MAX_SRT_MS = 360_000_000
/** @param {number} t */
const stamp = t => `${pad(t / 3600000)}:${pad(t / 60000 % 60)}:${pad(t / 1000 % 60)},${pad(t % 1000, 3)}`

// Optionally move every start and end by the same integer offset. Only the two clock fields change.
// The rest pattern makes a shallow copy, so repeated downloads always start from the untouched file.
/**
 * @param {string[]} lines
 * @param {Cue[]} cues
 * @param {number} [ms] Extra shift for the optional copy.
 */
function serialize([...copy], cues, ms = 0) {
  for (const c of cues) copy[c.line] = copy[c.line].replace(clockPair, stamp(c.start + ms) + '$1' + stamp(c.end + ms))
  return copy.join('')
}

// Pins and checks both store [cue index, heard ms]. Order them by original subtitle start.
/**
 * @param {{start: number}[]} cues
 * @param {Mark[]} marks
 */
const points = (cues, marks) => marks.map(([i, t]) => [cues[i].start, t]).sort(([a], [b]) => a - b)

// 2. Calibration
// Each point pairs a subtitle time s with its observed video time t.
// No pins means identity. With one pin, a second point 1 ms along both clocks gives a simple shift.
/**
 * @template {Span} T
 * @param {T[]} cues
 * @param {Pins} pins
 * @param {bigint} [bias] Optional vertical offset in units of 1 / (2 * (s1 - s0)) ms.
 * @returns {{cues: T[], shift: number, scale: number}} New cue times and a display summary.
 */
function calibrate(cues, pins, bias = 0n) {
  const [[s0, t0] = [0, 0], [s1, t1] = [s0 + 1, t0 + 1]] = points(cues, pins.filter(p => p != null))
  if (s1 === s0) throw Error('Pick two subtitles with different start times.')
  if (t1 <= t0) throw Error('The later subtitle must be pinned to a later moment.')

  // video time = t0 + ((subtitle time - s0) * videoSpan + bias) / subtitleSpan
  // Double both spans so half-gap refit biases share one exact denominator without intermediate rounding.
  // Keep one exact denominator. Products can exceed the safe integer range well before the 100-hour limit.
  const subtitleSpan = 2n * BigInt(s1 - s0), videoSpan = 2n * BigInt(t1 - t0)
  /** @param {number} time */
  const numerator = time => BigInt(t0) * subtitleSpan + BigInt(time - s0) * videoSpan + bias

  const adjusted = cues.map((cue, index) => {
    const label = 'Subtitle ' + (index + 1), exactStart = numerator(cue.start)
    // Reject even a fractional negative start before rounding. A positive scale keeps the end later.
    if (exactStart < 0n) throw Error(label + ' would start before zero.')
    const [start, end] = [exactStart, numerator(cue.end)].map(n => Number((n + subtitleSpan / 2n) / subtitleSpan))
    if (end >= MAX_SRT_MS) throw Error(label + ' would reach 100 hours.')
    if (start === end) throw Error(label + ' would be shorter than 1 ms after rounding.')
    return { ...cue, start, end }
  })

  // The floating-point shift and ratio are for display only.
  return { cues: adjusted, shift: t0 - s0 + Number(bias) / Number(subtitleSpan), scale: (t1 - t0) / (s1 - s0) }
}

// 3. Independent checks
// Measure how close a single forward clock can come to all the given starts.
/**
 * @param {{start:number}[]} src
 * @param {Mark[]} marks Measurements. The editor normally has only one active measurement per start.
 * @returns {{cost: number, via: Mark[], span: {a: Mark, c: Mark, side: bigint, num: bigint, den: bigint} | null}}
 */
function bestClock(src, marks) {
  // At a shared start both predictions must agree. Visit the later sound first so the reversal scan covers both.
  const list = marks.toSorted(([i, t], [j, u]) => src[i].start - src[j].start || u - t)
  const x = list.map(([i]) => BigInt(src[i].start)), y = list.map(([, t]) => BigInt(t))
  /** @param {number} a @param {number} b @param {number} c */
  const turn = (a, b, c) => (x[b] - x[a]) * (y[c] - y[a]) - (x[c] - x[a]) * (y[b] - y[a])
  /** @type {Mark[]} */
  let via = [], cost = 0, peak = list[0]
  /** @type {{a: Mark, c: Mark, side: bigint, num: bigint, den: bigint} | null} */
  let span = null

  // A forward clock never reverses two starts. A drop of D ms needs a correction of at least ceil(D / 2).
  // Keep both observations. If they win, only removing one of these two can reduce the bound.
  for (const m of list) if (m[1] >= peak[1]) peak = m
  else if (peak[1] - m[1] > 2 * cost) { cost = Math.ceil((peak[1] - m[1]) / 2); via = [peak, m] }

  // Build the lower and upper convex hulls in turn. Each stack holds indices in subtitle order.
  // Pop until we turn counterclockwise on the lower chain or clockwise on the upper, then push the new index.
  // When a middle point is collinear it can be dropped from the stack. We still check it against that edge.
  for (const side of [1n, -1n]) {
    /** @type {number[]} */
    const hull = []
    for (let i = 0; i < list.length; hull.push(i++))
      while (hull.length > 1 && side * turn(hull[hull.length - 2], hull[hull.length - 1], i) <= 0n) hull.pop()

    // Between adjacent hull vertices a and c, test each interior mark b exactly once on this side.
    // -side * turn is its nonnegative vertical distance from the edge times dx, the edge's horizontal span.
    // A rounded error of at most E is possible when the distance is strictly less than 2E + 1.
    // Integer division gives the smallest such E. See the experiments guide for the proof over all marks.
    // A vertical edge has dx = 0n. Its whole spread was already tested as a reversal. Skip division in that case.
    for (let j = 1; j < hull.length; j++) for (let b = hull[j - 1] + 1; b < hull[j]; b++) {
      const a = hull[j - 1], c = hull[j], dx = x[c] - x[a], gap = -side * turn(a, b, c)
      const miss = dx > 0n ? Number((dx + gap) / (2n * dx)) : 0
      if (miss > cost) { cost = miss; via = [list[b], list[c], list[a]] }
      // Track the widest continuous hull gap so ties in rounded cost still pick the Chebyshev-optimal edge.
      if (dx > 0n && gap > 0n && (!span || gap * span.den > span.num * dx))
        span = { a: list[a], c: list[c], side, num: gap, den: dx }
    }
  }
  return { cost, via, span }
}

// Scalar convenience for comparing a handful of independent observations, including the README examples.
/** @param {{start:number}[]} cues @param {...Mark} marks */
function minimumMiss(cues, ...marks) { return bestClock(cues, marks).cost }

/**
 * @template {Span} [T=Span]
 * @typedef {object} TimingReport
 * @property {number[]} errors Signed errors in check order. A positive error means a late subtitle.
 * @property {number} worstAt Index into the checks, or -1 if empty.
 * @property {number | null} lowerBound Null if there is no valid pair of pins.
 * @property {Mark | null} witness Check supporting the strongest positive bound.
 * @property {number} [oneOut] Guaranteed error after any single omission, when tested.
 * @property {{mark: Mark, floor: number}} [recheck] Omit this mark for ≤1 ms. Every alternative costs ≥2 ms.
 * @property {{delta: number, max: number, worsened: number} | null} copy Optional shift at this speed.
 * @property {T[]} [refit] Full refitted cues when a multi-point speed change strictly beats fit and copy.
 */

/**
 * @template {Span} T
 * @param {T[]} src Original times.
 * @param {Span[] | null} fit Result of calibration, if available.
 * @param {Pins} pins
 * @param {Mark[]} checks Newest first, with distinct subtitle starts excluding the two pinned starts.
 * @returns {TimingReport<T>}
 */
function analyzeTiming(src, fit, [a, b], checks) {
  // At the current settings, late captions have positive errors. Ignore the sign when ranking misses.
  const track = fit || src, errors = checks.map(([i, t]) => track[i].start - t), misses = errors.map(Math.abs)

  // Pins contribute zero. Fold long tracks instead of passing thousands of arguments to Math.min and Math.max.
  const [low, high] = errors.reduce(([lo, hi], e) => [Math.min(lo, e), Math.max(hi, e)], [0, 0])

  // Compare needs a genuine miss. Skip either pin and any check that is already on time.
  const all = fit && a && b ? [...checks, a, b] : []
  const { cost, via, span } = bestClock(src, all)
  const worst = Math.max(-low, high), worstAt = misses.indexOf(worst)
  const witness = via.find(([i, t]) => track[i].start !== t) || null
  /** @type {TimingReport<T>} */
  const report = { errors, worstAt, lowerBound: all.length ? cost : null, witness, copy: null }

  // A winning pair or triple proves cost on its own. Removing a mark outside it leaves the optimum unchanged.
  // Removing a member cannot raise the optimum. Thus these two or three trials also give the two best costs.
  // Recheck needs a unique choice within 1 ms. Deliberately leave a 1 ms tie undecided.
  /** @param {Mark} mark */
  const omit = mark => ({ mark, cost: bestClock(src, all.filter(m => m !== mark)).cost })
  const [pick, next] = checks.length > 1 ? via.map(omit).sort((x, y) => x.cost - y.cost) : []
  if (all.length && checks.length > 1) report.oneOut = pick ? pick.cost : 0
  if (pick && pick.cost <= 1 && next.cost > 1) report.recheck = { mark: pick.mark, floor: next.cost }

  // Center the extremes, breaking half-millisecond ties toward the smaller shift.
  const delta = -Math.trunc((high + low) / 2), losses = errors.filter((e, i) => Math.abs(e + delta) > misses[i])
  // A shift preserves duration. Check the file boundaries even for cues with no mark.
  // A nonzero shift always makes both pins worse, in addition to the checks above.
  if (delta && all.length && !track.some(c => c.start < -delta || c.end >= MAX_SRT_MS - delta))
    report.copy = { delta, max: Math.ceil((high - low) / 2), worsened: losses.length + 2 }

  // Offset the winning hull edge by half its exact vertical gap, rounding once over the full track.
  // Expose refit only when calibration is legal, every mark stays within cost, and it beats fit and copy.
  if (via.length !== 2 && span && cost < (report.copy ? report.copy.max : worst)) try {
    const cues = calibrate(src, [span.a, span.c], span.side * span.num).cues
    if (all.every(([i, t]) => Math.abs(cues[i].start - t) <= cost)) report.refit = cues
  } catch {
    // Skip candidates with a non-increasing hull edge, out-of-range times, or a cue rounded below 1 ms.
  }

  return report
}

// Classic scripts share these names in the browser. Node tests use the same functions via CommonJS.
if (typeof module === 'object') module.exports = {pad, readSrt, calibrate, minimumMiss, analyzeTiming, stamp, serialize}

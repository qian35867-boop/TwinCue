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
// Each input clock captures hours, minutes, seconds and milliseconds.
// Treat up to four X1/X2/Y1/Y2 fields as opaque metadata. Noncapturing groups keep the eight clock fields stable.
// For export, match only the validated clock pair. Keep the exact spaces and arrow captured between them.
const clockPart = /(\d\d):([0-5]\d):([0-5]\d),(\d{3})/.source, clockPair = /\S{12}(\s*-->\s*)\S{12}/
const timingLine = new RegExp(String.raw`^${clockPart}\s*-->\s*${clockPart}(?:\s+[XY][12]:\d+(?:\.\d+)?){0,4}$`)

// Split with a capture group to keep the original line separators, even for mixed CRLF and LF.
/**
 * @param {string} raw
 * @param {string} [name]
 */
function readSrt(raw, name) {
  /** @type {Cue[]} */
  const cues = [], lines = raw.split(/(\r\n?|\n)/), runOn = /^\s*\d+:\d+:\d+(?:[.,]\d+)?\s*(?:-+>|→)\s*(?:\d+:|$)/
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
 * @returns {{cues: T[], shift: number, scale: number}} New cue times and a display summary.
 */
function calibrate(cues, pins) {
  const [[s0, t0] = [0, 0], [s1, t1] = [s0 + 1, t0 + 1]] = points(cues, pins.filter(p => p != null))
  if (s1 === s0) throw Error('Pick two subtitles with different start times.')
  if (t1 <= t0) throw Error('The later subtitle must be pinned to a later moment.')

  // video time = t0 + (subtitle time - s0) * videoSpan / subtitleSpan
  // Keep one exact denominator. Products can exceed the safe integer range well before the 100-hour limit.
  const subtitleSpan = BigInt(s1 - s0), videoSpan = BigInt(t1 - t0)
  /** @param {number} time */
  const numerator = time => BigInt(t0) * subtitleSpan + BigInt(time - s0) * videoSpan
  /** @param {bigint} value */
  const rounded = value => Number((value + subtitleSpan / 2n) / subtitleSpan)

  const adjusted = cues.map((cue, index) => {
    const label = 'Subtitle ' + (index + 1), exactStart = numerator(cue.start)
    // Reject even a fractional negative start before rounding. A positive scale keeps the end later.
    if (exactStart < 0n) throw Error(label + ' would start before zero.')
    const start = rounded(exactStart), end = rounded(numerator(cue.end))
    if (end >= MAX_SRT_MS) throw Error(label + ' would reach 100 hours.')
    if (start === end) throw Error(label + ' would be shorter than 1 ms after rounding.')
    return { ...cue, start, end }
  })

  // The floating-point ratio is for display only.
  return { cues: adjusted, shift: t0 - s0, scale: (t1 - t0) / (s1 - s0) }
}

// 3. Independent checks
// Sort the two pins and an independent check by subtitle time. The check can lie outside the pins.
// An affine clock maps the middle start to the same fraction of the outer sounds' time span.
// Its miss from that chord is at most twice the worst error before rounding.
// A forward clock also preserves order after rounding. A backward jump of R ms costs at least ceil(R / 2).
// The experiments guide derives the integer bound below for nearest-millisecond rounding.
/**
 * @param {{start: number}[]} cues
 * @param {...Mark} marks Three observations spanning at least two distinct starts. Endpoints may repeat.
 * @returns {number} A lower bound on the largest error, in milliseconds.
 */
function minimumMiss(cues, ...marks) {
  const [[a, x], [b, y], [c, z]] = points(cues, marks), reversal = Math.max(x - y, y - z, x - z)
  const span = BigInt(c - a), gap = BigInt(b - a) * BigInt(z - x) - span * BigInt(y - x)
  return Math.max(Math.ceil(reversal / 2), Number(((gap < 0n ? -gap : gap) + span) / (2n * span)))
}

/**
 * @typedef {object} TimingReport
 * @property {number[]} errors Signed errors in check order. A positive error means a late subtitle.
 * @property {number} worstAt Index into the checks, or -1 if empty.
 * @property {number | null} lowerBound Null if there is no valid pair of pins.
 * @property {Mark | null} witness Check supporting the strongest positive bound.
 * @property {number} [oneOut] Guaranteed error after any single omission, when tested.
 * @property {{mark: Mark, floor: number}} [recheck] Omit this mark for ≤1 ms. Every alternative costs ≥2 ms.
 * @property {{delta: number, max: number, worsened: number} | null} copy Optional shift at this speed.
 */

/**
 * @param {Span[]} src Original times.
 * @param {Span[] | null} fit Result of calibration, if available.
 * @param {Pins} pins
 * @param {Mark[]} checks Newest first, with distinct subtitle starts excluding the two pinned starts.
 * @returns {TimingReport}
 */
function analyzeTiming(src, fit, [a, b], checks) {
  // At the current settings, late captions have positive errors. Ignore the sign when ranking misses.
  const track = fit || src, errors = checks.map(([i, t]) => track[i].start - t), misses = errors.map(Math.abs)

  // Pins contribute zero. Fold long tracks instead of passing thousands of arguments to Math.min and Math.max.
  const [low, high] = errors.reduce(([lo, hi], e) => [Math.min(lo, e), Math.max(hi, e)], [0, 0])

  // A short distance between pins can hide a cut several minutes later.
  // Test the pinned line and the line through the two outermost marks. Keep the input order for ties.
  // Each candidate places its third mark first, followed by the pair that defined the line.
  // Ignore a baseline's own endpoints. This also leaves a valid pair without checks at zero.
  const all = fit && a && b ? [...checks, a, b] : [], list = all.toSorted(([i], [j]) => src[i].start - src[j].start)
  /** @param {Mark} p @param {Mark} q @param {Mark[]} xs Observations to test against this baseline. */
  const test = (p, q, xs) => xs.map(m => ({ via: [m, p, q], cost: m === p || m === q ? 0 : minimumMiss(src, p, q, m) }))
  let top = list[0], cases = a && b ? test(a, b, all).concat(test(list[0], list[all.length - 1], all)) : []

  // A forward clock cannot play a later cue first. Compare every sound with the highest one seen so far.
  // Test each backward pair with both pins. A distant pin can strengthen the bound by constraining the speed.
  // The pins themselves are ordered, so at least one is always available.
  for (const m of list) if (m[1] >= top[1]) top = m
  else if (a && b) cases.push(...test(m, top, [a, b]))
  // Stable order prefers the pins on a tie. Pins have zero error. A positive bound guarantees a check that actually misses.
  // No valid fit gives null. Zero means that none of the tests proved a positive bound.
  const { cost: best = null, via: triple = [] } = cases.sort((x, y) => y.cost - x.cost)[0] || {}
  const witness = best ? triple.find(([i, t]) => track[i].start !== t) || null : null, [u, v, w] = triple

  /** @type {TimingReport} */
  const report = { errors, worstAt: misses.indexOf(Math.max(-low, high)), lowerBound: best, witness, copy: null }
  if (best && checks.length > 1) {

    // Removing a mark outside u, v, w leaves the winning triple intact.
    // For each other omission, p and q are the surviving members of that triple.
    // The two outermost survivors test even a distant change of speed. Both pairs have distinct starts.
    // Testing their endpoints again contributes no chord error. The running peak catches any reversal.
    /**
     * @param {Mark} mark Omitted observation.
     * @param {Mark} p First survivor of the winning triple.
     * @param {Mark} q Second survivor of the winning triple.
     */
    const omit = (mark, p, q) => list.filter(m => m !== mark).reduce(({ peak, cost }, m, _, kept) => ({
      mark, peak: Math.max(peak, m[1]), cost: Math.max(cost, Math.ceil((peak - m[1]) / 2), minimumMiss(src, p, q, m),
        minimumMiss(src, kept[0], kept[kept.length - 1], m)) }), { mark, peak: -Infinity, cost: 0 })

    // Any single omission either leaves the witness triple intact or is one of these three.
    const [pick, next] = [omit(u, v, w), omit(v, u, w), omit(w, u, v)].sort((x, y) => x.cost - y.cost)
    report.oneOut = Math.min(best, pick.cost)

    // Zero for the outer pair puts each remaining sound strictly within 1 ms of the line through its ends.
    // This concerns rounded starts, before testing durations and file boundaries. It does not prove a perfect fit.
    // Only single out a replay if every alternative is provably worse. One millisecond could tie.
    if (!pick.cost && best > 1 && next.cost > 1) report.recheck = { mark: pick.mark, floor: Math.min(best, next.cost) }
  }

  // Center the extremes, breaking half-millisecond ties toward the smaller shift.
  const delta = -Math.trunc((high + low) / 2), losses = errors.filter((e, i) => Math.abs(e + delta) > misses[i])
  // A shift preserves duration. Check the file boundaries even for cues with no mark.
  if (!delta || !all.length || track.some(c => c.start < -delta || c.end >= MAX_SRT_MS - delta)) return report

  // A nonzero shift always makes both pins worse, in addition to the checks above.
  return { ...report, copy: { delta, max: Math.ceil((high - low) / 2), worsened: losses.length + 2 } }
}

// Classic scripts share these names in the browser. Node tests use the same functions via CommonJS.
if (typeof module === 'object') module.exports = {pad, readSrt, calibrate, minimumMiss, analyzeTiming, stamp, serialize}

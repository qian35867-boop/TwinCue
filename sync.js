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
// Each clock captures hours, minutes, seconds and milliseconds. SRT position fields are optional.
const clockPart = /(\d\d):([0-5]\d):([0-5]\d),(\d{3})/.source
const timingLine = new RegExp(String.raw`^${clockPart}\s*-->\s*${clockPart}(?:\s+X1:\d+\s+X2:\d+\s+Y1:\d+\s+Y2:\d+)?$`)

// Read one clock at a time, including hours beyond midnight.
/** @param {number[]} parts */
const millis = ([h, m, s, ms]) => ((h * 60 + m) * 60 + s) * 1000 + ms

// Split with a capture group to keep the original line separators, even for mixed CRLF and LF.
/**
 * @param {string} raw
 * @param {string} [name]
 */
function readSrt(raw, name) {
  /** @type {Cue[]} */
  const cues = [], lines = raw.split(/(\r\n?|\n)/)
  // Even indices are content lines. Each nonempty block starts with an optional number, then the time range.
  for (let i = 0; i < lines.length; i += 2) if (lines[i].trim()) {
    if (/^\s*\d+\s*$/.test(lines[i])) i += 2

    // Remember which line to rewrite. Each clock fills four consecutive matching groups.
    const line = i, where = `SRT line ${i / 2 + 1}`, fields = lines[i]?.trim().match(timingLine)
    if (!fields) throw Error(where + ' needs HH:MM:SS,mmm.')
    const start = millis(fields.slice(1, 5).map(Number)), end = millis(fields.slice(5).map(Number))
    if (end <= start) throw Error(where + ' must end after it starts.')

    // A second timing line usually means two blocks ran together. Catch near misses too.
    // A stray decimal point in the next block should never turn an uncorrected timing line into dialogue.
    for (i = line + 2; lines[i]?.trim(); i += 2)
      if (/^\s*\d+:\d+:\d+(?:[.,]\d+)?\s*-->/.test(lines[i])) throw Error('Missing blank before line ' + (i / 2 + 1))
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
  for (const { line, start, end } of cues)
    copy[line] = copy[line].replace(/\S{12}(\s*-->\s*)\S{12}/, stamp(start + ms) + '$1' + stamp(end + ms))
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
// The experiments guide derives the integer bound below for nearest-millisecond rounding.
/**
 * @param {{start: number}[]} cues
 * @param {...Mark} marks Three observations with distinct subtitle starts.
 * @returns {number} A lower bound on the largest error, in milliseconds.
 */
function minimumMiss(cues, ...marks) {
  const [[a, x], [b, y], [c, z]] = points(cues, marks)
  const span = BigInt(c - a), gap = BigInt(b - a) * BigInt(z - x) - span * BigInt(y - x)
  return Number(((gap < 0n ? -gap : gap) + span) / (2n * span))
}

/**
 * @typedef {object} TimingReport
 * @property {number[]} errors Signed errors in check order. A positive error means a late subtitle.
 * @property {number} worstAt Index into the checks, or -1 if empty.
 * @property {number | null} lowerBound Null if there is no valid pair of pins.
 * @property {Mark | null} witness Check supporting the strongest positive bound.
 * @property {number} [oneOut] Guaranteed error after any single omission, when tested.
 * @property {{delta: number, max: number, worsened: number} | null} copy Optional shift at this speed.
 */

/**
 * @param {Span[]} cues Original times.
 * @param {Span[] | null} adjusted Result of calibration, if available.
 * @param {Pins} pins
 * @param {Mark[]} samples Newest first, excluding checks at pinned starts.
 * @returns {TimingReport}
 */
function analyzeTiming(cues, adjusted, [a, b], samples) {
  const track = adjusted || cues, errors = samples.map(([i, t]) => track[i].start - t)

  // Pins contribute zero. A tie goes to the most recent observation.
  // Center the extremes at this speed. On a half-millisecond tie choose the smaller shift.
  const low = Math.min(0, ...errors), high = Math.max(0, ...errors), peak = Math.max(-low, high)
  const worstAt = errors.findIndex(e => Math.abs(e) === peak), delta = -Math.trunc((high + low) / 2)

  // Null means there is no valid pair. Zero means we could not prove a positive lower bound.
  // In the latter case, a different shift may still reduce the largest error.
  const bounds = adjusted && a && b ? samples.map(mark => minimumMiss(cues, a, b, mark)) : null

  // A distant check can miss badly while proving little. Return the strongest triple's actual observation.
  // Equal bounds choose the newest check, just like worstAt. A zero bound has no witness to review.
  const best = bounds && Math.max(0, ...bounds), witness = best ? samples[bounds.indexOf(best)] : null
  /** @type {TimingReport} */
  const report = { errors, worstAt, lowerBound: best, witness, copy: null }

  // Only dropping A, B or the witness can break the strongest triple.
  // Keep A and B to try losing the witness. Keep A and the witness to try losing B, and so on.
  // Each pair gets one scan over the other checks. The weakest guarantee survives any one omission.
  // This can be conservative with more than four marks. See tests/proof.test.js for an independent check.
  /** @param {Mark} p @param {Mark} q */
  const keep = (p, q) => Math.max(...samples.map(m => m === witness ? 0 : minimumMiss(cues, p, q, m)))
  if (a && b && witness && samples.length > 1) report.oneOut = Math.min(keep(a, b), keep(a, witness), keep(b, witness))

  // A shift preserves duration. Check the file boundaries even for cues with no mark.
  if (!delta || !bounds || track.some(c => c.start < -delta || c.end >= MAX_SRT_MS - delta)) return report

  // A nonzero shift always makes both pins worse. Count any other losses too.
  const worsened = 2 + errors.filter(error => Math.abs(error + delta) > Math.abs(error)).length
  return { ...report, copy: { delta, max: Math.ceil((high - low) / 2), worsened } }
}

if (typeof module !== 'undefined') module.exports = { readSrt, calibrate, minimumMiss, analyzeTiming, stamp, serialize }

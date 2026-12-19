// SRT input and output. Keep the raw file alongside a list of editable times.
// All times are integer milliseconds. Cue indices are zero-based throughout the model.
// One match validates both clocks, the arrow and the optional position fields.
// The first four digit groups hold the start. The last four hold the end.
const clockPart = /(\d\d):([0-5]\d):([0-5]\d),(\d{3})/.source
const timingLine = new RegExp(String.raw`^${clockPart}\s*-->\s*${clockPart}(?:\s+X1:\d+\s+X2:\d+\s+Y1:\d+\s+Y2:\d+)?$`)

// Split with a capture group to keep the original line separators, even for mixed CRLF and LF.
function readSrt(raw, name) {
  const lines = raw.split(/(\r\n?|\n)/), cues = []
  // Even indices are content lines. Each nonempty block starts with an optional number, then the time range.
  for (let i = 0; i < lines.length; i += 2) if (lines[i].trim()) {
    if (/^\s*\d+\s*$/.test(lines[i])) i += 2
    // We only rewrite the two timestamps, so keep a pointer back to this particular line.
    const line = i, where = `SRT line ${i / 2 + 1}`, pair = lines[i]?.trim().match(timingLine)?.slice(1).map(Number)
    if (!pair) throw Error(where + ' needs HH:MM:SS,mmm.')
    const [start, end] = [pair.slice(0, 4), pair.slice(4)].map(([h, m, s, ms]) => h*3600000 + m*60000 + s*1000 + ms)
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
  // The 33rd start needs 33 simultaneous captions if the first end is still ahead of it.
  // The same test works for every later start. Equal endpoints only touch, regardless of file order.
  // A common increasing time transform followed by rounding cannot introduce any new overlap.
  const times = key => cues.map(c => c[key]).sort((a, b) => a - b), ends = times('end')
  return { name, lines, cues, crowded: times('start').some((start, i) => i >= 32 && start < ends[i - 32]) }
}

// The SRT clock has two hour digits. Its first unrepresentable value is 100 hours.
const MAX_SRT_MS = 360_000_000, pad = (n, size = 2) => String(Math.floor(n)).padStart(size, '0')
const stamp = t => `${pad(t / 3600000)}:${pad(t / 60000 % 60)}:${pad(t / 1000 % 60)},${pad(t % 1000, 3)}`

// Optionally move every start and end by the same integer offset. Only the two clock fields change.
// The rest pattern makes a shallow copy, so repeated downloads always start from the untouched file.
function serialize([...copy], cues, ms = 0) {
  for (const { line, start, end } of cues)
    copy[line] = copy[line].replace(/\S{12}(\s*-->\s*)\S{12}/, stamp(start + ms) + '$1' + stamp(end + ms))
  return copy.join('')
}

// Pins and checks both store [cue index, heard ms]. Order them by original subtitle start.
const points = (cues, marks) => marks.map(([i, ms]) => [cues[i].start, ms]).sort(([a], [b]) => a - b)

// Calibration
// Each point means [subtitle ms, video ms]. The earlier of the two anchors has subscript 0.
// No pins means identity. With just one pin, a second point 1 ms along both clocks gives a constant shift.
function calibrate(cues, pins) {
  const [[sub0, t0] = [0, 0], [sub1, t1] = [sub0 + 1, t0 + 1]] = points(cues, pins.filter(Boolean))
  if (sub1 === sub0) throw Error('Pick two subtitles with different start times.')
  if (t1 <= t0) throw Error('The later subtitle must be pinned to a later moment.')

  // video time = t0 + (subtitle time - sub0) * videoSpan / subtitleSpan
  // Keep one exact denominator. Products can exceed the safe integer range well before the 100-hour limit.
  const subtitleSpan = BigInt(sub1 - sub0), videoSpan = BigInt(t1 - t0)
  const numerator = time => BigInt(t0) * subtitleSpan + BigInt(time - sub0) * videoSpan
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
  return { cues: adjusted, shift: t0 - sub0, scale: (t1 - t0) / (sub1 - sub0) }
}

// Independent checks
// Sort the two pins and an independent check by subtitle time. The check can lie outside the pins.
// An affine clock maps the middle start to the same fraction of the outer sounds' time span.
// Its miss from that chord is at most twice the worst error before rounding.
// The experiments guide derives the integer bound below for nearest-millisecond rounding.
function minimumMiss(cues, ...marks) {
  const [[a, x], [b, y], [c, z]] = points(cues, marks)
  const span = BigInt(c - a), gap = BigInt(b - a) * BigInt(z - x) - span * BigInt(y - x)
  return Number(((gap < 0n ? -gap : gap) + span) / (2n * span))
}

// A positive error means a late subtitle. Input cues and the adjusted track stay unchanged.
// Each sample is [cue index, observed time]. Samples are newest first, excluding any pinned start.
function analyzeTiming(cues, adjusted, [a, b], samples) {
  const errors = samples.map(([cue, heard]) => (adjusted || cues)[cue].start - heard)

  // Include the pins' zero errors. In a tie, keep the newest sample and its original sign.
  const low = Math.min(0, ...errors), high = Math.max(0, ...errors), peak = Math.max(-low, high)

  // Null means there is no valid pair. Zero means we could not prove a positive lower bound.
  // In the latter case, a different shift may still reduce the largest error.
  const bounds = adjusted && a && b ? samples.map(mark => minimumMiss(cues, a, b, mark)) : null

  // A distant check can miss badly while proving little. Return the strongest triple's actual observation.
  // Equal bounds choose the newest check, just like worstAt. A zero bound has no witness to review.
  const lowerBound = bounds && Math.max(0, ...bounds), witness = lowerBound ? samples[bounds.indexOf(lowerBound)] : null
  // worstAt indexes the samples. An empty list yields -1.
  const report = { errors, lowerBound, witness, copy: null, worstAt: errors.findIndex(e => Math.abs(e) === peak) }

  // What if one mark is completely wrong? Only removing A, B or the witness breaks the strongest triple.
  // Keep two of those three and pair them with each other check. The weakest of the three cases is safe
  // even when either pin is the bad mark. This lower bound need not be tight for more than four marks.
  const floor = (p, q) => Math.max(0, ...samples.map(m => m === witness ? 0 : minimumMiss(cues, p, q, m)))
  if (witness && samples.length > 1) report.oneOut = Math.min(floor(a, b), floor(a, witness), floor(b, witness))

  // At this speed, center the extremes. For a half-millisecond tie, choose the smaller move.
  const delta = -Math.trunc((low + high) / 2)

  // A shift preserves duration. Check both ends of every cue, even ones with no mark.
  if (!bounds || !delta || adjusted.some(c => c.start + delta < 0 || c.end + delta >= MAX_SRT_MS)) return report

  // A nonzero shift always makes both pins worse. Count any other losses too.
  const worsened = 2 + errors.filter(error => Math.abs(error + delta) > Math.abs(error)).length
  return { ...report, copy: { delta, max: Math.ceil((high - low) / 2), worsened } }
}

if (typeof module !== 'undefined') module.exports = { readSrt, calibrate, minimumMiss, analyzeTiming, stamp, serialize }

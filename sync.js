// Timing model. Parse once, calibrate from pins, check against other sounds, serialize an independent copy.
// All times are integer milliseconds. Cue indices are zero-based throughout the model.
// Split with a capture group to keep the original line separators, even for mixed CRLF and LF.
function readSrt(raw, name) {
  const lines = raw.split(/(\r\n?|\n)/), cues = []
  for (let i = 0; i < lines.length; i += 2) {
    if (!lines[i].trim()) continue
    if (/^\s*\d+\s*$/.test(lines[i])) i += 2
    // We only rewrite the two timestamps, so keep a pointer back to this particular line.
    const line = i, where = 'SRT line ' + (line / 2 + 1)
    const times = lines[i]?.trim().match(/^(\S{12})\s*-->\s*(\S{12})(?:\s+X1:\d+\s+X2:\d+\s+Y1:\d+\s+Y2:\d+)?$/)
    const start = millis(times?.[1], where), end = millis(times?.[2], where)
    if (end <= start) throw Error(where + ' must end after it starts.')

    // A second timing line in the dialogue usually means two blocks ran together.
    for (i = line + 2; lines[i]?.trim(); i += 2)
      if (/^\s*\d\d:\d\d:\d\d,\d{3}\s*-->/.test(lines[i])) throw Error('Missing blank before line ' + (i / 2 + 1))
    if (i === line + 2) throw Error('Missing subtitle text after ' + where)
    if (cues.length >= 12000) throw Error('Use a track with at most 12,000 subtitles.')
    cues.push({ line, start, end, text: lines.slice(line + 2, i - 1).join('') })
  }
  if (!cues.length) throw Error('No subtitles found. Choose a UTF-8 SRT file.')
  return { name, lines, cues }
}

function millis(value, where) {
  if (!/^\d\d:[0-5]\d:[0-5]\d,\d{3}$/.test(value)) throw Error(where + ' needs HH:MM:SS,mmm timestamps.')
  // Convert hours to minutes, then seconds, then milliseconds.
  return value.split(/[:,]/).reduce((time, part, i) => time * (i === 3 ? 1000 : 60) + Number(part), 0)
}

// Pins are [cue index, video time]. Sort by original time, never by the order in which the pins were set.
// No pins means identity. With just one pin, a second point 1 ms along both clocks gives a constant shift.
function calibrate(cues, pins) {
  const points = pins.filter(Boolean).map(([i, time]) => [cues[i].start, time]).sort(([a], [b]) => a - b)
  const [[firstSub, firstSound] = [0, 0], [lastSub, lastSound] = [firstSub + 1, firstSound + 1]] = points
  if (lastSub === firstSub) throw Error('Pick two subtitles with different start times.')
  if (lastSound <= firstSound) throw Error('The later subtitle must be pinned to a later moment.')

  // video time = firstSound + (subtitle time - firstSub) * videoSpan / subtitleSpan
  // Keep one exact denominator. Products can exceed the safe integer range well before the 100-hour limit.
  const subtitleSpan = BigInt(lastSub - firstSub), videoSpan = BigInt(lastSound - firstSound)
  const numerator = time => BigInt(firstSound) * subtitleSpan + BigInt(time - firstSub) * videoSpan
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
  return { cues: adjusted, shift: firstSound - firstSub, scale: (lastSound - firstSound) / (lastSub - firstSub) }
}

// Sort the two pins and an independent check by subtitle time. The check can lie outside the pins.
// An affine clock maps the middle start to the same fraction of the outer sounds' time span.
// Its miss from that chord is at most twice the worst error. See README for the 1 ms rounding proof.
function minimumMiss(cues, ...marks) {
  const [[a, x], [b, y], [c, z]] = marks.map(([i, t]) => [cues[i].start, t]).sort(([p], [q]) => p - q)
  const span = BigInt(c - a), gap = BigInt(b - a) * BigInt(z - x) - span * BigInt(y - x)
  return Number(((gap < 0n ? -gap : gap) + span) / (2n * span))
}

// A positive error means a late subtitle. Input cues and the adjusted track stay unchanged.
// Each sample is [cue index, observed time]. Samples are newest first, excluding any pinned start.
function analyzeTiming(cues, adjusted, [a, b], samples) {
  const errors = samples.map(([cue, heard]) => (adjusted || cues)[cue].start - heard)
  // Include the pins' zero errors. In a tie, keep the newest sample and its original sign.
  const low = Math.min(0, ...errors), high = Math.max(0, ...errors), peak = Math.max(-low, high)
  // worstAt indexes the samples. An empty list yields -1.
  const worstAt = errors.findIndex(error => Math.abs(error) === peak)

  // Null means there is no valid pair. Zero means we could not prove a positive lower bound.
  // In the latter case, a different shift may still reduce the largest error.
  const lowerBound = adjusted && a && b ? Math.max(0, ...samples.map(mark => minimumMiss(cues, a, b, mark))) : null
  // At this speed, center the extremes. For a half-millisecond tie, choose the smaller move.
  const delta = -Math.trunc((low + high) / 2), shiftedMax = Math.ceil((high - low) / 2)
  // A shift preserves duration. Check both ends of every cue, even ones with no mark.
  const inRange = cue => cue.start + delta >= 0 && cue.end + delta < MAX_SRT_MS
  if (lowerBound === null || !delta || !adjusted.every(inRange)) return { errors, worstAt, lowerBound, copy: null }

  // A nonzero shift always makes both pins worse. Count any other losses too.
  const worsened = 2 + errors.filter(error => Math.abs(error + delta) > Math.abs(error)).length
  return { errors, worstAt, lowerBound, copy: { delta, max: shiftedMax, worsened } }
}

// The SRT clock has two hour digits. Its first unrepresentable value is 100 hours.
const MAX_SRT_MS = 100 * 3600000, pad = (n, width = 2) => String(Math.floor(n)).padStart(width, '0')
const stamp = t => `${pad(t / 3600000)}:${pad(t / 60000 % 60)}:${pad(t / 1000 % 60)},${pad(t % 1000, 3)}`

// Optionally move every start and end by the same integer offset. Only the two clock fields change.
// The rest pattern makes a shallow copy, so repeated downloads always start from the untouched file.
function serialize([...copy], cues, ms = 0) {
  for (const { line, start, end } of cues)
    copy[line] = copy[line].replace(/\S{12}(\s*-->\s*)\S{12}/, (_, sep) => stamp(start + ms) + sep + stamp(end + ms))
  return copy.join('')
}

if (typeof module !== 'undefined') module.exports = { readSrt, calibrate, minimumMiss, analyzeTiming, stamp, serialize }

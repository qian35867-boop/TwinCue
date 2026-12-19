// The timing model has no player or DOM state. All times are integer milliseconds.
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
    if (end >= 360000000) throw Error(label + ' would reach 100 hours.')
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

const pad = (n, width = 2) => String(Math.floor(n)).padStart(width, '0')
const stamp = t => `${pad(t / 3600000)}:${pad(t / 60000 % 60)}:${pad(t / 1000 % 60)},${pad(t % 1000, 3)}`

// Optionally move every start and end by the same integer offset. Only the two clock fields change.
function serialize(lines, cues, ms = 0) {
  const copy = lines.slice()
  for (const { line, start, end } of cues)
    copy[line] = copy[line].replace(/\S{12}(\s*-->\s*)\S{12}/, (_, sep) => stamp(start + ms) + sep + stamp(end + ms))
  return copy.join('')
}

if (typeof module !== 'undefined') module.exports = { readSrt, calibrate, minimumMiss, stamp, serialize }

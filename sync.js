// All times are integer milliseconds. The original line endings stay in the odd slots.
function readSrt(raw, name) {
  const lines = raw.split(/(\r\n?|\n)/), cues = []
  for (let i = 0; i < lines.length; i += 2) {
    if (!lines[i].trim()) continue
    if (/^\s*\d+\s*$/.test(lines[i])) i += 2
    const line = i, where = 'SRT line ' + (line / 2 + 1)
    const times = lines[i]?.trim().match(/^(\S{12})\s*-->\s*(\S{12})(?:\s+X1:\d+\s+X2:\d+\s+Y1:\d+\s+Y2:\d+)?$/)
    function millis(value) {
      if (!/^\d\d:[0-5]\d:[0-5]\d,\d{3}$/.test(value)) throw Error(where + ' needs HH:MM:SS,mmm timestamps.')
      const [h, m, s, ms] = value.split(/[:,]/).map(Number)
      return ((h * 60 + m) * 60 + s) * 1000 + ms
    }
    const start = millis(times?.[1]), end = millis(times?.[2])
    if (end <= start) throw Error(where + ' must end after it starts.')
    for (i = line + 2; lines[i]?.trim(); i += 2)
      if (/^\s*\d\d:\d\d:\d\d,\d{3}\s*-->/.test(lines[i])) throw Error('Missing blank before line ' + (i / 2 + 1))
    if (i === line + 2) throw Error('Missing subtitle text after ' + where)
    if (cues.length >= 12000) throw Error('Use a track with at most 12,000 subtitles.')
    cues.push({ line, start, end, text: lines.slice(line + 2, i - 1).join('') })
  }
  if (!cues.length) throw Error('No subtitles found. Choose a UTF-8 SRT file.')
  return { name, lines, cues }
}

// Pins are [cue index, playhead ms]. A single pin moves both ends by a fixed offset.
function calibrate(cues, pins) {
  const points = pins.filter(Boolean).map(([i, at]) => [cues[i].start, at]).sort(([a], [b]) => a - b)
  const [[x, y] = [0, 0], [u, v] = [x + 1, y + 1]] = points
  if (x === u) throw Error('Pick two subtitles with different start times.')
  if (v <= y) throw Error('The later subtitle must be pinned to a later moment.')
  const run = BigInt(u - x), rise = BigInt(v - y)
  // Use a common denominator and round each endpoint only once.
  const numerator = t => BigInt(y) * run + BigInt(t - x) * rise
  const nearest = n => Number((n + run / 2n) / run)
  const adjusted = cues.map((cue, i) => {
    const label = 'Subtitle ' + (i + 1), left = numerator(cue.start)
    // A positive slope keeps the start below the end. Check the lower bound before rounding.
    if (left < 0n) throw Error(label + ' would start before zero.')
    const start = nearest(left), end = nearest(numerator(cue.end))
    if (end >= 360000000) throw Error(label + ' would reach 100 hours.')
    if (start === end) throw Error(label + ' would be shorter than 1 ms after rounding.')
    return { ...cue, start, end }
  })
  // Report the first pin's offset and interval ratio. The display precision never feeds back into timing.
  return { cues: adjusted, shift: y - x, scale: (v - y) / (u - x) }
}

const pad = (n, width = 2) => String(Math.floor(n)).padStart(width, '0')
const stamp = t => `${pad(t / 3600000)}:${pad(t / 60000 % 60)}:${pad(t / 1000 % 60)},${pad(t % 1000, 3)}`

// Replace only the two clock fields of each validated timing line.
function serialize(lines, cues) {
  const copy = lines.slice()
  for (const { line, start, end } of cues)
    copy[line] = copy[line].replace(/\S{12}(\s*-->\s*)\S{12}/, (_, arrow) => stamp(start) + arrow + stamp(end))
  return copy.join('')
}

if (typeof module !== 'undefined') module.exports = { readSrt, calibrate, stamp, serialize }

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
    if (!times) throw Error(where + ' needs a start --> end time range.')
    const start = millis(times[1]), end = millis(times[2])
    if (end <= start) throw Error(where + ' must end after it starts.')
    i += 2
    while (lines[i]?.trim()) {
      if (/^\s*\d\d:\d\d:\d\d,\d{3}\s*-->/.test(lines[i])) throw Error('Missing blank before line ' + (i / 2 + 1))
      i += 2
    }
    if (i === line + 2) throw Error('Missing subtitle text after ' + where)
    if (cues.length >= 12000) throw Error('Use a track with at most 12,000 subtitles.')
    cues.push({ line, start, end, text: lines.slice(line + 2, i - 1).join('') })
  }
  if (!cues.length) throw Error('No subtitles found. Choose a UTF-8 SRT file.')
  return { name, lines, cues }
}

// Pins are [cue index, playhead ms]. A single pin moves both ends by a fixed offset.
function align(cues, pins) {
  const points = pins.filter(Boolean).map(([i, at]) => [cues[i].start, at]).sort(([a], [b]) => a - b)
  const [[x, y] = [0, 0], [u, v] = [x + 1, y + 1]] = points
  if (x === u) throw Error('Pick two subtitles with different start times.')
  if (v <= y) throw Error('The later subtitle must be pinned to a later moment.')
  const run = BigInt(u - x), rise = BigInt(v - y)
  return cues.map((cue, i) => {
    const label = 'Subtitle ' + (i + 1)
    function project(t) {
      // Exact rational arithmetic, even when hours of milliseconds are multiplied.
      const numerator = BigInt(y) * run + BigInt(t - x) * rise
      if (numerator < 0n) throw Error(label + ' would start before zero.')
      const ms = Number((numerator + run / 2n) / run)
      if (ms >= 360000000) throw Error(label + ' would reach 100 hours.')
      return ms
    }
    const start = project(cue.start), end = project(cue.end)
    if (start === end) throw Error(label + ' would be shorter than 1 ms after rounding.')
    return { ...cue, start, end }
  })
}

function stamp(ms) {
  const two = n => String(Math.floor(n)).padStart(2, '0')
  return [ms / 3600000, ms / 60000 % 60, ms / 1000 % 60].map(two).join(':') + ',' + String(ms % 1000).padStart(3, '0')
}

// Replace only the two clock fields of each validated timing line.
function serialize(lines, cues) {
  const copy = lines.slice()
  for (const { line, start, end } of cues) {
    const times = [start, end]
    copy[line] = copy[line].replace(/\d\d:\d\d:\d\d,\d{3}/g, () => stamp(times.shift()))
  }
  return copy.join('')
}

if (typeof module !== 'undefined') module.exports = { readSrt, align, stamp, serialize }

const { test } = require('node:test')
const { strict: assert } = require('node:assert')
const { calibrate, stamp, readSrt, serialize } = require('../sync.js')
const align = (cues, pins) => calibrate(cues, pins).cues

const cue = (start, end = start + 1000) => ({ start, end })
const span = c => [c.start, c.end]
const time = '00:00:01,000 --> 00:00:02,000'
const document = `1\n${time}\nHello\n\u{4e16}\u{754c}\n`

test('timestamps include leading zeros and hours do not wrap at midnight', () => {
  assert.equal(stamp(0), '00:00:00,000')
  assert.equal(stamp(3600000 + 61009), '01:01:01,009')
  assert.equal(stamp(86399999), '23:59:59,999')
  assert.equal(stamp(86400000), '24:00:00,000')
  assert.equal(stamp(359999999), '99:59:59,999')
})

test('two anchors entered in either order produce exactly the same result', () => {
  const input = [cue(10000), cue(2000), cue(6000)]
  const pins = [[0, 11000], [1, 2200]]
  assert.deepEqual(align(input, pins).map(span), [[11000, 12100], [2200, 3300], [6600, 7700]])
  assert.deepEqual(align(input, pins), align(input, [...pins].reverse()))
  assert.deepEqual(pins[0], [0, 11000])
  assert.equal(input[0].start, 10000)
})

test('the same slope applies before the first and after the last anchor', () => {
  const input = [cue(1000), cue(3000), cue(500, 4000)]
  assert.deepEqual(span(align(input, [[0, 2000], [1, 6000]])[2]), [1000, 8000])
})

test('a half millisecond always rounds up, independently for each endpoint', () => {
  const input = [cue(0), cue(2000), cue(1, 3)]
  assert.deepEqual(span(align(input, [[0, 0], [1, 3000]])[2]), [2, 5])
})

test('a sub-ms negative start is rejected even if rounding would hide it', () => {
  assert.throws(() => align([cue(2000), cue(1000, 2500)], [[0, 500]]), /Subtitle 2.*before zero/)
  assert.throws(() => align([cue(1), cue(11), cue(0)], [[0, 0], [1, 1]]), /Subtitle 3.*before zero/)
})

test('a shared origin, identical pins, zero slope or negative slope cannot calibrate', () => {
  const input = [cue(5000), cue(5000), cue(8000)]
  for (const i of [0, 1]) assert.throws(() => align(input, [[0, 6000], [i, 7000]]), /different start/)
  for (const at of [6000, 4000]) assert.throws(() => align(input, [[0, 6000], [2, at]]), /later moment/)
})

test('rounding to zero duration cannot silently drop a cue', () => {
  const input = [cue(0), cue(10000), cue(100, 102)]
  assert.throws(() => align(input, [[0, 0], [1, 1000]]), /Subtitle 3.*1 ms/)
  assert.deepEqual(span(input[2]), [100, 102])
})

test('overlap, cue order and original duration survive an offset from either pin', () => {
  const input = [cue(1000, 3000), cue(2000, 4000)]
  for (const pins of [[[0, 2000]], [null, [1, 3000]]]) {
    assert.deepEqual(align(input, pins).map(span), [[2000, 4000], [3000, 5000]])
  }
})

test('ordinary times, arrows and numeric dialogue are text, even on separate lines', () => {
  const data = time + '\n12:30 --> lunch\n10\n3 < 7 --> still true\n'
  const { cues, lines } = readSrt(data)
  assert.equal(cues.length, 1)
  assert.equal(serialize(lines, align(cues, [[0, 1500]])), data.replaceAll(',000', ',500'))
  assert.throws(() => readSrt(data + '00:00:05,000 --> 00:00:06,000\nother'), /blank before line 5/)
})

test('a long chain of arrows in a broken header fails without being treated as timestamps', () => {
  assert.throws(() => readSrt('1\n' + '00-->'.repeat(200000) + '\nbody'), /SRT line 2/)
})

test('a shift and its inverse preserve every byte across 300 mixed-format blocks', () => {
  const fragments = []
  for (let i = 0; i < 300; i++) {
    const gap = ['\n', '\r', '\r\n'][i % 3]
    const start = (i * 103237) % 86400000
    const time = stamp(start) + ' \t-->  ' + stamp(start + 1000 + i)
    const text = ['<i>&</i> #0123', '02:00:00,123 is the meeting time', '12:30 --> lunch', '\u{1f680}']
    fragments.push([String(i).padStart(4, '0'), time, text[i % 4], '1', '', ''].join(gap))
  }
  const original = '\uFEFF' + fragments.join('')
  const { lines, cues } = readSrt(original)
  const fixed = align(cues, [[0, 333]])
  const pass = readSrt(serialize(lines, fixed))
  assert.equal(pass.cues.length, 300)
  assert.deepEqual(pass.cues, fixed)
  const back = align(pass.cues, [[0, 0]])
  assert.equal(serialize(pass.lines, back), original)
})

test('only timing fields change, including with BOM, positions, mixed newlines and tags', () => {
  const first = '00:01:05,998\t-->  00:01:06,320'
  const second = '00:01:06,498\t-->  00:01:06,820'
  const original = `\uFEFF 045 \r\n ${first} X1:20 X2:80 Y1:30 Y2:70\r\n<i>5 & 8</i>\r\n<\u{672a}\u{77e5}> 10:00:02,345\n \t\r\n` +
    '67\n00:03:00,001-->00:03:06,020\n1 --> 2 \u{1f399}\u{fe0f}'
  const { lines, cues } = readSrt(original)
  assert.equal(cues.length, 2)
  assert.equal(cues[0].text, '<i>5 & 8</i>\r\n<\u{672a}\u{77e5}> 10:00:02,345')
  assert.equal(cues[1].text, '1 --> 2 \u{1f399}\u{fe0f}')
  const fixed = align(cues, [[0, 66498]])
  const output = serialize(lines, fixed)
  assert.equal(output, original.replace(first, second).replace('00,001-->', '00,501-->').replace('06,020', '06,520'))
  assert.equal(serialize(lines, fixed), output)
  assert.equal(serialize(lines, cues), original)
  assert.deepEqual(readSrt(output).cues, fixed)
})

test('numbered or unnumbered, CR, LF, CRLF and optional terminal newline round trip byte-for-byte', () => {
  for (const ending of ['\n', '\r', '\r\n']) {
    for (const raw of [document, '\n' + document.trim(), document.slice(2), '\uFEFF' + document.slice(2), document + '\n' + document]) {
      const srt = raw.replaceAll('\n', ending)
      const { lines, cues } = readSrt(srt)
      assert.equal(serialize(lines, align(cues, [])), srt)
      assert.equal(cues[0].text, 'Hello' + ending + '\u{4e16}\u{754c}')
    }
  }
})

test('reject empty files, orphan headings, malformed blocks and missing separators', () => {
  for (const bad of ['', ' \n\n', '1', 'abc', 'WEBVTT', time, time + '\n \n', document + '\n2', document + document]) {
    assert.throws(() => readSrt(bad), /No subtitles|SRT line|blank before line/)
  }
  assert.throws(() => readSrt(document + '\n2\nmalformed\nline'), /SRT line 7/)
})

test('invalid minute, second, punctuation, duration and position data are not accepted', () => {
  for (const bad of ['00:60:00,000', '00:00:60,000', '000:00:01,000', '00:00:01;000',
    '0:00:01.00', '0:00:01.0000', '00:00:01,0', '00:00:02,000', '00:00:03,000', 'NaN', '-01:00:01,000']) {
    assert.throws(() => readSrt(document.replace('00:00:01,000', bad)), /SRT line 2/)
  }
  assert.throws(() => readSrt(document.replace(time, time + ' bogus')), /SRT line 2/)
})

test('short hours and dot milliseconds are accepted independently and exported as standard SRT', () => {
  for (const start of ['1:02:03,004', '01:02:03.004', '1:02:03.004', '01:02:03,004']) {
    for (const end of ['2:03:04,005', '02:03:04.005', '2:03:04.005', '02:03:04,005']) {
      for (const arrow of ['-->', ' --> ', '\t-->   ']) {
        const header = '\ufeff\t41 \r\n  ', tail = ' X1:0.5 X2:8 Y1:4 Y2:7 \rLine 1\n' + start + ' => text\r\n'
        const another = '\n3:00:00.000 --> 3:00:02,345\nsecond block'
        const input = header + start + arrow + end + tail + another
        const file = readSrt(input)
        assert.deepEqual(file.cues.map(span), [[3723004, 7384005], [10800000, 10802345]])
        const output = serialize(file.lines, file.cues, 10)
        const canonical = header + '01:02:03,014' + arrow + '02:03:04,015' + tail
        assert.equal(output, canonical + '\n03:00:00,010 --> 03:00:02,355\nsecond block')
        assert.equal(file.lines.join(''), input)
        const opened = readSrt(output)
        assert.equal(serialize(opened.lines, opened.cues), output)
      }
    }
  }
})

test('a missing blank cannot hide an extra cue behind a mistyped arrow', () => {
  for (const arrow of ['=>', '==>', '→', '⇒', '->', '-->']) {
    const text = '1\n' + time + '\nfirst\n2\n0:00:03.000 ' + arrow + ' 00:00:04,000\nlost'
    assert.throws(() => readSrt(text), /Missing blank before line 5/)
    const spoken = '1\n' + time + '\n12:34:56 ' + arrow + ' turn left'
    assert.equal(readSrt(spoken).cues[0].text, '12:34:56 ' + arrow + ' turn left')
  }
})

test('upper bound covers the end as well as the start', () => {
  const input = [cue(1000)]
  assert.equal(align(input, [[0, 359998999]])[0].end, 359999999)
  assert.throws(() => align(input, [[0, 359999000]]), /100 hours/)
})

test('deterministic long timelines agree with an independent exact remainder calculation', () => {
  let seed = 17
  function random(range) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed % range
  }
  for (let k = 0; k < 2000; k++) {
    const x = random(10000), y = random(10000)
    const run = 250000000 + random(100000000), rise = 240000000 + random(110000000)
    const input = [cue(x), cue(x + run), cue(x + random(run))]
    const fixed = align(input, [[0, y], [1, y + rise]])
    for (const [i, source] of input.entries()) {
      for (const name of ['start', 'end']) {
        const value = BigInt(source[name] - x) * BigInt(rise)
        const roundUp = (value % BigInt(run)) * 2n >= BigInt(run)
        assert.equal(fixed[i][name], y + Number(value / BigInt(run)) + Number(roundUp))
      }
    }
  }
})

test('one pin reports its exact displacement and keeps the time scale at one', () => {
  const cues = [cue(330), cue(24000)]
  for (const shift of [-330, 0, 1, 91, 123456]) {
    const result = calibrate(cues, [null, [1, 24000 + shift]])
    assert.equal(result.shift, shift)
    assert.equal(result.scale, 1)
    assert.equal(result.cues[0].start, 330 + shift)
  }
})

test('the reported scale measures the actual interval in either direction without rounding the export', () => {
  for (const [from, to] of [[14000, 12000], [25000, 23976], [23976, 25000], [24000, 23976], [3600000, 3599999]]) {
    const input = [cue(0), cue(from), cue(from * 20)]
    const pins = [[0, 100], [1, 100 + to]]
    const result = calibrate(input, pins)
    assert.deepEqual(calibrate(input, pins.reverse()), result)
    assert.equal(result.scale, to / from)
    assert.equal(result.cues[2].start, 100 + 20 * to)
  }
})

test('a discontinuity affects an unused cue even though both pins still match exactly', () => {
  // Independent reference: interpolate between the two target timestamps with integer weights.
  // All products here fit in a Number. The small examples include exact and half-ms results.
  for (let gap = 0; gap <= 3000; gap += 20) {
    for (const beforeMiddle of [false, true]) {
      const last = 17000 + gap
      const middle = 10000 + (beforeMiddle ? gap : 0)
      const input = [cue(3000), cue(middle), cue(last)]
      const pins = [[2, 14000], [0, 2000]]
      const output = align(input, pins)
      const interpolate = t => Math.round(((last - t) * 2000 + (t - 3000) * 14000) / (last - 3000))
      assert.deepEqual(output.map(c => c.start), [2000, interpolate(middle), 14000])
      assert.equal(output[1].end, interpolate(middle + 1000))
      const residual = output[1].start - 8000
      if (!gap) assert.equal(residual, 0)
      else if (beforeMiddle) assert.ok(residual > 0)
      else assert.ok(residual < 0)
    }
  }
})

test('repeated calibration and a rejected pair leave the parsed source, pin order and bytes intact', () => {
  const raw = '\uFEFF' + document + '\n2\r\n00:00:08,000 --> 00:00:09,500\r\nNext\r\n'
  const { cues, lines } = readSrt(raw, 'immutable.srt')
  cues.forEach(Object.freeze)
  Object.freeze(cues)
  Object.freeze(lines)
  const pins = Object.freeze([Object.freeze([1, 7000]), Object.freeze([0, 1000])])
  const first = serialize(lines, align(cues, pins))
  assert.throws(() => align(cues, [[0, 1000], [1, 1000]]), /later moment/)
  assert.equal(serialize(lines, align(cues, pins)), first)
  assert.equal(serialize(lines, align(cues, [])), raw)
  assert.equal(serialize(lines, cues), raw)
})

test('all 100 hour prefixes round-trip without absorbing an hour digit into the arrow', () => {
  const arrow = ' \t-->  ', suffix = ' X1:1 X2:2 Y1:3 Y2:4'
  for (let hour = 0; hour < 100; hour++) {
    const start = hour * 3600000 + 62_345
    const end = start + 789
    const input = '\uFEFF09\r\n  ' + stamp(start) + arrow + stamp(end) + suffix + '\r\nA $1 and $&\n'
    const file = readSrt(input)
    assert.deepEqual(file.cues.map(span), [[start, end]])
    assert.equal(serialize(file.lines, file.cues), input)
    const shifted = serialize(file.lines, file.cues, 20)
    assert.equal(shifted, input.replace(stamp(start), stamp(start + 20)).replace(stamp(end), stamp(end + 20)))
    assert.equal(file.lines.join(''), input)
  }
})

test('a second timing line cannot be hidden in the previous dialogue by a missing blank', () => {
  for (const start of ['0:00:05.000', '00:00:05.000', '1:2:3,4', '00:00:05,00', '00:00:05']) {
    const merged = '1\r\n' + time + '\r\nHello\r\n2\r\n  ' + start + ' --> 00:00:06,000\r\nWorld\r\n'
    assert.throws(() => readSrt(merged), /Missing blank before line 5/)
  }
})

test('ordinary dialogue with clock references, arrows or a score still round-trips unchanged', () => {
  const dialogue = ['1:02 --> a time on the clock', 'At 12:34:56 --> meet here', '12:34:56 --> meet here',
    '12:34:56,500 --> turn right', '12:34:56 in the replay', '4:2']
  const raw = '1\n' + time + '\n' + dialogue.join('\n') + '\n'
  const parsed = readSrt(raw)
  assert.equal(parsed.cues[0].text, dialogue.join('\n'))
  assert.equal(serialize(parsed.lines, parsed.cues), raw)
})

test('each of the eight time fields stays in the right place, even beside SRT coordinates', () => {
  const videoTime = (h, m, s, ms) => ((h * 60 + m) * 60 + s) * 1000 + ms
  const start = videoTime(12, 34, 56, 789)
  const end = videoTime(98, 54, 32, 10)
  for (const separator of ['-->', ' --> ', '\t-->\t']) {
    for (const trailing of ['', ' X1:10 X2:700 Y1:130 Y2:210']) {
      const raw = '\ufeff  23\r\n 12:34:56,789' + separator + '98:54:32,010' + trailing + '\ncaption'
      const parsed = readSrt(raw)
      assert.equal(parsed.cues[0].start, start)
      assert.equal(parsed.cues[0].end, end)
      assert.equal(serialize(parsed.lines, parsed.cues), raw)
      assert.equal(serialize(parsed.lines, parsed.cues, 1), raw.replace(',789', ',790').replace(',010', ',011'))
    }
  }
})

test('each clock is independently validated even when the other clock and position fields are legal', () => {
  const clocks = ['12:30:00,009', '70:31:12,110']
  for (const index of [0, 1]) {
    for (const broken of ['24:60:00,123', '45:00:60,000', '22:59:58.1000', '22:51:35,10', '000:00:00,000']) {
      const line = clocks.with(index, broken).join(' --> ') + ' X1:0 X2:9 Y1:4 Y2:30'
      const text = '1\n00:00:00,000 --> 00:00:00,020\nfirst\n\n2\n' + line + '\nlast'
      assert.throws(() => readSrt(text), /SRT line 6 needs HH:MM:SS,mmm/)
    }
  }
})

test('integer or decimal position fields survive in any order, including partial sets', () => {
  function* subsets(values) {
    yield []
    for (const first of values) {
      for (const tail of subsets(values.filter(v => v !== first))) yield [first, ...tail]
    }
  }
  let tested = 0
  for (const fields of subsets(['X1:1.5', 'X2:080.000', 'Y1:0', 'Y2:99'])) {
    const suffix = fields.length ? ' \t' + fields.join('  ') + '  ' : ''
    const raw = '\uFEFF007\r\n ' + time + suffix + '\n<i>X1:1.5</i>\r\n'
    const { lines, cues } = readSrt(raw)
    assert.deepEqual(cues.map(span), [[1000, 2000]])
    for (const delta of [0, 100, -125]) {
      const expected = raw.replace(time, stamp(1000 + delta) + ' --> ' + stamp(2000 + delta))
      assert.deepEqual(Buffer.from(serialize(lines, cues, delta)), Buffer.from(expected))
    }
    tested++
  }
  assert.equal(tested, 65)
})

test('invalid position fields still fail on the timing line', () => {
  for (const suffix of ['X3:1', 'Y0:2', 'X1:-1', 'X1:1.', 'X1:1e2', 'X1:1.5px', 'X1:bad',
    'X1:0 X2:3 Y1:4 Y2:5 X1:2', 'X1:0 --> 00:00:03,000', '10:00:00,000']) {
    assert.throws(() => readSrt(document.replace(time, time + ' ' + suffix)), /SRT line 2/)
  }
})

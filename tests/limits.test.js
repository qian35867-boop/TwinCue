const { test } = require('node:test')
const assert = require('node:assert/strict')
const { bestClock, analyzeTiming, stamp, calibrate, readSrt } = require('../sync')
const { studio, clip, srt, spans } = require('./test_fixture')

// Independent feasibility test. For a slope to work, the three allowed intervals for the offset
// must intersect. Eliminate the offset pairwise and intersect the resulting open intervals of slopes.
// Use integer cross-products, even for times near the limits. Require forward motion and ignore unmarked
// lines here. Extra constraints can raise the real minimum but must never make the bound unsafe.
function attainable(starts, times, tolerance) {
  if (tolerance < 0) return false
  const width = 2n * BigInt(tolerance) + 1n
  const intervals = [[0, 1], [1, 2], [0, 2]].map(([i, j]) => {
    const dx = BigInt(starts[j] - starts[i]), dy = BigInt(times[j] - times[i])
    return { min: dy - width, max: dy + width, dx }
  })
  return intervals.every(a =>
    a.max > 0n && intervals.every(b => a.min * b.dx < b.max * a.dx))
}

function compare(starts, times) {
  const input = starts.map(start => ({ start })), marks = times.map((t, i) => [i, t])
  const got = bestClock(input, marks).cost
  assert.ok(Number.isSafeInteger(got) && got >= 0)
  assert.equal(attainable(starts, times, got - 1), false)
  assert.equal(attainable(starts, times, got), true)
  return got
}

test('an independent positive-speed search agrees on 24,010 triples including half-millisecond ties', () => {
  for (let a = 1; a <= 7; a++) for (let b = 1; b <= 7; b++) {
    for (let x = 0; x < 7; x++) for (let y = 0; y < 10; y++) for (let z = 0; z < 7; z++)
      compare([0, a, a + b], [x, y, z])
  }
})

test('a backward sequence can lie on a straight line and still require a large correction', () => {
  assert.equal(compare([0, 1, 2], [10, 5, 0]), 5) // The entire span is reversed.
  assert.equal(compare([0, 2, 3], [9, 3, 0]), 5) // 4.5 ms rounds up.
  assert.equal(compare([0, 2, 3], [7, 7, 7]), 0) // Forward predictions can round to a tie.
  assert.equal(compare([0, 1, 2], [7, 0, 1]), 4) // Largest drop comes first.
  assert.equal(compare([0, 1, 2], [1, 2, 0]), 1) // Largest drop comes last.
})

test('a genuinely increasing pair of pins can have an out-of-order independent observation', () => {
  const cues = [0, 1000, 2000].map(start => ({ start, end: start + 200 }))
  const pins = [[1, 3000], [2, 3100]]
  const check = [0, 4001]
  const adjusted = calibrate(cues, pins).cues
  const report = analyzeTiming(cues, adjusted, pins, [check])
  assert.equal(report.lowerBound, 501)
  assert.equal(report.witness, check)
  assert.deepEqual(report.errors, [-1101])
})

test('half-up SRT rounding, very long tracks and near-cancellation stay exact', () => {
  assert.equal(compare([0, 1, 2], [0, 2, 2]), 1)
  assert.equal(compare([0, 1, 3], [0, 1, 1]), 0)
  assert.equal(compare([0, 1, 3], [0, 2, 1]), 1)
  const last = 359999990
  for (const delta of [-3, -2, -1, 0, 1, 2, 3])
    for (const ms of [-2, -1, 0, 1, 2]) compare([0, last - 7, last], [1, last - 7 + delta, last + ms])
  assert.equal(compare([0, last - 1, last], [0, 0, last - 1]), 179999994)
})

test('which two of the same three marks are pins cannot change their lower bound', () => {
  const cues = [{ start: 11000 }, { start: 18000 }, { start: 3000 }]
  const marks = [[0, 8000], [1, 14000], [2, 2000]]
  for (const a of marks) for (const b of marks) if (a !== b) {
    const c = marks.find(p => p !== a && p !== b)
    assert.equal(bestClock(cues, [a, b, c]).cost, 200)
  }
})

function demo(cut = true) {
  const ui = studio()
  ui.ready()
  ui.first.click()
  ui.last.click()
  ui.middle.click()
  ui.cut.checked = cut
  ui.cut.onchange()
  return ui
}

async function open(starts, length = 250) {
  const content = starts.map((t, i) => [i + 1, stamp(t) + ' --> ' + stamp(t + length), 'Line ' + (i + 1)].join('\n'))
  const ui = studio()
  await ui.choose(ui.file, srt(content.join('\n\n')))
  await ui.choose(ui.media, clip)
  ui.ready(360000)
  return ui
}

function mark(ui, i, button, ms) {
  ui.rows.children[i].click()
  ui.player.currentTime = ms / 1000
  ui.player.ontimeupdate()
  assert.equal(ui[button].disabled, false)
  ui[button].click()
}

test('only valid pairs with an incompatible third mark can show a positive bound', () => {
  const ui = demo(false)
  assert.doesNotMatch(ui.reading.textContent, /≥/)
  ui.cut.checked = true
  ui.cut.onchange()
  assert.match(ui.reading.textContent, /≥200 ms/)
  assert.match(ui.reading.textContent, /400 ms late/)
  const proof = ui.reading.textContent
  ui.audition('Original')
  assert.equal(ui.reading.textContent, proof)
  ui.undo.click()
  assert.doesNotMatch(ui.reading.textContent, /≥/)
  ui.last.click()
  assert.equal(ui.reading.textContent, proof)
  ui.reset.click()
  assert.doesNotMatch(ui.reading.textContent, /≥/)
  ui.undo.click()
  assert.equal(ui.reading.textContent, proof)
  mark(ui, 0, 'b', 2200)
  assert.doesNotMatch(ui.reading.textContent, /≥/)
  assert.ok(ui.save.disabled)
  ui.undo.click()
  assert.equal(ui.reading.textContent, proof)
  ui.demo.click()
  assert.doesNotMatch(ui.reading.textContent, /≥/)
})

test('extrapolating across nine pin spans never turns an outside miss of 400 ms into a claim of 200 ms', async () => {
  const ui = await open([11000, 2000, 3000])
  mark(ui, 2, 'b', 3000)
  mark(ui, 1, 'a', 2000)
  mark(ui, 0, 'check', 10600)
  assert.match(ui.reading.textContent, /400 ms late/)
  assert.match(ui.reading.textContent, /≥22 ms/)
  mark(ui, 0, 'check', 11000)
  assert.doesNotMatch(ui.reading.textContent, /≥/)
})

test('an interior check raises the exact minimum from 200 to 209 ms until repaired', async () => {
  const ui = await open([2000, 2500, 3000, 12000, 14000])
  mark(ui, 0, 'a', 2000)
  mark(ui, 2, 'b', 3000)
  mark(ui, 1, 'check', 2600)
  mark(ui, 3, 'check', 11600)
  mark(ui, 4, 'check', 14000)
  assert.match(ui.reading.textContent, /Worst #4 · 400 ms late/)
  assert.match(ui.reading.textContent, /≥209 ms/)
  mark(ui, 1, 'check', 2500)
  assert.match(ui.reading.textContent, /≥200 ms/)
  mark(ui, 3, 'check', 12000)
  assert.doesNotMatch(ui.reading.textContent, /≥/)
})

test('a check sharing a pin start is excluded, then recovered on undo', async () => {
  const ui = await open([3000, 11000, 11000, 18000])
  mark(ui, 0, 'a', 2000)
  mark(ui, 3, 'b', 14000)
  mark(ui, 1, 'check', 8000)
  assert.match(ui.reading.textContent, /≥200 ms/)
  mark(ui, 2, 'b', 8000)
  assert.doesNotMatch(ui.reading.textContent, /≥/)
  ui.undo.click()
  assert.match(ui.reading.textContent, /≥200 ms/)
})

test('neither clipping nor ties-to-even can be substituted in the timing proof', () => {
  // A clock that clips at zero is no longer affine. Reject it before rounding any start.
  const starts = [0, 1, 2], clipped = starts.map(t => Math.max(0, 2 * t - 2))
  assert.deepEqual(clipped, [0, 0, 2])
  assert.equal(compare(starts, clipped), 1)
  const cues = starts.map(start => ({ start, end: start + 4 }))
  assert.throws(() => calibrate(cues, [[1, 0], [2, 2]]), /before zero/)
  // At 1.5, 2.5 and 3.5 ms, ties-to-even would hit all three observations below.
  assert.equal(compare(starts, [2, 2, 4]), 1)
  assert.deepEqual([1.5, 2.5, 3.5].map(Math.round), [2, 3, 4])
})

function noCopy(ui) {
  assert.ok(ui.balance.hidden && ui.balance.disabled)
  const n = ui.downloads.length
  ui.balance.click()
  assert.equal(ui.downloads.length, n)
}

async function download(ui, button) {
  const before = ui.downloads.length
  assert.equal(ui[button].disabled, false)
  ui[button].click()
  assert.equal(ui.downloads.length, before + 1)
  const { name, blob } = ui.downloads.at(-1)
  const text = await blob.text()
  return { name, text, times: spans(readSrt(text).cues), blob }
}

test('a second download reaches the proof and leaves the preview, original export and undo stack intact', async () => {
  const ui = demo()
  const normal = await download(ui, 'save')
  assert.equal(normal.name, 'Beacon Cut.synced.srt')
  assert.deepEqual(normal.times, [[2000, 3680], [8400, 10080], [14000, 15680]])
  const state = () => [ui.player.currentTime, ui.a.textContent, ui.b.textContent, ui.reading.textContent,
    ui.replay.textContent, ui.rows.children[1].lastChild.textContent, ui.tab('Original')?.attributes['aria-pressed'] === 'true', ui.status.textContent, ui.track.cues.slice()]
  assert.match(ui.status.textContent, /Time scale 0.800000/)
  assert.match(ui.balance.textContent, /-200 ms.*2\/3 worse/)
  assert.equal(ui.balance.hidden, false)
  ui.audition('Original')
  const before = state(), cue = ui.track.cues[0]
  const copy = await download(ui, 'balance')
  assert.equal(copy.name, 'Beacon Cut.balanced.srt')
  assert.equal(copy.blob.type, 'application/x-subrip')
  assert.deepEqual(copy.times, [[1800, 3480], [8200, 9880], [13800, 15480]])
  assert.equal((await download(ui, 'save')).text, normal.text)
  assert.deepEqual(state(), before)
  assert.equal(cue, ui.track.cues[0])
  ui.undo.click()
  assert.equal(ui.b.textContent, 'Set B')
  noCopy(ui)
  ui.undo.click()
  assert.ok(ui.undo.disabled)
  noCopy(ui)
})

test('a missing or invalid pair, empty checks, exact timing or a reset cannot offer a stale copy', async () => {
  const ui = demo(false)
  noCopy(ui)
  ui.cut.checked = true
  ui.cut.onchange()
  assert.equal(ui.balance.hidden, false)
  ui.reset.click()
  noCopy(ui)
  ui.undo.click()
  mark(ui, 0, 'b', 2000)
  noCopy(ui)
  ui.undo.click()
  mark(ui, 1, 'a', 8000)
  noCopy(ui)
  ui.undo.click()
  await ui.choose(ui.file, srt('bad'))
  assert.match(ui.status.textContent, /unchanged/i)
  assert.equal(ui.balance.hidden, false)
  await ui.choose(ui.file, srt())
  noCopy(ui)
  ui.demo.click()
  ui.ready()
  ui.first.click()
  ui.last.click()
  ui.cut.checked = true
  ui.cut.onchange()
  await ui.choose(ui.media, clip)
  noCopy(ui)
})

test('a five-millisecond extrapolation can beat a ten-millisecond shift, so the copy cannot claim the limit', async () => {
  const ui = await open([0, 100, 200], 50)
  mark(ui, 0, 'a', 100)
  mark(ui, 1, 'b', 200)
  mark(ui, 2, 'check', 320)
  assert.match(ui.reading.textContent, /≥5 ms/)
  assert.match(ui.balance.textContent, /\+10 ms.*2\/3 worse/)
  assert.doesNotMatch(ui.balance.textContent, /limit|best/i)
  const copy = await download(ui, 'balance')
  assert.deepEqual(copy.times.map(pair => pair[0]), [110, 210, 310])
  const normal = await download(ui, 'save')
  assert.deepEqual(normal.times.map(pair => pair[0]), [100, 200, 300])
  assert.equal(ui.refit.hidden, false)
  assert.match(ui.refit.textContent, /5 ms/)
  const better = await download(ui, 'refit')
  assert.equal(better.name, 'trial.refit.srt')
  assert.deepEqual(better.times, [[95, 150], [205, 260], [315, 370]])
  assert.equal((await download(ui, 'save')).text, normal.text)
  assert.equal((await download(ui, 'balance')).text, copy.text)
})

test('a verified refit is invalidated on exclusion, deletion, undo or replacement, never by downloads', async () => {
  const ui = await open([0, 100, 200], 50)
  const unavailable = () => {
    const saved = ui.downloads.length
    assert.equal(ui.refit.hidden, true)
    assert.equal(ui.refit.disabled, true)
    ui.refit.click()
    assert.equal(ui.downloads.length, saved)
  }
  unavailable()
  mark(ui, 0, 'a', 100)
  mark(ui, 1, 'b', 200)
  unavailable()
  mark(ui, 2, 'check', 320)
  const best = await download(ui, 'refit')
  const normal = await download(ui, 'save')
  ui.skip.checked = true
  ui.skip.onchange()
  unavailable()
  ui.skip.checked = false
  ui.skip.onchange()
  assert.equal((await download(ui, 'refit')).text, best.text)
  ui.check.onclick({ shiftKey: true })
  unavailable()
  mark(ui, 2, 'check', 280)
  assert.deepEqual((await download(ui, 'refit')).times, [[105, 150], [195, 240], [285, 330]])
  ui.undo.click()
  unavailable()
  mark(ui, 1, 'b', 200)
  assert.equal((await download(ui, 'save')).text, normal.text)
  await ui.choose(ui.file, srt(best.text))
  unavailable()
  assert.equal(ui.rows.children.length, 3)
})

test('an integer shift after rounding and a fractional shift before rounding can have different maxima', async () => {
  const ui = await open([0, 10, 20], 4)
  mark(ui, 0, 'a', 10)
  mark(ui, 2, 'b', 35)
  mark(ui, 1, 'check', 20)
  assert.match(ui.reading.textContent, /≥1 ms/)
  assert.match(ui.balance.textContent, /-1 ms/)
  assert.doesNotMatch(ui.balance.textContent, /limit|best/i)
  assert.deepEqual((await download(ui, 'balance')).times.map(pair => pair[0]), [9, 22, 34])
  assert.deepEqual([10, 22.5, 35].map(t => Math.round(t - 1.25)), [9, 21, 34])
})

test('a zero optimum at a different speed does not mask a useful shift of the pinned export', async () => {
  const ui = await open([1000, 1100, 11000])
  mark(ui, 0, 'a', 1000)
  mark(ui, 1, 'b', 1100)
  mark(ui, 2, 'check', 10980)
  assert.doesNotMatch(ui.reading.textContent, /≥/)
  assert.match(ui.balance.textContent, /-10 ms/)
  assert.doesNotMatch(ui.balance.textContent, /limit|best/i)
  assert.equal((await download(ui, 'balance')).times[2][0], 10990)
})

test('one millisecond on either side and symmetric misses never cause a needless shift', async () => {
  const ui = await open([1000, 2000, 3000, 4000])
  mark(ui, 0, 'a', 1000)
  mark(ui, 3, 'b', 4000)
  for (const error of [1, -1, 0]) {
    mark(ui, 1, 'check', 2000 - error)
    noCopy(ui)
  }
  mark(ui, 1, 'check', 1700)
  for (const ms of [3299, 3300, 3301]) {
    mark(ui, 2, 'check', ms)
    noCopy(ui)
  }
})

test('inspect every start and end, including unmarked cues, and never clip to a file boundary', async () => {
  for (const [extra, legal] of [[0, 0], [199, -199], [200, -200], [359999550, 199], [359999549, 200], [359999749, 0]]) {
    const ui = await open([1000, extra, 2000, 3000])
    const shift = extra < 1000 ? -200 : 200
    mark(ui, 0, 'a', 1000)
    mark(ui, 3, 'b', 3000)
    mark(ui, 2, 'check', 2000 + shift * 2)
    assert.match(ui.reading.textContent, /≥200 ms/)
    assert.equal(ui.save.disabled, false)
    if (!legal) noCopy(ui)
    else {
      const copy = await download(ui, 'balance')
      assert.deepEqual(copy.times[1], [extra + legal, extra + 250 + legal])
      assert.equal(copy.times[0][0], 1000 + legal)
      assert.equal(copy.times[3][1], 3250 + legal)
      assert.equal(ui.tab('Shift').textContent, 'Shift · ' + (400 - Math.abs(legal)) + ' ms')
    }
  }
})

test('a copy changes only the timestamp fields, and an imported copy keeps a single export suffix', async () => {
  const input = '\uFEFF07\r\n  00:00:03,000 -->   00:00:04,000 X1:0 X2:10 Y1:2 Y2:9\r\n<b>One</b>\n\n' +
    '3\n00:00:11,000-->00:00:12,000\nTwo &\r\na second line.\r\n\r\n' +
    '00:00:18,000 --> 00:00:19,000\nThree\n'
  const ui = studio()
  await ui.choose(ui.media, clip)
  ui.ready()
  await ui.choose(ui.file, new File([input], 'copy.synced.srt'))
  mark(ui, 0, 'a', 2000)
  mark(ui, 2, 'b', 14000)
  mark(ui, 1, 'check', 8000)
  const saved = await download(ui, 'balance')
  assert.equal(saved.name, 'copy.balanced.srt')
  const expected = input.replace('03,000', '01,800').replace('04,000', '02,600').replace('11,000', '08,200')
    .replace('12,000', '09,000').replace('18,000', '13,800').replace('19,000', '14,600')
  assert.deepEqual(Buffer.from(await saved.blob.arrayBuffer()), Buffer.from(expected))
  await ui.choose(ui.file, new File([saved.blob], saved.name))
  noCopy(ui)
  mark(ui, 0, 'a', 1800)
  mark(ui, 2, 'b', 13800)
  mark(ui, 1, 'check', 8000)
  assert.equal((await download(ui, 'save')).name, 'copy.synced.srt')
  assert.equal((await download(ui, 'balance')).name, saved.name)
})

test('the six-bell copy reaches the limit but makes five marks worse, including both pins', async () => {
  const file = require('node:path').join(__dirname, '../docs/six-bells.srt')
  const ui = studio()
  await ui.choose(ui.file, srt(require('node:fs').readFileSync(file, 'utf8')))
  await ui.choose(ui.media, clip)
  ui.ready()
  const heard = [2000, 8000, 8420, 14000, 14420, 14840]
  mark(ui, 0, 'a', 2000)
  mark(ui, 3, 'b', 14000)
  const before = await download(ui, 'save')
  for (const i of [1, 5, 2, 4]) {
    mark(ui, i, 'check', heard[i])
    if (i === 1 || i === 5) noCopy(ui)
  }
  assert.match(ui.balance.textContent, /-200 ms.*5\/6 worse/)
  assert.equal((await download(ui, 'save')).text, before.text)
  const copy = await download(ui, 'balance')
  assert.deepEqual(copy.times.map(([t], i) => t - heard[i]), [-200, -200, 200, -200, -200, -200])
  mark(ui, 2, 'check', 8820)
  noCopy(ui)
})

test('all 625 signed error pairs agree with brute force over 49 offsets, ties and changed-mark counts', async () => {
  const ui = await open([1000, 2000, 3000, 4000])
  mark(ui, 0, 'a', 1000)
  mark(ui, 3, 'b', 4000)
  const candidates = Array.from({ length: 49 }, (_, i) => i - 24)
  for (let x = -12; x <= 12; x++) for (let y = -12; y <= 12; y++) {
    mark(ui, 1, 'check', 2000 - x)
    mark(ui, 2, 'check', 3000 - y)
    const prior = [0, x, y, 0]
    const peak = move => Math.max(...prior.map(e => Math.abs(e + move)))
    const best = candidates.slice().sort((a, b) => peak(a) - peak(b) || Math.abs(a) - Math.abs(b))[0]
    if (best === 0) {
      noCopy(ui)
      continue
    }
    const copy = await download(ui, 'balance')
    assert.deepEqual(copy.times, [1000, 2000, 3000, 4000].map(t => [t + best, t + best + 250]))
    const worse = prior.filter(e => Math.abs(e + best) > Math.abs(e)).length
    assert.ok(ui.balance.textContent.includes(worse + '/4 worse'))
    assert.equal(ui.tab('Shift').textContent, 'Shift · ' + peak(best) + ' ms')
    const limit = Number(ui.reading.textContent.match(/≥(\d+)/)?.[1] || 0)
    assert.ok(limit <= peak(best))
    assert.ok(limit <= peak(best), 'A legal shift cannot beat the theoretical limit')
  }
})

test('a short clip does not change valid SRT timestamps or silently crop the last cue', async () => {
  const ui = await open([1000, 2000, 3000, 21500])
  ui.player.duration = 20
  ui.player.ondurationchange({ type: 'durationchange' })
  mark(ui, 0, 'a', 1000)
  mark(ui, 2, 'b', 3000)
  mark(ui, 1, 'check', 2300)
  const normal = await download(ui, 'save'), copy = await download(ui, 'balance')
  assert.deepEqual(normal.times[3], [21500, 21750])
  assert.deepEqual(copy.times[3], [21650, 21900])
})

// The analysis does not need a player, document or download sink. Use an identity fit so
// the signed misses can be read directly from the supplied sound times.
const cue = start => ({ start, end: start + 100 })
const starts = [1000, 2000, 3000, 4000].map(cue)
const endpoints = [[0, 1000], [3, 4000]]

test('analysis distinguishes raw, shifted and invalid tracks without changing its inputs', () => {
  const samples = [[1, 1899]], before = structuredClone([starts, endpoints, samples])
  for (const pins of [[], [null, null], [endpoints[0], null], [null, endpoints[1]]]) {
    const adjusted = calibrate(starts, pins).cues
    const report = analyzeTiming(starts, adjusted, pins, samples)
    assert.deepEqual(report, { errors: [101], worstAt: 0, lowerBound: null, witness: null, copy: null })
  }
  const invalid = analyzeTiming(starts, null, endpoints, samples)
  assert.deepEqual(invalid, { errors: [101], worstAt: 0, lowerBound: null, witness: null, copy: null })
  const shifted = calibrate(starts, [[0, 800]]).cues
  assert.deepEqual(analyzeTiming(starts, shifted, [[0, 800]], samples).errors, [-99])
  assert.deepEqual([starts, endpoints, samples], before)
})

test('equal magnitudes keep the newest sample and preserve the direction of both errors', () => {
  for (const samples of [[[2, 3101], [1, 1899]], [[1, 1899], [2, 3101]]]) {
    const result = analyzeTiming(starts, starts, endpoints, samples)
    assert.equal(result.worstAt, 0)
    assert.deepEqual(result.errors, samples.map(([i, heard]) => starts[i].start - heard))
    assert.equal(result.copy, null)
  }
})

test('an odd span chooses the smaller move, counts both pins and matches the bound', () => {
  const report = analyzeTiming(starts, starts, endpoints, [[1, 1899]])
  assert.deepEqual(report, {
    errors: [101], worstAt: 0, lowerBound: 51, witness: [1, 1899], copy: { delta: -50, max: 51, worsened: 2 }
  })
  const early = analyzeTiming(starts, starts, endpoints, [[2, 3101]])
  assert.deepEqual(early.copy, { delta: 50, max: 51, worsened: 2 })
})

test('the empty set, exact checks and ties with the original file never propose a zero shift', () => {
  const empty = analyzeTiming(starts, starts, endpoints, [])
  assert.deepEqual(empty, { errors: [], worstAt: -1, lowerBound: 0, witness: null, copy: null })
  for (const sample of [[[1, 2000]], [[2, 2999]], [[1, 2002], [2, 2997]]]) {
    assert.equal(analyzeTiming(starts, starts, endpoints, sample).copy, null)
  }
})

test('a distant check can give a zero bound and still allow a useful nonzero shift', () => {
  const cues = [1000, 1001, 11000].map(cue)
  const report = analyzeTiming(cues, cues, [[0, 1000], [1, 1001]], [[2, 10980]])
  assert.equal(report.lowerBound, 0)
  assert.deepEqual(report.copy, { delta: -10, max: 10, worsened: 2 })
})

test('unmarked cues control copy safety, including the exact zero and 100 hour edges', () => {
  for (const [extra, heard, delta] of [[50, 1899, -50], [49, 1899, -49],
    [359999849, 2101, 50], [359999850, 2101, 49]]) {
    const cues = starts.concat(cue(extra))
    const report = analyzeTiming(cues, cues, endpoints, [[1, heard]])
    assert.equal(report.lowerBound, 51)
    assert.equal(report.copy?.delta ?? null, delta)
  }
})

test('undo removes the shifted offer and cannot trigger the previous download', async () => {
  const ui = studio()
  const empty = () => {
    const previous = ui.downloads.length
    assert.ok(ui.balance.hidden && ui.balance.disabled)
    assert.equal(ui.balance.textContent, '')
    assert.equal(ui.balance.value, '')
    ui.balance.click()
    assert.equal(ui.downloads.length, previous)
  }
  ui.ready()
  empty()
  ui.first.click()
  empty()
  ui.last.click()
  empty()
  ui.cut.checked = true
  ui.cut.onchange()
  const pinned = await download(ui, 'save')
  const moved = await download(ui, 'balance')
  assert.deepEqual(moved.times, pinned.times.map(pair => pair.map(t => t - 200)))
  ui.undo.click()
  empty()
})

// Simulate a runtime with a small argument limit without relying on a particular engine's stack.
function limitedMath() {
  const math = Object.create(Math)
  for (const key of ['min', 'max']) {
    math[key] = (...values) => {
      if (values.length > 4096) throw RangeError('too many arguments')
      return Math[key](...values)
    }
  }
  return math
}

test('12,000 cues with unknown duration never expand a full track into a function call', async () => {
  const ui = studio('', limitedMath())
  const data = Array.from({ length: 12000 }, (_, i) => {
    const start = i * 1000
    return [i + 1, stamp(start) + ' --> ' + stamp(start + 800), 'Line ' + (i + 1)].join('\n')
  })
  await ui.choose(ui.file, srt(data.join('\n\n')))
  await ui.choose(ui.media, clip)
  ui.ready(Infinity)
  assert.equal(Math.round(ui.track.cues.at(-1).endTime * 1000), 11999800)
  ui.player.currentTime = 0.25
  ui.a.click()
  assert.equal(Math.round(ui.track.cues.at(-1).endTime * 1000), 12000050)
  assert.equal(ui.save.disabled, false)
  ui.player.currentTime = 12000
  ui.near.click()
  assert.equal(Number(ui.page.value), 11950)
  assert.equal(ui.rows.children[49].attributes['aria-pressed'], 'true')
  ui.player.currentTime = 100.75 // Equidistant from adjusted starts 100.25 and 101.25.
  ui.near.click()
  assert.equal(Number(ui.page.value), 100)
  assert.equal(ui.rows.children[0].attributes['aria-pressed'], 'true')
  ui.player.duration = 42
  ui.player.ondurationchange()
  assert.equal(ui.save.disabled, false)
  assert.equal(ui.track.cues.length, 12000)
})

test('analyzeTiming needs only small function calls for 12,000 checks, empty data and reversals', () => {
  const { readFileSync } = require('node:fs')
  const { runInNewContext } = require('node:vm')
  const js = readFileSync(require.resolve('../sync'), 'utf8')
  const restricted = runInNewContext(js + '\nanalyzeTiming', { Math: limitedMath() })

  function verify(cues, pins, checks) {
    const fit = calibrate(cues, pins).cues
    const actual = restricted(cues, fit, pins, checks)
    // Cross-realm objects have different prototypes. Clone both into this test's realm.
    assert.deepEqual(structuredClone(actual), structuredClone(analyzeTiming(cues, fit, pins, checks)))
    return actual
  }

  // Deliberately go two past the UI file limit so all 12,000 entries are independent checks.
  const cues = Array.from({ length: 12002 }, (_, i) => ({ start: i * 1000, end: i * 1000 + 900 }))
  const pins = [[0, 0], [12001, 12001000]]
  const checks = cues.slice(1, -1).map(({ start }, i) => [i + 1, start + (i % 3 ? 500 : -200)])
  const large = verify(cues, pins, checks)
  assert.equal(large.errors.length, 12000)
  assert.equal(large.worstAt, 1)
  assert.equal(large.copy.delta, 150)
  assert.equal(large.copy.worsened, 4002)
  assert.ok(large.oneOut > 0)
  const empty = verify(cues, pins, [])
  assert.equal(empty.worstAt, -1)
  assert.equal(empty.lowerBound, 0)
  assert.equal(empty.copy, null)

  const five = [0, 50, 100, 10000, 10001].map(start => ({ start, end: start + 30 }))
  const crossing = verify(five, [[0, 0], [2, 100]], [[1, 110], [3, 10099], [4, 10000]])
  assert.equal(crossing.oneOut, 30)
  assert.equal(crossing.recheck, undefined)
})

test('a smaller safe shift improves a file where centering would push a pin before zero', () => {
  const cues = [100, 1100, 2100].map(cue)
  const report = analyzeTiming(cues, cues, [[0, 100], [2, 2100]], [[1, 700]])
  assert.deepEqual(report.copy, { delta: -100, max: 300, worsened: 2 })
})

test('file-constrained copies match an exhaustive search over legal shifts at both boundaries', () => {
  const pins = [[0, 1000], [3, 4000]]
  for (const edge of [0, 1, 2, 4, 11, 16]) {
    const cues = [1000, 2000, 3000, 4000, edge, 359999899 - edge].map(cue)
    for (let x = -30; x <= 30; x += 2) {
      for (let y = -29; y <= 30; y += 3) {
        const loss = d => Math.max(Math.abs(d), Math.abs(x + d), Math.abs(y + d))
        const shifts = Array.from({ length: 2 * edge + 1 }, (_, i) => i - edge)
        shifts.sort((a, b) => loss(a) - loss(b) || Math.abs(a) - Math.abs(b))
        const { copy } = analyzeTiming(cues, cues, pins, [[1, 2000 - x], [2, 3000 - y]])
        assert.equal(copy?.delta ?? 0, shifts[0])
        assert.equal(copy?.max ?? loss(0), loss(shifts[0]))
      }
    }
  }
})

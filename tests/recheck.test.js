// Verify the suggested replay using an independent intersection of possible speed intervals.
// Run with node --test tests/recheck.test.js. No video, network or third-party code is needed.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { analyzeTiming, calibrate, minimumMiss, readSrt, stamp } = require('../sync')
const { studio, clip, srt } = require('./test_fixture')
const { fits } = require('./test_speed_window')

function scenario(starts, heard, a = 0, b = starts.length - 1) {
  const cues = starts.map(start => ({ start, end: start + 30 }))
  const marks = heard.map((sound, i) => [i, sound])
  const pins = [marks[a], marks[b]]
  const checks = marks.filter(m => !pins.includes(m))
  const fit = calibrate(cues, pins).cues
  return { cues, marks, pins, checks, fit, report: analyzeTiming(cues, fit, pins, checks) }
}

test('a late pin makes the largest miss look like a problem with cue three', () => {
  const starts = [2000, 8000, 8420, 14000]
  const heard = [2000, 8000, 8420, 15000]
  for (const [a, b] of [[0, 3], [3, 0]]) {
    const { report, marks, cues, fit, pins, checks } = scenario(starts, heard, a, b)
    assert.deepEqual(report.errors, [500, 535])
    assert.equal(report.worstAt, 1)
    assert.equal(report.lowerBound, 268)
    assert.equal(report.witness, marks[2])
    assert.deepEqual(report.recheck, { mark: marks[3], floor: 35 })
    const reversed = analyzeTiming(cues, fit, pins, checks.toReversed())
    assert.deepEqual(reversed.recheck, report.recheck)
    assert.equal(fits(cues, marks.slice(0, 3), 0), true)
    assert.equal(fits(cues, marks.slice(1), 34), false)
    assert.equal(fits(cues, marks.slice(1), 35), true)
  }
})

test('the first pin can need attention even when the pins were recorded in reverse order', () => {
  const starts = [2000, 8000, 8420, 14000]
  const { report, marks } = scenario(starts, [1000, 8000, 8420, 14000], 3, 0)
  assert.equal(report.recheck.mark, marks[0])
  assert.ok(report.recheck.floor >= 2)
})

test('two zero alternatives stay ambiguous, even when the pins trade places', () => {
  // The second observation was marked at the same sound as the first.
  // Dropping either #1 or #2 leaves no positive three-point bound.
  for (const [a, b] of [[0, 3], [3, 0]]) {
    const { report, cues, marks } = scenario([0, 1, 2, 3], [0, 0, 2, 3], a, b)
    assert.equal(report.lowerBound, 1)
    assert.equal(report.oneOut, 0)
    assert.equal(report.recheck, undefined)
    assert.ok(fits(cues, marks.slice(1), 0))
    assert.ok(fits(cues, marks.filter((_, i) => i !== 1), 0))
  }
})

test('the optimal error with all four marks can exceed what the pins alone prove', () => {
  const { cues, marks, report } = scenario([100, 110, 120, 130], [100, 110, 128, 130], 0, 1)
  const floors = marks.map(m => minimumMiss(cues, ...marks.filter(other => other !== m)))
  assert.deepEqual(floors, [4, 4, 0, 2])
  assert.equal(minimumMiss(cues, marks[0], marks[1], marks[2]), 2)
  assert.equal(report.lowerBound, 4)
  assert.deepEqual(report.recheck, { mark: marks[2], floor: 2 })
  assert.equal(fits(cues, marks.slice(0, 3), 1), false)
  assert.equal(fits(cues, marks.slice(0, 3), 2), true)
})

test('the distant checks run backwards and prove a larger miss than the pins', () => {
  const starts = [0, 50, 100, 10000, 10001]
  const sounds = [0, 110, 100, 10099, 10000]
  const { cues, marks, checks, fit, pins } = scenario(starts, sounds, 0, 2)
  // Removing either far check can beat the 50 ms reversal.
  for (const [i, optimum] of [50, 50, 50, 30, 30].entries()) {
    const rest = marks.filter(m => m !== marks[i])
    assert.equal(fits(cues, rest, optimum - 1), false)
    assert.equal(fits(cues, rest, optimum), true)
  }
  for (const pair of [pins, pins.toReversed()]) {
    for (const first of checks) {
      const others = checks.filter(m => m !== first)
      for (const tail of [others, others.toReversed()]) {
        const observations = [first, ...tail]
        const snapshot = structuredClone(observations)
        const report = analyzeTiming(cues, fit, pair, observations)
        assert.deepEqual(observations, snapshot)
        assert.equal(report.witness, marks[3])
        assert.equal(report.lowerBound, 50)
        assert.equal(report.oneOut, 30)
        assert.equal(report.recheck, undefined)
      }
    }
  }
})

test('a full backward run matters even if no adjacent drop is large', () => {
  const starts = [0, 50, 100, 10000, 10001, 10002, 10003]
  const sounds = [0, 110, 100, 10099, 10070, 10041, 10012]
  const { cues, marks, report } = scenario(starts, sounds, 0, 2)
  // Each consecutive drop is only 29 ms, but the outer two checks differ by 87 ms.
  assert.equal(report.oneOut, 30)
  assert.equal(report.recheck, undefined)
  for (const mark of marks) {
    const others = marks.filter(m => m !== mark)
    assert.equal(fits(cues, others, 29), false)
  }
  assert.equal(fits(cues, marks.filter(m => m !== marks[3]), 30), true)
})

test('permuting five distant sounds keeps every reversal and detects conflicts even without one', () => {
  function* permutations(left) {
    if (left.length === 0) yield []
    for (const first of left) {
      for (const tail of permutations(left.filter(x => x !== first))) yield [first, ...tail]
    }
  }
  let checked = 0, strengthened = 0
  for (const far of permutations([10000, 10001, 10012, 10029, 10059])) {
    const starts = [0, 50, 100, 10000, 10001, 10002, 10003, 10004]
    const { report, marks, cues } = scenario(starts, [0, 110, 100, ...far], 0, 2)
    let reversal = 0
    for (let i = 0; i < far.length; i++) {
      for (let j = i + 1; j < far.length; j++) reversal = Math.max(reversal, far[i] - far[j])
    }
    const reversalFloor = Math.ceil(reversal / 2)
    assert.ok(report.oneOut >= reversalFloor)
    if (report.oneOut > reversalFloor) strengthened++
    if (report.oneOut > 0) {
      assert.equal(report.recheck, undefined)
      for (const mark of marks) {
        assert.equal(fits(cues, marks.filter(m => m !== mark), report.oneOut - 1), false)
      }
    }
    checked++
  }
  assert.equal(checked, 120)
  assert.ok(strengthened > 0)
})

test('a hull edge catches a distant speed change even with strictly increasing sounds', () => {
  const starts = [0, 50, 100, 10000, 10001, 10101]
  const sounds = [0, 90, 100, 10000, 10100, 10101]
  const { cues, marks, report } = scenario(starts, sounds, 0, 2)
  // The local pair alone cannot see the last three checks disagree.
  for (const check of marks.slice(3)) {
    assert.equal(minimumMiss(cues, marks[0], marks[2], check), 0)
  }
  assert.equal(minimumMiss(cues, marks[0], marks[4], marks[5]), 50)
  assert.equal(report.oneOut, 20)
  assert.equal(report.recheck, undefined)
  for (const [i, cost] of [50, 50, 50, 50, 20, 49].entries()) {
    const rest = marks.filter(m => m !== marks[i])
    assert.equal(fits(cues, rest, cost - 1), false)
    assert.equal(fits(cues, rest, cost), true)
  }
})

test('a five-mark reversal appears in the editor and disappears when a far check is excluded', async () => {
  const starts = [0, 50, 100, 10000, 10001]
  const text = starts.map((t, i) =>
    [i + 1, stamp(t) + ' --> ' + stamp(t + 30), 'Sound ' + i].join('\n')).join('\n\n')
  const ui = studio()
  await ui.choose(ui.file, srt(text))
  await ui.choose(ui.media, clip)
  ui.ready()
  const taps = [[0, 0, 'a'], [2, 100, 'b'], [3, 10099, 'check'], [1, 110, 'check'], [4, 10000, 'check']]
  for (const [index, ms, button] of taps) {
    ui.rows.children[index].click()
    ui.player.currentTime = ms / 1000
    ui[button].click()
  }
  assert.equal(ui.listen.hidden, true)
  assert.match(ui.limit.textContent, /If any 1 mark is left out, one speed misses ≥30 ms/)
  ui.save.click()
  const before = await ui.downloads.at(-1).blob.text()
  ui.skip.checked = true
  ui.skip.onchange()
  assert.doesNotMatch(ui.limit.textContent, /If any 1 mark/)
  ui.skip.checked = false
  ui.skip.onchange()
  assert.match(ui.limit.textContent, /If any 1 mark is left out, one speed misses ≥30 ms/)
  ui.save.click()
  assert.equal(await ui.downloads.at(-1).blob.text(), before)
})

test('no suggestion when aligned, missing checks, missing a pin, invalid, or no single omission suffices', () => {
  const { cues, pins, checks, fit, report } = scenario([2000, 8000, 8420, 15000], [2000, 8000, 8420, 14000])
  assert.ok(report.recheck)
  for (const r of [
    analyzeTiming(cues, fit, pins, []),
    analyzeTiming(cues, fit, pins, checks.slice(0, 1)),
    analyzeTiming(cues, null, pins, checks),
    analyzeTiming(cues, calibrate(cues, [pins[0], null]).cues, [pins[0], null], checks),
    scenario([2, 8, 10, 14], [2, 8, 10, 14]).report,
    scenario([2, 8, 10, 15], [2, 8, 10, 14]).report, // A one-millisecond discrepancy can vanish on rounding.
    scenario([2000, 8000, 9420, 15000], [2000, 8000, 8420, 14000]).report
  ]) assert.equal(r.recheck, undefined)
})

test('an independent speed search rejects every competing single omission below the stated floor', t => {
  let seed = 578
  const random = n => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0
    return seed % n
  }
  let proposals = 0, pinCount = 0, omissions = 0
  for (let trial = 0; trial < 4800; trial++) {
    const size = 4 + random(6)
    const starts = Array.from({ length: size }, (_, i) => 10000 + i * 2000)
    const bad = random(size)
    const sounds = starts.map((start, i) =>
      start + (trial % 2 ? random(1801) - 900 : i === bad ? 500 : 0))
    const a = random(size)
    const b = (a + 1 + random(size - 1)) % size
    const { report, cues, marks, pins } = scenario(starts, sounds, a, b)
    if (trial % 2 === 0) assert.equal(report.recheck?.mark, marks[bad], 'isolated miss ' + trial)
    if (!report.recheck) continue

    proposals++
    const { mark, floor } = report.recheck
    if (pins.includes(mark)) pinCount++
    assert.ok(marks.includes(mark))
    const kept = marks.filter(m => m !== mark)
    assert.equal(report.oneOut, fits(cues, kept, 0) ? 0 : 1)
    assert.ok(floor >= 2 && floor <= report.lowerBound)
    assert.equal(fits(cues, marks.filter(m => m !== mark), 1), true, 'suggested omission ' + trial)

    for (const omitted of marks) {
      if (omitted === mark) continue
      const rest = marks.filter(m => m !== omitted)
      assert.equal(fits(cues, rest, floor - 1), false, 'trial ' + trial + ', omitted index ' + omitted[0])
      omissions++
    }
  }
  assert.ok(pinCount > 0 && pinCount < proposals)
  assert.ok(omissions >= 7200)
  t.diagnostic(proposals + ' suggestions, ' + pinCount + ' pins, ' + omissions + ' alternative omissions')
})

test('the full 12,000-mark path keeps a single near-limit pin distinct from the worst check', () => {
  const starts = Array.from({ length: 12000 }, (_, i) => 10000 + i * 30000)
  const sounds = starts.with(-1, starts.at(-1) + 2000)
  const { report, marks } = scenario(starts, sounds)
  assert.equal(report.recheck.mark, marks.at(-1))
  assert.notEqual(report.witness, report.recheck.mark)
  assert.ok(report.recheck.floor >= 2)
})

test('Compare stays editable when the original cue and its measured sound are the same instant', () => {
  const ui = studio('?pin')
  ui.ready()
  const report = [ui.reading, ui.limit, ui.listen, ui.balance]
  const before = report.map(node => node.textContent)
  const controls = [ui.a, ui.b, ui.check]
  ui.original.checked = true
  ui.original.onchange()

  // First click selects the recorded sound. Neither side is a prediction at this exact instant.
  for (let i = 0; i < 4; i++) {
    ui.limit.click()
    assert.equal(ui.player.currentTime, 8.42)
    assert.equal(ui.rows.children[2].attributes['aria-pressed'], 'true')
    assert.ok(controls.every(button => !button.disabled), 'click ' + (i + 1))
  }

  // The adjusted start really is a prediction. It must still be protected until the next click.
  ui.original.checked = false
  ui.original.onchange()
  ui.limit.click()
  assert.equal(ui.player.currentTime, 7.926)
  assert.ok(controls.every(button => button.disabled))
  ui.limit.click()
  assert.equal(ui.player.currentTime, 8.42)
  assert.ok(controls.every(button => !button.disabled))
  assert.deepEqual(report.map(node => node.textContent), before)
})

test('recheck is read-only and disappears on exclusion, reset, or a new file', async () => {
  const ui = studio('?four')
  ui.ready()
  assert.equal(ui.listen.hidden, true)
  ui.variant.checked = true
  ui.variant.onchange()
  assert.match(ui.listen.textContent, /Recheck #3.*≥404 ms/)
  const before = [ui.a, ui.b, ui.reading, ui.limit, ui.balance].map(x => x.textContent)
  ui.player.paused = false
  ui.listen.click()
  assert.equal(ui.player.currentTime, 8.42)
  assert.equal(ui.player.paused, true)
  assert.equal(ui.check.disabled, false)
  assert.equal(ui.rows.children[2].attributes['aria-pressed'], 'true')
  assert.deepEqual([ui.a, ui.b, ui.reading, ui.limit, ui.balance].map(x => x.textContent), before)
  ui.skip.checked = true
  ui.skip.onchange()
  assert.equal(ui.listen.hidden, true)
  assert.equal(ui.listen.disabled, true)
  ui.third.checked = false
  ui.third.onchange()
  assert.equal(ui.listen.hidden, false)
  ui.reset.click()
  assert.equal(ui.listen.hidden, true)
  ui.undo.click()
  assert.equal(ui.listen.hidden, false)
  await ui.choose(ui.file, srt())
  assert.equal(ui.listen.hidden, true)
  assert.equal(ui.listen.textContent, '')
  assert.equal(ui.downloads.length, 0)
})

test('a missing player cannot seek or accidentally record a preset', () => {
  const ui = studio('?pin')
  assert.equal(ui.listen.disabled, true)
  ui.listen.click()
  assert.equal(ui.player.currentTime, 0)
  ui.ready()
  assert.equal(ui.listen.disabled, false)
  ui.player.error = { code: 4 }
  ui.player.onerror()
  assert.equal(ui.listen.disabled, true)
  const saved = ui.player.currentTime
  ui.listen.click()
  assert.equal(ui.player.currentTime, saved)
  ui.player.error = null
  ui.ready()
  ui.listen.click()
  assert.equal(ui.player.currentTime, 14)
})

test('a user file with the same observations gets the same result without a preset or a special filename', async () => {
  const ui = studio()
  const starts = [2000, 8000, 8420, 15000]
  const input = starts.map((ms, i) => [i + 1, stamp(ms) + ' --> ' + stamp(ms + 500), 'Word ' + i].join('\n'))
  await ui.choose(ui.media, clip)
  await ui.choose(ui.file, srt(input.join('\n\n')))
  ui.ready()
  const mark = (i, seconds, button) => {
    ui.rows.children[i].click()
    ui.player.currentTime = seconds
    ui.player.ontimeupdate()
    button.click()
  }
  mark(0, 2, ui.a)
  mark(3, 14, ui.b)
  mark(1, 8, ui.check)
  mark(2, 8.42, ui.check)
  assert.match(ui.listen.textContent, /Recheck #4 \(Pin B\).*≥30 ms/)
  assert.match(ui.limit.textContent, /Compare #3.*≥247 ms/)
  ui.listen.click()
  assert.equal(ui.player.currentTime, 14)
  ui.save.click()
  const saved = await ui.downloads[0].blob.text()
  assert.deepEqual(readSrt(saved).cues.map(c => c.start), [2000, 7538, 7926, 14000])
  ui.undo.click()
  assert.equal(ui.listen.hidden, true)
  assert.match(ui.b.textContent, /Set B/)
})

test('recheck follows a pin across pages, including a last-row A recorded before B', async () => {
  const ui = studio()
  const starts = [2000, 8000, 8420, ...Array.from({ length: 98 }, (_, i) => 9000 + i * 60), 15000]
  const source = starts.map((t, i) => [i + 1, stamp(t) + ' --> ' + stamp(t + 50), 'Cue ' + (i + 1)].join('\n'))
  await ui.choose(ui.media, clip)
  await ui.choose(ui.file, srt(source.join('\n\n')))
  ui.ready()
  function selectPage(first) {
    ui.page.value = String(first)
    ui.page.onchange()
  }
  function record(row, seconds, button) {
    ui.rows.children[row].click()
    ui.player.currentTime = seconds
    button.click()
  }
  selectPage(100)
  record(1, 14, ui.a)
  selectPage(0)
  record(0, 2, ui.b)
  record(1, 8, ui.check)
  record(2, 8.42, ui.check)
  assert.match(ui.listen.textContent, /Recheck #102 \(Pin A\).*≥30 ms/)
  const reading = ui.reading.textContent
  ui.listen.click()
  assert.equal(Number(ui.page.value), 100)
  assert.equal(ui.rows.children[1].attributes['aria-pressed'], 'true')
  assert.equal(ui.rows.children[1].scrolled, 'nearest')
  assert.equal(ui.player.currentTime, 14)
  assert.equal(ui.reading.textContent, reading)
  assert.equal(ui.skip.disabled, true)
  ui.undo.click()
  assert.match(ui.a.textContent, /Replace A #102/)
  assert.equal(ui.b.textContent, 'Set B')
  assert.equal(ui.listen.hidden, true)
})

test('the replay guarantee is tight at one millisecond and independent of input order', () => {
  const starts = [10000, 10010, 10020, 10030, 10040]
  const sounds = [10008, 10009, 10018, 10025, 10034]
  const prices = [1, 2, 3, 3, 2]
  for (const order of [[0, 1, 2, 3, 4], [3, 2, 1, 4, 0], [2, 4, 3, 0, 1]]) {
    const mapped = series => order.map(i => series[i])
    const { marks, cues, report } = scenario(mapped(starts), mapped(sounds), order.indexOf(4), order.indexOf(0))
    assert.deepEqual(report.recheck, { mark: marks[order.indexOf(0)], floor: 2 })
    for (const [i, cost] of mapped(prices).entries()) {
      const rest = marks.filter(m => m !== marks[i])
      assert.equal(fits(cues, rest, cost - 1), false)
      assert.equal(fits(cues, rest, cost), true)
    }
  }
})

test('all small rounded fits obey both numbers on the replay button', t => {
  const starts = [100, 101, 103, 104, 110]
  let issued = 0, inexact = 0, reversals = 0, equal = 0, checked = 0

  // Short intervals stress rounding, backward jumps and flat runs. Keep the pin order valid.
  for (let sample = 0; sample < 7 ** starts.length; sample++) {
    const heard = starts.map((_, i) => 100 + Math.floor(sample / 7 ** i) % 7)
    if (heard[0] >= heard[4]) continue
    const { marks, cues, report } = scenario(starts, heard)
    checked++
    const drops = heard.flatMap((t, i) => heard.slice(i + 1).map(later => t - later))
    const reversed = Math.ceil(Math.max(0, ...drops) / 2)
    assert.ok(report.lowerBound >= reversed)
    assert.ok(fits(cues, marks, report.lowerBound))
    const best = report.oneOut ?? 0
    assert.ok(marks.some(drop => fits(cues, marks.filter(m => m !== drop), best)))
    if (report.lowerBound) {
      assert.equal(fits(cues, marks, report.lowerBound - 1), false)
      const [i, heardTime] = report.witness
      assert.ok(i !== 0 && i !== 4)
      assert.notEqual(calibrate(cues, [marks[0], marks[4]]).cues[i].start, heardTime)
    }
    if (report.oneOut) {
      for (const omitted of marks) {
        assert.equal(fits(cues, marks.filter(m => m !== omitted), report.oneOut - 1), false)
      }
    }
    if (!report.recheck) continue
    const { mark, floor } = report.recheck
    assert.ok(floor >= 2)
    const survivors = marks.filter(m => m !== mark)
    assert.ok(fits(cues, survivors, 1))
    assert.equal(report.oneOut, fits(cues, survivors, 0) ? 0 : 1)
    assert.ok(survivors.some(other => fits(cues, marks.filter(m => m !== other), floor)))
    if (report.oneOut === 1) inexact++
    if (heard.some((v, i) => i && v < heard[i - 1])) reversals++
    if (survivors.every(m => m[1] === survivors[0][1])) equal++
    for (const other of survivors) {
      assert.equal(fits(cues, marks.filter(m => m !== other), floor - 1), false)
    }
    issued++
  }
  assert.equal(checked, 7203)
  assert.ok(issued > 0 && inexact > 0 && equal > 0 && reversals > 0)
  t.diagnostic(JSON.stringify({ checked, issued, inexact, equal, reversals }))
})

test('a short pair of pins cannot hide the break between two distant checks', () => {
  const starts = [0, 100, 10000, 10001, 10101]
  const sounds = [0, 100, 10000, 10100, 10101]
  const { cues, marks, pins, checks, fit } = scenario(starts, sounds, 0, 1)
  for (const m of checks) assert.equal(minimumMiss(cues, ...pins, m), 0)
  for (const pair of [pins, pins.toReversed()]) {
    for (const observations of [checks, checks.toReversed()]) {
      const report = analyzeTiming(cues, fit, pair, observations)
      assert.equal(report.lowerBound, 50)
      assert.equal(report.witness, marks[3])
      assert.deepEqual(report.recheck, { mark: marks[3], floor: 49 })
      assert.equal(report.oneOut, 0)
    }
  }
  assert.ok(!fits(cues, marks, 49))
  assert.ok(fits(cues, marks, 50))
  for (const omitted of marks) {
    const left = marks.filter(m => m !== omitted)
    if (omitted === marks[3]) assert.ok(fits(cues, left, 0))
    else assert.ok(!fits(cues, left, 48))
  }
})

test('a one-millisecond tie never singles out a replay', () => {
  const { cues, marks, report } = scenario([0, 10, 20, 30, 40], [3, 9, 18, 25, 34])
  for (const omitted of marks) {
    const rest = marks.filter(m => m !== omitted)
    assert.equal(fits(cues, rest, 0), false)
    assert.equal(fits(cues, rest, 1), true)
  }
  assert.equal(report.recheck, undefined)
})

test('the strongest backward jump between internal checks is visible before any omission', () => {
  const examples = [
    { starts: [0, 5001, 5002, 10000], sounds: [0, 501, 500, 1000], floor: 1 },
    { starts: [0, 5000, 5001, 10000], sounds: [0, 5100, 4900, 10000], floor: 100 },
    { starts: [0, 5000, 5001, 5002, 10000], sounds: [0, 5100, 5000, 4900, 10000], floor: 101 }
  ]
  for (const { starts, sounds, floor } of examples) {
    const { cues, marks, pins, checks, fit } = scenario(starts, sounds)
    const local = Math.max(...checks.map(m => minimumMiss(cues, ...pins, m)))
    assert.ok(local < floor)
    for (const pair of [pins, pins.toReversed()]) {
      for (const sample of [checks, checks.toReversed()]) {
        const report = analyzeTiming(cues, fit, pair, sample)
        assert.equal(report.lowerBound, floor)
        // In the 1 ms example the second internal sound is on time. Replay the other one.
        assert.equal(report.witness, checks[0])
        assert.notEqual(fit[report.witness[0]].start, report.witness[1])
        assert.equal(fits(cues, marks, floor - 1), false)
        assert.equal(fits(cues, marks, floor), true)
      }
    }
  }
})

test('a partial reversal always has an unpinned check for Compare', () => {
  const starts = [100, 110, 120, 130, 140]
  for (const sounds of [[20, 40, 25, 45, 50], [10, 15, 41, 30, 50]]) {
    const { report, checks, cues, marks } = scenario(starts, sounds, 1, 3)
    assert.ok(checks.includes(report.witness))
    assert.equal(fits(cues, marks, report.lowerBound - 1), false)
  }
})

test('Compare skips an on-time endpoint when the outer line exposes a late sound', () => {
  const { cues, marks, pins, fit, checks } = scenario([0, 100, 200, 300], [0, 100, 200, 400], 1, 2)
  for (const pair of [pins, pins.toReversed()]) {
    for (const samples of [checks, checks.toReversed()]) {
      const report = analyzeTiming(cues, fit, pair, samples)
      assert.equal(report.lowerBound, 33)
      assert.equal(report.witness, marks[3])
      assert.equal(fit[report.witness[0]].start, 300)
      assert.equal(report.witness[1], 400)
    }
  }
})

test('the same four observations need two valid pins for Compare and Recheck', async () => {
  const starts = [2000, 8000, 8420, 15000]
  const sounds = [2000, 8000, 8420, 14000]
  const { cues, marks } = scenario(starts, sounds)
  const input = starts.map((t, i) =>
    [i + 1, stamp(t) + ' --> ' + stamp(t + 30), 'Sound ' + i].join('\n')).join('\n\n')

  // A positive minimum exists even before pins are supplied. The editor limits its proof to a two-pin edit.
  assert.ok(!fits(cues, marks, 246))
  assert.ok(fits(cues, marks, 247))
  assert.ok(fits(cues, marks.slice(0, 3), 0))
  for (const pins of [[null, null], [marks[0], null], [null, marks[3]], [marks[0], marks[3]]]) {
    const checks = marks.filter(m => !pins.includes(m))
    const fit = pins.some(Boolean) ? calibrate(cues, pins).cues : null
    const report = analyzeTiming(cues, fit, pins, checks)
    const complete = checks.length === 2
    assert.equal(report.errors.length, checks.length)
    assert.equal(report.lowerBound, complete ? 247 : null)
    assert.equal(report.oneOut, complete ? 0 : undefined)
    assert.deepEqual(report.recheck, complete ? { mark: marks[3], floor: 30 } : undefined)

    const ui = studio()
    await ui.choose(ui.file, srt(input))
    await ui.choose(ui.media, clip)
    ui.ready()
    for (const m of marks) {
      ui.rows.children[m[0]].click()
      ui.player.currentTime = m[1] / 1000
      const action = m === pins[0] ? ui.a : m === pins[1] ? ui.b : ui.check
      assert.equal(action.disabled, false)
      action.click()
    }
    assert.equal(ui.limit.hidden, !complete)
    assert.equal(ui.listen.hidden, !complete)
    assert.equal(ui.save.disabled, !pins.some(Boolean))
    if (complete) {
      assert.match(ui.limit.textContent, /Compare #3.*247 ms/)
      assert.match(ui.listen.textContent, /Recheck #4.*Without it 0 ms.*≥30 ms/)
    } else {
      assert.equal(ui.limit.textContent, '')
      assert.equal(ui.listen.textContent, '')
    }
  }
})

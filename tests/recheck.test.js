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
  assert.ok(report.recheck.floor > 0)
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

test('an omission outside the strongest triple can be cheaper than the runner-up inside it', () => {
  const { cues, marks, report } = scenario([100, 110, 120, 130], [100, 110, 128, 130], 0, 1)
  const floors = marks.map(m => minimumMiss(cues, ...marks.filter(other => other !== m)))
  assert.deepEqual(floors, [4, 4, 0, 2])
  assert.equal(report.lowerBound, 2)
  assert.deepEqual(report.recheck, { mark: marks[2], floor: 2 })
  assert.equal(fits(cues, marks.slice(0, 3), 1), false)
  assert.equal(fits(cues, marks.slice(0, 3), 2), true)
})

test('the suggested mark is necessary to beat the floor, yet changing it alone can still fail', () => {
  const { cues, marks, report } = scenario([0, 50, 100, 10000, 10001], [0, 110, 100, 10099, 10000], 0, 2)
  assert.equal(report.oneOut, 0)
  assert.deepEqual(report.recheck, { mark: marks[1], floor: 30 })
  const rest = marks.filter(mark => mark !== report.recheck.mark)
  assert.equal(fits(cues, rest, 49), false)
  assert.equal(fits(cues, rest, 50), true)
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
    assert.equal(report.oneOut, 0)
    assert.ok(floor > 0 && floor <= report.lowerBound)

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
  assert.ok(report.recheck.floor > 0)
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

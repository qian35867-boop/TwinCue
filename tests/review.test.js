// An observation that proves an error floor need not be the largest miss.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { join } = require('node:path')
const { readFileSync } = require('node:fs')
const { analyzeTiming, minimumMiss, readSrt, stamp } = require('../sync')
const { studio, srt, clip } = require('./test_fixture')

const file = readFileSync(join(__dirname, '../docs/four-bells.srt'), 'utf8')
const cues = readSrt(file).cues
const a = [1, 14000]
const b = [3, 14840]
const earlyBell = [0, 2000]
const middleBell = [2, 14420]

async function open(text = file) {
  const ui = studio()
  await ui.choose(ui.file, srt(text))
  await ui.choose(ui.media, clip)
  ui.ready()
  return ui
}

function setMark(ui, [index, ms], action = 'check') {
  const page = index - index % 50
  if (Number(ui.page.value) !== page) {
    ui.page.value = String(page)
    ui.page.onchange()
  }
  ui.rows.children[index % 50].click()
  ui.player.currentTime = ms / 1000
  ui.player.ontimeupdate()
  assert.equal(ui[action].disabled, false)
  ui[action].click()
}

async function measured() {
  const ui = await open()
  setMark(ui, a, 'a')
  setMark(ui, b, 'b')
  setMark(ui, middleBell)
  setMark(ui, earlyBell)
  return ui
}

function hidden(ui) {
  assert.equal(ui.limit.hidden, true)
  assert.equal(ui.limit.disabled, true)
  assert.equal(ui.limit.textContent, '')
  const before = ui.player.currentTime
  ui.limit.click()
  assert.equal(ui.player.currentTime, before)
}

function review(ui, index, ms) {
  assert.ok(!ui.limit.hidden && !ui.limit.disabled)
  ui.limit.click()
  assert.equal(ui.player.paused, true)
  assert.equal(Math.round(1000 * ui.player.currentTime), ms)
  assert.equal(Number(ui.page.value), index - index % 50)
  const selected = ui.rows.children[index % 50]
  assert.equal(selected.attributes['aria-pressed'], 'true')
  assert.equal(selected.scrolled, 'nearest')
}

async function exportsAsBytes(ui) {
  const before = ui.downloads.length
  ui.save.click()
  ui.balance.click()
  assert.equal(ui.downloads.length, before + 2)
  return Promise.all(ui.downloads.slice(before).map(async ({ name, blob }) => ({
    name, bytes: Buffer.from(await blob.arrayBuffer())
  })))
}

test('the largest error and strongest triple in the four-bell recording have different cue numbers', () => {
  assert.deepEqual(cues.map(c => c.start), [2400, 14000, 14620, 14840])
  assert.equal(minimumMiss(cues, a, b, earlyBell), 14)
  assert.equal(minimumMiss(cues, a, b, middleBell), 100)
  for (const order of [[a, b], [b, a]]) {
    for (const samples of [[earlyBell, middleBell], [middleBell, earlyBell]]) {
      const report = analyzeTiming(cues, cues, order, samples)
      assert.deepEqual(samples[report.worstAt], earlyBell)
      assert.deepEqual(report.witness, middleBell)
      assert.equal(report.lowerBound, 100)
      assert.deepEqual(report.copy, { delta: -200, max: 200, worsened: 2 })
    }
  }
})

test('only triples with the current two pins are claimed, and a 1 ms change can cross a rounding boundary', () => {
  assert.equal(minimumMiss(cues, a, b, [0, 2001]), 13)
  // The alternate triple omits B. It is stronger than either tested triple.
  assert.equal(minimumMiss(cues, earlyBell, a, middleBell), 105)
  const report = analyzeTiming(cues, cues, [a, b], [earlyBell, middleBell])
  assert.equal(report.lowerBound, 100)
  assert.notEqual(report.copy.max, report.lowerBound)
})

test('review pauses on the measured sound while the latest check, both SRTs and pin history survive', async () => {
  const ui = await measured()
  assert.match(ui.reading.textContent, /Worst #1 · 400 ms late\nCue #1 check/)
  assert.match(ui.limit.textContent, /#3/)
  assert.match(ui.limit.textContent, /≥100 ms/)
  assert.doesNotMatch(ui.balance.textContent, /limit met/)
  const before = await exportsAsBytes(ui)
  const same = () => [
    ui.reading.textContent, ui.limit.textContent, ui.status.textContent, ui.balance.textContent,
    ui.a.textContent, ui.b.textContent, ui.original.checked, ui.save.disabled
  ]
  const state = same(), cue = ui.track.cues[2]
  ui.player.paused = false
  review(ui, ...middleBell)
  assert.equal(ui.track.cues[2], cue)
  assert.deepEqual(same(), state)
  assert.equal(ui.downloads.length, 2)
  assert.deepEqual(await exportsAsBytes(ui), before)
  ui.undo.click()
  assert.equal(ui.b.textContent, 'Set B')
  hidden(ui)
})

test('browsing with the original track visible can still locate a check on a different page', async () => {
  const starts = Array.from({ length: 137 }, (_, i) => 3000 + 60 * i)
  const input = starts.map((ms, i) => [i + 1, stamp(ms) + ' --> ' + stamp(ms + 50), 'Cue ' + (i + 1)].join('\n'))
  const ui = await open(input.join('\n\n'))
  setMark(ui, [0, 2000], 'a')
  setMark(ui, [136, starts[136] - 1000], 'b')
  setMark(ui, [119, starts[119] - 1300])
  setMark(ui, [12, starts[12] - 1000])
  ui.original.checked = true
  ui.original.onchange()
  const before = ui.reading.textContent
  assert.match(ui.limit.textContent, /#120/)
  assert.equal(Number(ui.page.value), 0)
  review(ui, 119, starts[119] - 1300)
  assert.equal(ui.original.checked, true)
  assert.equal(ui.reading.textContent, before)
  assert.equal(ui.track.cues[119].startTime, starts[119] / 1000)
})

test('updating one measurement replaces the witness, then zero removes it completely', async () => {
  const ui = await measured()
  setMark(ui, [2, 14620])
  assert.match(ui.limit.textContent, /#1\b/)
  assert.match(ui.limit.textContent, /≥14 ms/)
  review(ui, ...earlyBell)
  setMark(ui, [0, 2400])
  hidden(ui)
})

test('ties choose the newest independent check and zero never points at a stale cue', () => {
  const source = [1000, 2000, 3000, 4000].map(start => ({ start, end: start + 100 }))
  const pins = [[0, 1000], [3, 4000]]
  const left = [1, 1800], right = [2, 3200]
  for (const samples of [[left, right], [right, left]]) {
    const report = analyzeTiming(source, source, pins, samples)
    assert.equal(report.lowerBound, 100)
    assert.deepEqual(report.witness, samples[0])
    assert.equal(report.copy, null)
  }
  for (const samples of [[], [[1, 2000]], [[1, 2000], [2, 3000]]]) {
    assert.equal(analyzeTiming(source, source, pins, samples).witness, null)
  }
})

test('an invalid pair, reset, and changing the file remove the action, undo brings the right sound back', async () => {
  const ui = await measured()
  setMark(ui, a, 'b')
  hidden(ui)
  ui.undo.click()
  review(ui, ...middleBell)
  ui.reset.click()
  hidden(ui)
  ui.undo.click()
  assert.match(ui.limit.textContent, /#3/)
  await ui.choose(ui.file, srt())
  hidden(ui)
})

test('a video error prevents seeking while the last valid SRTs remain downloadable', async () => {
  const ui = await measured()
  const before = await exportsAsBytes(ui)
  ui.player.error = new Error('unavailable')
  ui.player.onerror({ type: 'error' })
  const at = ui.player.currentTime
  assert.equal(ui.limit.disabled, true)
  ui.limit.click()
  assert.equal(ui.player.currentTime, at)
  assert.deepEqual(await exportsAsBytes(ui), before)
})

test('compare flips the late middle caption on and off at the exact demo timestamps', async () => {
  const ui = studio()
  ui.ready()
  ui.first.click()
  ui.last.click()
  ui.middle.click()
  ui.cut.checked = true
  ui.cut.onchange()
  const before = await exportsAsBytes(ui), reading = ui.reading.textContent
  assert.match(ui.limit.textContent, /Compare #2/)
  for (let step = 0; step < 10; step++) {
    const predicted = step % 2 === 0
    ui.limit.click()
    assert.equal(ui.player.currentTime, predicted ? 8.4 : 8)
    assert.equal(ui.check.disabled, predicted)
    assert.equal(ui.reading.textContent, reading)
    if (predicted) ui.check.click()
    assert.equal(ui.reading.textContent, reading)
  }
  assert.deepEqual(await exportsAsBytes(ui), before)
  ui.undo.click()
  assert.equal(ui.b.textContent, 'Set B')
  hidden(ui)
})

test('compare follows a change of preview immediately, including when the original cue equals the mark', async () => {
  const ui = await open()
  setMark(ui, [1, 13900], 'a')
  setMark(ui, [3, 14740], 'b')
  setMark(ui, [2, 14620])
  ui.original.checked = true
  ui.original.onchange()
  assert.equal(ui.player.currentTime, 14.62)
  ui.limit.click()
  assert.equal(ui.player.currentTime, 14.62)
  assert.equal(ui.check.disabled, true)
  ui.limit.click()
  assert.equal(ui.check.disabled, false)
  ui.original.checked = false
  ui.original.onchange()
  ui.limit.click()
  assert.equal(ui.player.currentTime, 14.52)
  assert.equal(ui.check.disabled, true)
  ui.limit.click()
  assert.equal(ui.player.currentTime, 14.62)
  assert.equal(ui.check.disabled, false)
})

test('a different selected cue, playback or a nudge always comes back to the sound first', async () => {
  const ui = await measured()
  ui.player.currentTime = 14.42
  review(ui, ...middleBell)
  ui.player.paused = false
  review(ui, ...middleBell)
  ui.ahead.click()
  assert.equal(ui.player.currentTime, 14.52)
  review(ui, ...middleBell)
  review(ui, 2, 14620)
  assert.equal(ui.check.disabled, true)
  ui.back.click()
  review(ui, ...middleBell)
  assert.equal(ui.check.disabled, false)
})

test('Compare tolerates a rounded seek but treats a 10 ms nudge as intentional', async () => {
  for (const offset of [-10, -5, -4, -2, 0, 2, 4, 5, 10]) {
    const ui = await measured()
    review(ui, ...middleBell)
    const read = ui.reading.textContent
    ui.player.currentTime = (14420 + offset) / 1000
    ui.player.onseeked()
    const prediction = Math.abs(offset) < 5
    review(ui, 2, prediction ? 14620 : 14420)
    assert.equal(ui.check.disabled, prediction)
    if (prediction) review(ui, ...middleBell)
    assert.equal(ui.reading.textContent, read)
  }
})

test('a rejected merged track preserves the previous proof, selected sound and both download bytes', async () => {
  const ui = await measured()
  const before = await exportsAsBytes(ui)
  const report = ui.limit.textContent
  const invalid = '1\n00:00:01,000 --> 00:00:02,000\nOne\n2\n0:00:03.000 --> 00:00:04,000\nTwo\n'
  await ui.choose(ui.file, srt(invalid))
  assert.match(ui.status.textContent, /Missing blank before line 5.*unchanged/)
  assert.equal(ui.limit.textContent, report)
  assert.equal(ui.player.currentTime, 2)
  review(ui, ...middleBell)
  assert.deepEqual(await exportsAsBytes(ui), before)
})

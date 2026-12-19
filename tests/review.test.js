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
      assert.equal(report.lowerBound, 105)
      assert.deepEqual(report.copy, { delta: -200, max: 200, worsened: 2 })
    }
  }
})

test('the best triple can omit a pin and a 1 ms change can cross a rounding boundary', () => {
  assert.equal(minimumMiss(cues, a, b, [0, 2001]), 13)
  // The alternate triple omits B. It is stronger than either triple through both pins.
  assert.equal(minimumMiss(cues, earlyBell, a, middleBell), 105)
  const report = analyzeTiming(cues, cues, [a, b], [earlyBell, middleBell])
  assert.equal(report.lowerBound, 105)
  assert.notEqual(report.copy.max, report.lowerBound)
})

test('review pauses on the measured sound while the latest check, both SRTs and pin history survive', async () => {
  const ui = await measured()
  assert.match(ui.reading.textContent, /Worst #1 · 400 ms late\nCue #1 check/)
  assert.match(ui.limit.textContent, /#3/)
  assert.match(ui.limit.textContent, /≥105 ms/)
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

test('a tied proof follows subtitle order, the worst miss follows entry order and zero clears Compare', () => {
  const source = [1000, 2000, 3000, 4000].map(start => ({ start, end: start + 100 }))
  const pins = [[0, 1000], [3, 4000]]
  const left = [1, 1800], right = [2, 3200]
  for (const samples of [[left, right], [right, left]]) {
    const report = analyzeTiming(source, source, pins, samples)
    assert.equal(report.lowerBound, 150)
    assert.equal(report.worstAt, 0)
    assert.deepEqual(report.witness, right)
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
  // Go to cue only knows the preview. It must guard the jump even when it lands on the same millisecond.
  ui.jump.click()
  assert.equal(ui.player.currentTime, 14.62)
  assert.equal(ui.check.disabled, true)
  // Compare explicitly returns to the measured audio. It may recognize this instant on either side.
  ui.limit.click()
  assert.equal(ui.player.currentTime, 14.62)
  assert.equal(ui.check.disabled, false)
  ui.limit.click()
  assert.equal(ui.player.currentTime, 14.62)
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

// A single mistake should be reversible without undoing an unrelated pin.
function exclude(ui, value = true) {
  assert.equal(ui.skip.disabled, false)
  ui.skip.checked = value
  ui.skip.onchange({ target: ui.skip })
}

test('a mistaken check can be set aside, restored or measured again without touching either pin', async () => {
  const ui = studio()
  ui.ready()
  ui.first.click()
  ui.last.click()
  assert.equal(ui.skip.disabled, true)
  ui.middle.click()
  ui.player.currentTime = 13
  ui.check.click()
  assert.match(ui.reading.textContent, /5000 ms early/)
  const [pinned, shifted] = await exportsAsBytes(ui)
  const pair = [ui.a.textContent, ui.b.textContent]
  exclude(ui)
  assert.match(ui.reading.textContent, /1 excluded/)
  assert.doesNotMatch(ui.reading.textContent, /shares a pin|5000 ms early/)
  hidden(ui)
  assert.ok(ui.balance.hidden && ui.balance.disabled)
  assert.deepEqual([ui.a.textContent, ui.b.textContent], pair)
  assert.equal(ui.player.currentTime, 13)
  ui.save.click()
  assert.deepEqual(Buffer.from(await ui.downloads.at(-1).blob.arrayBuffer()), pinned.bytes)
  exclude(ui, false)
  assert.match(ui.reading.textContent, /5000 ms early/)
  assert.deepEqual(await exportsAsBytes(ui), [pinned, shifted])
  exclude(ui)
  ui.middle.click()
  assert.equal(ui.skip.checked, false)
  assert.doesNotMatch(ui.reading.textContent, /excluded/)
  assert.match(ui.reading.textContent, /On time/)
  ui.undo.click()
  assert.equal(ui.proof.textContent, '9s')
})

test('independent exclusions affect the proof, copy and gap search, never the regular export', async () => {
  const ui = await measured()
  const [pinned, shifted] = await exportsAsBytes(ui)
  ui.next.click()
  assert.equal(ui.next.disabled, true)
  exclude(ui) // #1 had the largest miss. #3 alone proves a 100 ms floor.
  assert.match(ui.limit.textContent, /Compare #3.*≥100 ms/)
  assert.match(ui.reading.textContent, /1 excluded/)
  assert.match(ui.balance.textContent, /Max 100 ms/)
  const [samePins, newShift] = await exportsAsBytes(ui)
  assert.deepEqual(samePins, pinned)
  assert.notDeepEqual(newShift, shifted)
  assert.equal(ui.next.disabled, false)
  ui.next.click()
  assert.equal(ui.rows.children[0].attributes['aria-pressed'], 'true')
  assert.equal(ui.skip.checked, true)
  ui.rows.children[2].click()
  assert.equal(ui.skip.checked, false)
  exclude(ui)
  assert.match(ui.reading.textContent, /2 excluded/)
  hidden(ui)
  ui.rows.children[0].click()
  exclude(ui, false)
  assert.match(ui.limit.textContent, /Compare #1.*≥14 ms/)
  ui.rows.children[2].click()
  exclude(ui, false)
  assert.deepEqual(await exportsAsBytes(ui), [pinned, shifted])
  assert.doesNotMatch(ui.reading.textContent, /excluded/)
})

test('an excluded check survives navigation, a rejected file, a pin and undo but not a new file', async () => {
  const ui = await measured()
  ui.limit.click()
  ui.limit.click()
  assert.equal(ui.check.disabled, true)
  exclude(ui)
  assert.ok(ui.skip.checked)
  assert.equal(ui.check.disabled, true)
  assert.equal(ui.player.currentTime, 14.62)
  ui.rows.children[1].click()
  assert.ok(ui.skip.disabled)
  ui.rows.children[2].click()
  assert.equal(ui.skip.checked, true)
  await ui.choose(ui.file, srt('invalid'))
  assert.ok(ui.skip.checked && !ui.skip.disabled)
  assert.equal(ui.a.disabled, true)
  ui.ahead.click()
  ui.a.click()
  assert.ok(ui.skip.disabled)
  ui.undo.click()
  assert.ok(ui.skip.checked && !ui.skip.disabled)
  assert.match(ui.limit.textContent, /Compare #1.*≥14 ms/)
  await ui.choose(ui.file, srt(file))
  assert.ok(ui.skip.disabled && !ui.skip.checked)
  assert.doesNotMatch(ui.reading.textContent, /excluded/)
})

test('rechecking a duplicate start on another page replaces the excluded observation', async () => {
  const duplicate = Array.from({ length: 52 }, (_, i) => {
    const start = i === 51 ? 3000 : 3000 + i * 100
    return stamp(start) + ' --> ' + stamp(start + 200) + '\nLine ' + (i + 1)
  }).join('\n\n')
  const ui = await open(duplicate)
  setMark(ui, [0, 2900])
  exclude(ui)
  setMark(ui, [51, 3000])
  assert.ok(!ui.skip.checked && !ui.skip.disabled)
  assert.match(ui.reading.textContent, /Cue #52 check/)
  assert.doesNotMatch(ui.reading.textContent, /excluded/)
  ui.page.value = '0'
  ui.page.onchange()
  assert.ok(ui.skip.disabled)
})

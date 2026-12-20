// An observation that proves an error floor need not be the largest miss.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { join } = require('node:path')
const { readFileSync } = require('node:fs')
const { analyzeTiming, bestClock, readSrt, stamp } = require('../sync')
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
  assert.doesNotMatch(ui.reading.textContent, /≥/)
  assert.ok(ui.refit.hidden && ui.refit.disabled)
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
  assert.equal(bestClock(cues, [a, b, earlyBell]).cost, 14)
  assert.equal(bestClock(cues, [a, b, middleBell]).cost, 100)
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
  assert.equal(bestClock(cues, [a, b, [0, 2001]]).cost, 13)
  // The alternate triple omits B. It is stronger than either triple through both pins.
  assert.equal(bestClock(cues, [earlyBell, a, middleBell]).cost, 105)
  const report = analyzeTiming(cues, cues, [a, b], [earlyBell, middleBell])
  assert.equal(report.lowerBound, 105)
  assert.notEqual(report.copy.max, report.lowerBound)
})

test('replaying a recorded check keeps the proof, both downloads and native track intact', async () => {
  const ui = await measured()
  const before = await exportsAsBytes(ui)
  const state = ui.reading.textContent
  const middle = ui.track.cues[2]
  assert.match(state, /Worst #1 · 400 ms late/)
  assert.match(state, /≥105 ms/)
  for (let n = 0; n < 6; n++) {
    ui.rows.children[2].click()
    ui.replay.click()
    assert.equal(ui.player.currentTime, 13.42)
    assert.equal(ui.player.paused, false)
    ui.jump.click()
    assert.equal(ui.player.currentTime, 14.62)
    assert.equal(ui.player.paused, true)
    assert.ok(ui.check.disabled)
    assert.equal(ui.reading.textContent, state)
    assert.equal(ui.track.cues[2], middle)
  }
  assert.deepEqual(await exportsAsBytes(ui), before)
})

test('an observation on another page survives switching to the original', async () => {
  const text = Array.from({ length: 137 }, (_, i) => {
    const t = 3000 + 60 * i
    return [i + 1, stamp(t) + ' --> ' + stamp(t + 50), 'Cue ' + (i + 1)].join('\n')
  })
  const ui = await open(text.join('\n\n'))
  setMark(ui, [0, 3000], 'a')
  setMark(ui, [136, 11160], 'b')
  setMark(ui, [75, 7100])
  const report = ui.reading.textContent
  ui.audition('Original')
  ui.page.value = '0'
  ui.page.onchange()
  assert.ok(ui.replay.textContent.includes('03.000'))
  ui.page.value = '50'
  ui.page.onchange()
  ui.rows.children[25].click()
  assert.match(ui.replay.textContent, /#76 · .*07.100 · 400 ms late/)
  ui.replay.click()
  assert.equal(ui.player.currentTime, 6.1)
  assert.equal(ui.reading.textContent, report)
})

test('updating one measurement replaces the witness, then zero clears the bound', async () => {
  const ui = await measured()
  setMark(ui, [0, 2400])
  assert.match(ui.reading.textContent, /Worst #3 · 200 ms late/)
  setMark(ui, [2, 14620])
  hidden(ui)
  assert.equal(ui.reading.textContent, 'On time')
})

test('a tied proof follows subtitle order, the worst miss follows entry order and zero clears the witness', () => {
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

test('an invalid pair, reset and changing the file remove the offer, undo restores it', async () => {
  const ui = await measured()
  setMark(ui, a, 'b')
  hidden(ui)
  assert.equal(ui.save.disabled, true)
  ui.undo.click()
  assert.match(ui.reading.textContent, /≥105 ms/)
  ui.reset.click()
  hidden(ui)
  ui.undo.click()
  assert.match(ui.reading.textContent, /≥105 ms/)
  await ui.choose(ui.file, srt())
  hidden(ui)
  assert.ok(ui.replay.disabled)
})

test('a video error prevents seeking while the last valid SRTs remain downloadable', async () => {
  const ui = await measured()
  const before = await exportsAsBytes(ui)
  const at = ui.player.currentTime
  ui.player.error = { code: 4 }
  ui.player.onerror()
  assert.ok(ui.replay.disabled && ui.listen.disabled && ui.jump.disabled)
  ui.replay.click()
  ui.jump.click()
  assert.equal(ui.player.currentTime, at)
  assert.deepEqual(await exportsAsBytes(ui), before)
})

test('a common lead-in lets the listener repeat one sound against every available preview', async () => {
  const ui = studio()
  ui.ready()
  ui.first.click()
  ui.last.click()
  ui.middle.click()
  ui.cut.checked = true
  ui.cut.onchange()
  const before = await exportsAsBytes(ui)
  const reading = ui.reading.textContent
  for (const [mode, time] of [['Pinned', 8.4], ['Original', 11], ['Shift', 8.2]]) {
    ui.audition(mode)
    for (let step = 0; step < 5; step++) {
      ui.replay.click()
      assert.equal(ui.player.currentTime, 7)
      assert.equal(ui.player.paused, false)
      ui.jump.click()
      assert.equal(ui.player.currentTime, time)
      assert.ok(ui.a.disabled && ui.b.disabled && ui.check.disabled)
      assert.equal(ui.reading.textContent, reading)
    }
  }
  assert.deepEqual(await exportsAsBytes(ui), before)
})

test('Replay returns to the observation after playback, manual movement or a different row', async () => {
  const ui = await measured()
  for (const time of [0, 0.001, 1, 3.5, 13, 19]) {
    ui.player.currentTime = time
    ui.rows.children[0].click()
    ui.replay.click()
    assert.equal(ui.player.currentTime, 1)
    ui.ahead.click()
    ui.rows.children[2].click()
    ui.replay.click()
    assert.equal(ui.player.currentTime, 13.42)
  }
})

test('seeking to an original caption at the exact mark cannot manufacture another observation', async () => {
  const ui = await open()
  setMark(ui, [0, 2400])
  setMark(ui, [1, 14000], 'a')
  setMark(ui, [3, 14840], 'b')
  ui.rows.children[0].click()
  ui.audition('Original')
  ui.jump.click()
  assert.equal(ui.player.currentTime, 2.4)
  assert.ok(ui.check.disabled)
  ui.replay.click()
  assert.equal(ui.player.currentTime, 1.4)
  assert.equal(ui.check.disabled, false)
})

test('a rounded prediction is still locked but a 10 ms nudge is intentional', async () => {
  for (const delta of [-10, -5, -4, -2, 0, 2, 4, 5, 10]) {
    const ui = await measured()
    const reading = ui.reading.textContent
    ui.jump.click()
    ui.player.currentTime += delta / 1000
    ui.player.onseeked({ type: 'seeked' })
    assert.ok(ui.check.disabled)
    ui.ahead.onclick({ shiftKey: true, currentTarget: ui.ahead })
    assert.equal(ui.check.disabled, false)
    assert.equal(ui.reading.textContent, reading)
  }
})

test('a rejected merged track preserves the proof, selected sound and both downloads', async () => {
  const ui = await measured()
  const before = await exportsAsBytes(ui)
  const report = ui.reading.textContent
  const invalid = '1\n00:00:01,000 --> 00:00:02,000\nOne\n2\n0:00:03.000 --> 00:00:04,000\nTwo\n'
  await ui.choose(ui.file, srt(invalid))
  assert.match(ui.status.textContent, /Missing blank/)
  assert.equal(ui.reading.textContent, report)
  ui.replay.click()
  assert.equal(ui.player.currentTime, 1)
  assert.deepEqual(await exportsAsBytes(ui), before)
})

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
  assert.equal(ui.skip.checked, true)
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
  assert.equal(ui.track.cues[1].startTime + 's', '9s')
})

test('independent exclusions affect the proof, copy and live preview, never the regular export', async () => {
  const ui = await measured()
  const [pinned, shifted] = await exportsAsBytes(ui)
  ui.audition('Shift')
  exclude(ui) // #1 had the largest miss. #3 alone proves a 100 ms floor.
  assert.match(ui.reading.textContent, /≥100 ms/)
  assert.equal(ui.skip.checked, true)
  assert.equal(ui.tab('Shift').textContent, 'Shift · 100 ms')
  const [samePins, newShift] = await exportsAsBytes(ui)
  assert.deepEqual(samePins, pinned)
  assert.notDeepEqual(newShift, shifted)
  ui.audition('Pinned')
  assert.equal(ui.rows.children[0].attributes['aria-pressed'], 'true')
  assert.equal(ui.skip.checked, true)
  ui.rows.children[2].click()
  assert.equal(ui.skip.checked, false)
  exclude(ui)
  assert.equal(ui.rows.children.filter(row => row.lastChild.textContent.endsWith('Excluded')).length, 2)
  hidden(ui)
  ui.rows.children[0].click()
  exclude(ui, false)
  assert.match(ui.reading.textContent, /≥14 ms/)
  ui.rows.children[2].click()
  exclude(ui, false)
  assert.deepEqual(await exportsAsBytes(ui), [pinned, shifted])
  assert.doesNotMatch(ui.reading.textContent, /excluded/)
})

test('an excluded check survives navigation, a rejected file, a pin and undo but not a new file', async () => {
  const ui = await measured()
  ui.rows.children[2].click()
  ui.jump.click()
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
  assert.match(ui.reading.textContent, /≥14 ms/)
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
  assert.match(ui.replay.textContent, /#52 .* On time$/)
  assert.doesNotMatch(ui.reading.textContent, /excluded/)
  ui.page.value = '0'
  ui.page.onchange()
  assert.ok(ui.skip.disabled)
})

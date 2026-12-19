// Exercise both ordinary SRT inputs through the real controller with a simulated media element.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { readFileSync } = require('node:fs')
const { join } = require('node:path')
const { studio, clip, srt } = require('./test_fixture')
const { readSrt } = require('../sync')

// Compare the files as shipped, including any trailing newline.
const readExample = name => readFileSync(join(__dirname, '../docs', name + '.srt'), 'utf8')
const first = readExample('one-bad-mark')
const second = readExample('one-late-cue')

function toggle(box, checked) {
  assert.equal(box.disabled, false)
  box.checked = checked
  box.onchange()
}

function exercise() {
  const ui = studio('?four')
  ui.ready()
  return ui
}

function starts(ui) {
  return ui.track.cues.map(cue => Math.round(1000 * cue.startTime))
}

async function exported(ui) {
  assert.equal(ui.save.disabled, false)
  ui.save.click()
  const saved = ui.downloads.at(-1)
  return { name: saved.name, data: Buffer.from(await saved.blob.arrayBuffer()) }
}

test('the two bundled inputs differ only in the timing line for cue four', () => {
  assert.equal(first.replace('15,000 --> 00:00:15,420', '14,000 --> 00:00:14,420'), second)
  const ui = exercise()
  for (const [variant, input] of [[false, first], [true, second]]) {
    toggle(ui.variant, variant)
    toggle(ui.original, true)
    const cues = readSrt(input).cues
    assert.deepEqual(starts(ui), cues.map(c => c.start))
    assert.deepEqual(ui.track.cues.map(c => c.text), cues.map(c => c.text))
    assert.deepEqual(ui.track.cues.map(c => Math.round(c.endTime * 1000)), cues.map(c => c.end))
    assert.match(ui.b.textContent, /#4 · 00:00:14\.000$/)
  }
})

test('the two switches commute and report real errors without adding a pin or loading new media', () => {
  const ui = exercise()
  const initial = [ui.a.textContent, ui.b.textContent, ui.player.currentTime, ui.player.leftOnLoad.length]
  assert.equal(ui.challenge.hidden, false)
  const cases = [
    [false, false, '462 ms early', /≥215 ms/],
    [true, false, '1000 ms late', /≥500 ms/],
    [true, true, 'On time so far', /^$/],
    [false, true, '462 ms early', /≥231 ms/]
  ]
  for (const [variant, excluded, error, bound] of [...cases, ...cases.toReversed()]) {
    toggle(ui.variant, variant)
    toggle(ui.third, excluded)
    assert.ok(ui.peak.textContent.endsWith(error), ui.peak.textContent)
    assert.match(ui.limit.textContent, bound)
    assert.deepEqual(starts(ui), variant ? [2000, 8000, 9420, 14000] : [2000, 7538, 8849, 14000])
    assert.deepEqual([ui.a.textContent, ui.b.textContent, ui.player.currentTime, ui.player.leftOnLoad.length], initial)
    assert.equal(ui.skip.checked, excluded)
    assert.equal(ui.balance.disabled, variant && excluded)
  }
  ui.undo.click()
  assert.equal(ui.undo.disabled, true)
  assert.equal(ui.save.disabled, true)
  assert.equal(ui.a.textContent, 'Set A')
  assert.equal(ui.b.textContent, 'Set B')
})

test('excluding the third check keeps all four cues byte-for-byte in each regular export', async () => {
  const ui = exercise()
  const saved = []
  for (const variant of [false, true]) {
    toggle(ui.variant, variant)
    const before = await exported(ui)
    toggle(ui.third, true)
    assert.deepEqual(await exported(ui), before)
    assert.equal(readSrt(before.data.toString()).cues.length, 4)
    toggle(ui.skip, false)
    assert.deepEqual(await exported(ui), before)
    saved.push(before)
  }
  assert.equal(saved[0].name, 'one-bad-mark.synced.srt')
  assert.equal(saved[1].name, 'one-late-cue.synced.srt')
  assert.notDeepEqual(saved[0].data, saved[1].data)
  assert.equal(saved[1].data.toString(), second)
})

test('the shortcut follows cue three even if another cue is selected or was already excluded', () => {
  const ui = exercise()
  toggle(ui.skip, true) // The initial selection is cue two.
  assert.equal(ui.third.checked, false)
  toggle(ui.variant, true)
  assert.match(ui.peak.textContent, /1000 ms late/)
  toggle(ui.third, true)
  assert.equal(ui.rows.children[2].attributes['aria-pressed'], 'true')
  assert.match(ui.peak.textContent, /No active checks/)
  assert.match(ui.reading.textContent, /2 excluded/)
  toggle(ui.skip, false)
  assert.equal(ui.third.checked, false)
  ui.rows.children[1].click()
  assert.equal(ui.skip.checked, true)
  toggle(ui.skip, false)
  toggle(ui.third, true)
  assert.match(ui.peak.textContent, /On time/)
})

test('a replaced observation and a temporary pin both update the shortcut and the peak', () => {
  const ui = exercise()
  toggle(ui.variant, true)
  toggle(ui.third, true)
  ui.player.currentTime = 9.2
  ui.check.click()
  assert.equal(ui.skip.checked, false)
  assert.equal(ui.third.checked, false)
  assert.match(ui.peak.textContent, /220 ms late/)
  ui.b.click()
  assert.equal(ui.third.disabled, true)
  assert.equal(ui.skip.disabled, true)
  ui.undo.click()
  assert.equal(ui.third.disabled, false)
  assert.match(ui.peak.textContent, /220 ms late/)
  toggle(ui.variant, false)
  assert.match(ui.peak.textContent, /462 ms early/)
  toggle(ui.variant, true)
  assert.match(ui.peak.textContent, /220 ms late/)
})

test('a comparison selects the sound at 8.420 s and the predicted subtitle at 9.420 s', () => {
  const ui = exercise()
  toggle(ui.variant, true)
  assert.match(ui.limit.textContent, /Compare #3/)
  ui.limit.click()
  assert.equal(ui.player.currentTime, 8.42)
  ui.limit.click()
  assert.equal(ui.player.currentTime, 9.42)
  assert.equal(ui.check.disabled, true)
  toggle(ui.third, true)
  assert.equal(ui.check.disabled, true)
  toggle(ui.variant, false)
  assert.equal(ui.check.disabled, true)
  assert.equal(ui.player.currentTime, 9.42)
})

test('leaving the exercise never gives a personal upload the two built-in switches', async () => {
  for (const action of ['demo', 'video', 'captions']) {
    const ui = exercise()
    toggle(ui.variant, true)
    toggle(ui.third, true)
    if (action === 'demo') {
      ui.demo.click()
      assert.equal(ui.variant.checked, false)
      assert.equal(ui.cut.checked, false)
    }
    if (action === 'video') await ui.choose(ui.media, clip)
    if (action === 'captions') await ui.choose(ui.file, new File([second], 'one-late-cue.srt'))
    ui.ready()
    assert.equal(ui.challenge.hidden, true)
    assert.equal(ui.save.disabled, true)
    assert.equal(ui.undo.disabled, true)
    assert.equal(ui.limit.hidden, true)
    assert.equal(ui.rows.children.length, { demo: 3, video: 0, captions: 4 }[action])
    assert.equal(ui.steps.hidden, action !== 'demo')
    if (action === 'video') assert.equal(ui.player.src.startsWith('blob:'), true)
    if (action === 'captions') assert.equal(ui.player.src, '')
  }
})

test('a rejected upload leaves both switches and the saved SRT intact', async () => {
  const ui = exercise()
  toggle(ui.variant, true)
  toggle(ui.third, true)
  const before = await exported(ui)
  await ui.choose(ui.file, srt('not a caption'))
  assert.equal(ui.challenge.hidden, false)
  assert.equal(ui.third.checked, true)
  assert.equal(ui.variant.checked, true)
  assert.match(ui.status.textContent, /Track unchanged/)
  assert.deepEqual(await exported(ui), before)
})

test('restored form values cannot select an edition or exclude preset evidence at startup', () => {
  for (const search of ['', '?pin', '?four']) {
    const ui = studio(search, Math, ['cut', 'variant', 'third', 'skip', 'original'])
    ui.ready()
    for (const id of ['cut', 'variant', 'third', 'skip', 'original']) {
      assert.equal(ui[id].checked, false, search + ' ' + id)
    }
    assert.match(ui.reading.textContent, /Cue #2 check at 00:00:08\.000/)
    if (!search) continue
    assert.equal(ui.rows.children[1].attributes['aria-pressed'], 'true')
    ui.rows.children[2].click()
    ui.player.currentTime = 8.7
    ui.check.click()
    assert.match(ui.reading.textContent, /Cue #3 check at 00:00:08\.700/)
  }
})

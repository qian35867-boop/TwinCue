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
    ui.audition('Original')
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
    [true, true, 'On time', /^On time$/],
    [false, true, '462 ms early', /≥231 ms/]
  ]
  for (const [variant, excluded, error, bound] of [...cases, ...cases.toReversed()]) {
    toggle(ui.variant, variant)
    ui.rows.children[2].click()
    toggle(ui.skip, excluded)
    assert.ok(ui.reading.textContent.split('\n')[0].endsWith(error), ui.reading.textContent)
    assert.match(ui.reading.textContent, bound)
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
    ui.rows.children[2].click()
    toggle(ui.skip, true)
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

test('exclusion belongs to the selected sound and survives preview changes', () => {
  const ui = exercise()
  ui.rows.children[2].click()
  toggle(ui.skip, true)
  ui.rows.children[1].click()
  assert.equal(ui.skip.checked, false)
  assert.equal(ui.skip.disabled, false)
  ui.audition('Original')
  ui.rows.children[2].click()
  assert.equal(ui.skip.checked, true)
  assert.match(ui.rows.children[2].lastChild.textContent, /Excluded/)
  ui.audition('Pinned')
  assert.equal(ui.skip.checked, true)
  toggle(ui.skip, false)
  assert.ok(ui.tab('Best fit'))
})

test('a replaced observation and a temporary pin restore the original exclusion after undo', () => {
  const ui = exercise()
  ui.rows.children[2].click()
  ui.player.currentTime = 9
  ui.check.click()
  assert.match(ui.replay.textContent, /09.000 · 151 ms early/)
  toggle(ui.skip, true)
  ui.b.click()
  assert.ok(ui.skip.disabled && ui.skip.checked)
  ui.undo.click()
  assert.ok(ui.skip.checked && !ui.skip.disabled)
  toggle(ui.skip, false)
  assert.match(ui.replay.textContent, /09.000 · 151 ms early/)
})

test('a comparison replays the same 8.420 s sound and visits the predicted 9.420 s cue', () => {
  const ui = exercise()
  toggle(ui.variant, true)
  ui.rows.children[2].click()
  ui.replay.click()
  assert.equal(ui.player.currentTime, 7.42)
  assert.match(ui.replay.textContent, /08.420 · 1000 ms late/)
  ui.jump.click()
  assert.equal(ui.player.currentTime, 9.42)
  assert.equal(ui.check.disabled, true)
  ui.listen.click()
  assert.equal(ui.player.currentTime, 8.42)
  assert.equal(ui.check.disabled, false)
})


test('leaving the exercise never gives a personal upload the two built-in switches', async () => {
  for (const action of ['demo', 'video', 'captions']) {
    const ui = exercise()
    toggle(ui.variant, true)
    ui.rows.children[2].click()
    toggle(ui.skip, true)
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
    assert.equal(ui.reading.textContent.includes('≥'), false)
    assert.equal(ui.rows.children.length, { demo: 3, video: 0, captions: 4 }[action])
    assert.equal(ui.steps.hidden, action !== 'demo')
    if (action === 'video') assert.equal(ui.player.src.startsWith('blob:'), true)
    if (action === 'captions') assert.equal(ui.player.src, '')
  }
})

test('a rejected upload leaves both switches and the saved SRT intact', async () => {
  const ui = exercise()
  toggle(ui.variant, true)
  ui.rows.children[2].click()
  toggle(ui.skip, true)
  const before = await exported(ui)
  await ui.choose(ui.file, srt('not a caption'))
  assert.equal(ui.challenge.hidden, false)
  assert.equal(ui.skip.checked, true)
  assert.equal(ui.variant.checked, true)
  assert.match(ui.status.textContent, /Track unchanged/)
  assert.deepEqual(await exported(ui), before)
})

test('restored form values cannot select an edition or exclude preset evidence at startup', () => {
  for (const search of ['', '?pin', '?four']) {
    const ui = studio(search, Math, ['cut', 'variant', 'skip'])
    ui.ready()
    for (const id of ['cut', 'variant', 'skip']) {
      assert.equal(ui[id].checked, false, search + ' ' + id)
    }
    if (search) assert.equal(ui.rows.children[1].attributes['aria-pressed'], 'true')
    ui.rows.children[1].click()
    assert.match(ui.replay.textContent, /#2 · 00:00:08\.000/)
    if (!search) continue
    assert.equal(ui.rows.children[1].attributes['aria-pressed'], 'true')
    ui.rows.children[2].click()
    ui.player.currentTime = 8.7
    ui.check.click()
    assert.match(ui.replay.textContent, /#3 · 00:00:08\.700/)
  }
})

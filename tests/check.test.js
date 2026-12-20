// A third sound can test the correction. It must never affect the two pins or the exported times.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { readFileSync } = require('node:fs')
const { join } = require('node:path')
const { readSrt, stamp } = require('../sync')
const { studio, captions, clip, srt, spans } = require('./test_fixture')

function withCut(ui, enabled) {
  ui.cut.checked = enabled
  ui.cut.onchange()
}

async function savedBytes(ui) {
  const before = ui.downloads.length
  ui.save.click()
  assert.equal(ui.downloads.length, before + 1)
  return Buffer.from(await ui.downloads.at(-1).blob.arrayBuffer())
}

test('the middle sound is measured before either pin and follows each change of slope', () => {
  const ui = studio()
  assert.ok(ui.check.disabled)
  ui.ready()
  assert.match(ui.reading.textContent, /#2.*08\.000\n2000 ms late$/)
  ui.last.click()
  assert.match(ui.reading.textContent, /2000 ms late → 1000 ms early$/)
  ui.first.click()
  assert.match(ui.reading.textContent, /2000 ms late → On time$/)
  ui.undo.click()
  assert.match(ui.reading.textContent, /1000 ms early$/)
  ui.reset.click()
  assert.match(ui.reading.textContent, /\n2000 ms late$/)
  ui.undo.click()
  assert.match(ui.reading.textContent, /1000 ms early$/)
})

test('one extra second after the first sound defeats two perfect endpoints', async () => {
  const ui = studio()
  ui.ready()
  ui.first.click()
  ui.last.click()
  ui.middle.click()
  const clean = await savedBytes(ui)
  const pins = [ui.a.textContent, ui.b.textContent]
  const loads = ui.player.leftOnLoad.length
  for (let i = 0; i < 3; i++) {
    withCut(ui, true)
    assert.equal(ui.proof.textContent, '8.4s')
    assert.match(ui.reading.textContent, /3000 ms late → 400 ms late$/)
    assert.deepEqual([ui.a.textContent, ui.b.textContent], pins)
    assert.equal(ui.player.currentTime, 8)
    assert.equal(ui.check.textContent, 'Mark sound #2')
    assert.equal(ui.player.leftOnLoad.length, loads)
    assert.deepEqual(ui.track.cues.map(c => c.startTime), [2, 8.4, 14])
    const adjusted = readSrt((await savedBytes(ui)).toString()).cues
    assert.deepEqual(spans(adjusted), [[2000, 3680], [8400, 10080], [14000, 15680]])
    withCut(ui, false)
    assert.deepEqual(await savedBytes(ui), clean)
  }
  ui.undo.click()
  assert.equal(ui.b.textContent, 'Set B')
  ui.undo.click()
  assert.ok(ui.undo.disabled)
})

test('cut mode may be enabled before calibration and resets on a fresh demo', () => {
  const ui = studio()
  ui.ready()
  withCut(ui, true)
  assert.deepEqual(ui.track.cues.map(c => c.startTime), [3, 11, 18])
  assert.ok(ui.save.disabled && ui.undo.disabled)
  ui.last.click()
  ui.first.click()
  assert.match(ui.reading.textContent, /400 ms late$/)
  ui.original.checked = true
  ui.original.onchange()
  assert.equal(ui.proof.textContent, '11s')
  assert.match(ui.reading.textContent, /400 ms late$/)
  ui.demo.click()
  ui.ready()
  assert.equal(ui.cut.checked, false)
  assert.equal(ui.proof.textContent, '10s')
  assert.ok(ui.save.disabled && ui.undo.disabled)
  assert.match(ui.reading.textContent, /2000 ms late$/)
})

test('a check uses the paused sound and never seeks, overwrites pins or changes the download', async () => {
  const ui = studio()
  ui.ready()
  ui.first.click()
  ui.last.click()
  const bytes = await savedBytes(ui)
  ui.original.checked = true
  ui.original.onchange()
  ui.rows.children[1].click()
  ui.player.paused = false
  let at = 8.135
  Object.defineProperty(ui.player, 'currentTime', {
    get() { return at },
    set() { assert.fail('a measurement must not seek to the calculated caption') }
  })
  const track = ui.track.cues.slice()
  ui.check.click()
  assert.ok(ui.player.paused && ui.original.checked)
  assert.match(ui.reading.textContent, /08\.135\n1865 ms late → 135 ms early$/)
  assert.equal(ui.track.cues[1], track[1])
  assert.deepEqual(await savedBytes(ui), bytes)
  at = 7.9
  ui.player.ontimeupdate()
  assert.match(ui.reading.textContent, /135 ms early$/)
  ui.check.click()
  assert.match(ui.reading.textContent, /2100 ms late → 100 ms late$/)
  ui.undo.click()
  assert.equal(ui.b.textContent, 'Set B')
  assert.match(ui.reading.textContent, /1100 ms late$/)
  ui.undo.click()
  assert.ok(ui.undo.disabled)
})

test('a perfect starting cue can get worse without non-finite error percentages', () => {
  const ui = studio()
  ui.ready()
  ui.rows.children[1].click()
  ui.player.currentTime = 10
  ui.check.click()
  assert.match(ui.reading.textContent, /\nOn time$/)
  assert.ok(ui.undo.disabled && ui.save.disabled)
  ui.first.click()
  assert.match(ui.reading.textContent, /On time → 1000 ms early$/)
  ui.last.click()
  assert.match(ui.reading.textContent, /On time → 2000 ms early$/)
  assert.doesNotMatch(ui.reading.textContent, /Infinity|NaN/)
})

test('a check with the same original timestamp as a pin cannot count as independent evidence', async () => {
  const ui = studio()
  const repeated = captions + '\r\n10\r\n00:00:03,000 --> 00:00:05,000\r\nSame start'
  await ui.choose(ui.file, srt(repeated))
  assert.ok(ui.check.disabled)
  await ui.choose(ui.media, clip)
  ui.ready()
  ui.player.currentTime = 2
  ui.rows.children[2].click()
  ui.check.click()
  ui.rows.children[0].click()
  ui.a.click()
  assert.match(ui.reading.textContent, /Cue #3 shares a pin/)
  assert.doesNotMatch(ui.reading.textContent, /On time|→/)
  ui.undo.click()
  assert.match(ui.reading.textContent, /1000 ms late$/)
})

test('invalid pin pairs hide any prior adjusted reading, and undo restores it', () => {
  const ui = studio()
  ui.ready()
  ui.first.click()
  ui.last.click()
  const good = ui.reading.textContent
  ui.a.click()
  assert.ok(ui.save.disabled)
  assert.match(ui.status.textContent, /different start/)
  assert.doesNotMatch(ui.reading.textContent, /→|On time/)
  ui.undo.click()
  assert.equal(ui.reading.textContent, good)
})

test('the check stays attached to a global index across pages and rejected imports', async () => {
  const ui = studio()
  const blocks = Array.from({ length: 103 }, (_, i) => {
    const at = (i + 1) * 1000
    return String(i + 1) + '\n' + stamp(at) + ' --> ' + stamp(at + 500) + '\nLine ' + (i + 1)
  })
  await ui.choose(ui.file, srt(blocks.join('\n\n')))
  await ui.choose(ui.media, clip)
  ui.ready(120)
  ui.page.value = '50'
  ui.page.onchange()
  ui.player.currentTime = 50.5
  ui.check.click()
  assert.match(ui.reading.textContent, /#51.*50\.500\n500 ms late$/)
  ui.page.value = '0'
  ui.page.onchange()
  ui.player.currentTime = 0.5
  ui.a.click()
  ui.page.value = '100'
  ui.page.onchange()
  ui.player.currentTime = 100.6
  ui.b.click()
  assert.match(ui.reading.textContent, /#51.*50\.500\n500 ms late → 50 ms late$/)
  const previous = ui.reading.textContent
  await ui.choose(ui.file, srt('broken'))
  assert.equal(ui.reading.textContent, previous)
  await ui.choose(ui.media, clip)
  ui.ready(120)
  assert.doesNotMatch(ui.reading.textContent, /#51|500 ms/)
  ui.check.click()
  assert.match(ui.reading.textContent, /#101/)
  await ui.choose(ui.file, srt())
  assert.doesNotMatch(ui.reading.textContent, /#101|500 ms/)
})

test('a zero-time check on an imported file survives metadata refresh and becomes unavailable on video failure', async () => {
  const ui = studio()
  await ui.choose(ui.media, clip)
  ui.ready()
  assert.ok(ui.check.disabled)
  await ui.choose(ui.file, srt())
  ui.check.click()
  assert.match(ui.reading.textContent, /#1.*00\.000\n3000 ms late$/)
  ui.player.ondurationchange({ type: 'durationchange' })
  assert.match(ui.reading.textContent, /3000 ms late$/)
  ui.player.error = new Error()
  ui.player.onerror({ type: 'error' })
  assert.ok(ui.check.disabled)
  assert.match(ui.status.textContent, /cannot play/i)
})

test('the 8-second shortcut restores the known sound after a user takes a different measurement', () => {
  const ui = studio()
  ui.ready()
  ui.first.click()
  ui.last.click()
  ui.middle.click()
  ui.ahead.click()
  ui.check.click()
  assert.match(ui.reading.textContent, /100 ms early$/)
  ui.middle.click()
  assert.match(ui.reading.textContent, /08\.000\n2000 ms late → On time$/)
  ui.undo.click()
  assert.equal(ui.b.textContent, 'Set B')
})

test('changing editions never leaks the sample or its reference into a real video', async () => {
  const ui = studio()
  ui.ready()
  withCut(ui, true)
  ui.first.click()
  ui.last.click()
  await ui.choose(ui.media, clip)
  ui.ready()
  assert.equal(ui.track.cues.length, 0)
  assert.ok(ui.steps.hidden && ui.undo.disabled && ui.save.disabled && ui.check.disabled)
  assert.doesNotMatch(ui.reading.textContent, /400 ms|On time/)
  await ui.choose(ui.file, srt())
  assert.deepEqual(ui.track.cues.map(c => c.startTime), [3, 10])
  assert.equal(ui.check.disabled, false)
  assert.doesNotMatch(ui.reading.textContent, /400 ms|On time/)
})

test('measuring a pinned cue is disabled without erasing an earlier independent measurement', async () => {
  const ui = studio()
  ui.ready()
  ui.first.click()
  ui.last.click()
  ui.middle.click()
  ui.back.click()
  ui.check.click()
  const previous = ui.reading.textContent
  assert.match(previous, /100 ms late$/)
  const saved = await savedBytes(ui)

  for (const index of [0, 2]) {
    ui.rows.children[index].click()
    assert.equal(ui.check.disabled, true)
    ui.check.click()
    assert.equal(ui.reading.textContent, previous)
  }
  assert.deepEqual(await savedBytes(ui), saved)
  ui.undo.click()
  assert.equal(ui.check.disabled, false)
  assert.match(ui.reading.textContent, /07\.900\n2100 ms late → 1100 ms late$/)
})

test('a duplicate start cannot replace a check even on a different page', async () => {
  const ui = studio()
  const blocks = Array.from({ length: 51 }, (_, i) => {
    const start = i === 50 ? 3000 : 3000 + i * 1000
    return [i + 1, stamp(start) + ' --> ' + stamp(start + 500), 'Line ' + (i + 1)].join('\n')
  })
  await ui.choose(ui.file, srt(blocks.join('\n\n')))
  await ui.choose(ui.media, clip)
  ui.ready(60)
  ui.player.currentTime = 2
  ui.a.click()
  ui.rows.children[1].click()
  ui.player.currentTime = 3
  ui.check.click()
  const previous = ui.reading.textContent
  assert.match(previous, /#2.*03\.000\n1000 ms late → On time$/)
  ui.page.value = '50'
  ui.page.onchange()
  assert.ok(ui.check.disabled)
  ui.check.click()
  assert.equal(ui.reading.textContent, previous)
  ui.reset.click()
  assert.equal(ui.check.disabled, false)
  ui.undo.click()
  assert.ok(ui.check.disabled)
  assert.equal(ui.reading.textContent, previous)
})

test('the same extra second on opposite sides of a sound produces opposite errors in real SRTs', async () => {
  const ui = studio()
  await ui.choose(ui.media, clip)
  ui.ready()
  for (const [middle, expected, error] of [[10, 7600, '400 ms early'], [11, 8400, '400 ms late']]) {
    const source = [3, middle, 18].map((s, i) => {
      const at = n => '00:00:' + String(n).padStart(2, '0') + ',000'
      return [i + 1, at(s) + ' --> ' + at(s + 1), 'Sound ' + i].join('\r\n')
    }).join('\r\n\r\n')
    await ui.choose(ui.file, new File([source], 'Beacon Cut.srt'))
    assert.ok(ui.steps.hidden, 'a matching file name cannot activate demo behavior')
    ui.flash(1)
    ui.check.click()
    ui.flash(2)
    ui.a.click()
    ui.flash(0)
    ui.b.click()
    assert.ok(ui.reading.textContent.endsWith(error))
    const output = readSrt((await savedBytes(ui)).toString()).cues
    assert.deepEqual(output.map(c => c.start), [2000, expected, 14000])
    assert.equal(ui.track.cues[1].startTime, expected / 1000)
  }
})

test('each edition has its own download name and timing, even with the original preview on', async () => {
  const ui = studio()
  ui.ready()
  ui.first.click()
  ui.last.click()
  for (const [cut, name, expected] of [[true, 'Beacon Cut', 8400], [false, 'Beacon Bay', 8000]]) {
    withCut(ui, cut)
    ui.original.checked = true
    ui.original.onchange()
    assert.equal(ui.count.textContent, name + '.srt · 3')
    assert.equal(ui.proof.textContent, cut ? '11s' : '10s')
    const bytes = await savedBytes(ui)
    assert.equal(ui.downloads.at(-1).name, name + '.synced.srt')
    const roundTrip = studio()
    await roundTrip.choose(roundTrip.media, clip)
    roundTrip.ready()
    await roundTrip.choose(roundTrip.file, new File([bytes], ui.downloads.at(-1).name))
    assert.ok(roundTrip.steps.hidden && roundTrip.save.disabled && roundTrip.undo.disabled)
    assert.deepEqual(roundTrip.track.cues.map(c => c.startTime), [2, expected / 1000, 14])
    roundTrip.flash(1)
    roundTrip.check.click()
    assert.equal(roundTrip.reading.textContent.split('\n')[1], cut ? '400 ms late' : 'On time')
  }
})

test('a check is restored after the user unpins its start even when the edition changes', () => {
  const ui = studio()
  ui.ready()
  ui.first.click()
  ui.last.click()
  ui.middle.click()
  ui.a.click()
  assert.ok(ui.check.disabled)
  assert.match(ui.reading.textContent, /Cue #2 shares a pin/)
  withCut(ui, true)
  assert.match(ui.reading.textContent, /Cue #2 shares a pin/)
  ui.undo.click()
  assert.equal(ui.check.disabled, false)
  assert.match(ui.reading.textContent, /3000 ms late → 400 ms late$/)
  assert.equal(ui.player.currentTime, 8)
  assert.equal(ui.proof.textContent, '8.4s')
})

test('when the measured cue becomes a pin, the warning names it even after selecting another line', () => {
  const ui = studio()
  ui.ready()
  ui.middle.click()
  ui.b.click()
  assert.ok(ui.check.disabled)
  ui.rows.children[2].click()
  assert.equal(ui.check.disabled, false)
  assert.match(ui.check.textContent, /sound #3/)
  assert.match(ui.reading.textContent, /^Cue #2 shares a pin/)
  ui.flash(2)
  ui.check.click()
  assert.match(ui.reading.textContent, /^Cue #3.*14\.000/)
})

test('the optional SRT reproduces an early middle caption outside demo mode', async () => {
  const bytes = readFileSync(join(__dirname, '..', 'docs', 'after-bell.srt'))
  const ui = studio()
  await ui.choose(ui.file, new File([bytes], 'after-bell.srt'))
  await ui.choose(ui.media, clip)
  ui.ready()
  assert.ok(ui.steps.hidden)
  ui.flash(0)
  ui.a.click()
  ui.flash(2)
  ui.b.click()
  ui.flash(1)
  ui.check.click()
  assert.match(ui.reading.textContent, /2000 ms late → 400 ms early$/)
  const output = (await savedBytes(ui)).toString()
  assert.deepEqual(spans(readSrt(output).cues), [[2000, 3680], [7600, 9280], [14000, 15680]])
  assert.equal(ui.downloads[0].name, 'after-bell.synced.srt')
})

test('jumping to a prediction never turns a known miss into a perfect check', async () => {
  const ui = studio()
  ui.ready()
  ui.first.click()
  ui.last.click()
  ui.middle.click()
  withCut(ui, true)
  const reading = ui.reading.textContent
  const bytes = await savedBytes(ui)
  assert.match(reading, /400 ms late$/)

  for (const raw of [false, true]) {
    ui.original.checked = raw
    ui.original.onchange()
    ui.jump.click()
    assert.equal(ui.player.currentTime, raw ? 11 : 8.4)
    ui.player.onseeked()
    assert.equal(ui.check.disabled, true)
    assert.match(ui.check.textContent, /play or nudge/i)
    ui.check.click()
    assert.equal(ui.reading.textContent, reading)
    assert.deepEqual(await savedBytes(ui), bytes)
    ui.middle.click()
    assert.equal(ui.check.disabled, false)
  }
  ui.undo.click()
  assert.equal(ui.b.textContent, 'Set B')
})

test('manual movement re-enables measurement and playback can supply a different time', () => {
  const ui = studio()
  ui.ready()
  ui.rows.children[1].click()
  ui.jump.click()
  assert.ok(ui.check.disabled)
  ui.back.click()
  assert.equal(ui.check.disabled, false)
  assert.match(ui.check.textContent, /#2/)
  ui.check.click()
  assert.match(ui.reading.textContent, /09\.900\n100 ms late$/)
  ui.jump.click()
  ui.player.currentTime = 10.175
  ui.player.paused = false
  ui.player.onplaying()
  ui.player.ontimeupdate()
  assert.equal(ui.check.disabled, false)
  ui.check.click()
  assert.match(ui.reading.textContent, /175 ms early$/)
})

test('a jump to a clamped time is still a prediction, but a new file starts clean', async () => {
  const ui = studio()
  await ui.choose(ui.file, srt())
  await ui.choose(ui.media, clip)
  ui.ready(5)
  ui.rows.children[1].click()
  ui.jump.click()
  assert.equal(ui.player.currentTime, 5)
  assert.ok(ui.check.disabled)
  await ui.choose(ui.file, srt())
  assert.equal(ui.check.disabled, false)
  assert.match(ui.check.textContent, /#1/)
  ui.check.click()
  assert.match(ui.reading.textContent, /#1.*05\.000/)
})

test('a cue selection never changes the number on a previous sound check', () => {
  const ui = studio()
  ui.ready()
  assert.match(ui.reading.textContent, /Cue #2/)
  assert.equal(ui.check.textContent, 'Mark sound #1')
  ui.rows.children[2].click()
  assert.match(ui.reading.textContent, /Cue #2/)
  assert.equal(ui.check.textContent, 'Mark sound #3')
})

test('a preview prediction cannot become either manual pin, even after selecting another row', async () => {
  const ui = studio()
  ui.ready()
  ui.first.click()
  ui.last.click()
  ui.middle.click()
  withCut(ui, true)
  const pins = () => [ui.a.textContent, ui.b.textContent]
  const before = pins()
  const bytes = await savedBytes(ui)

  for (const original of [true, false]) {
    ui.original.checked = original
    ui.original.onchange()
    ui.rows.children[1].click()
    ui.jump.click()
    for (const index of [1, 0, 2]) {
      ui.rows.children[index].click()
      for (const control of [ui.a, ui.b, ui.check]) {
        assert.equal(control.disabled, true)
        control.click()
      }
      assert.equal(ui.check.textContent, index === 1 ? 'Play or nudge first' : 'Pinned #' + (index + 1))
      assert.deepEqual(pins(), before)
      assert.deepEqual(await savedBytes(ui), bytes)
    }
    ui.rows.children[1].click()
    ui.player.currentTime += 0.033
    ui.player.onseeked({ type: 'seeked' })
    assert.ok(ui.a.disabled && ui.b.disabled)
    ui.back.click()
    assert.ok(!ui.a.disabled && !ui.b.disabled)
  }
  ui.undo.click()
  assert.equal(ui.b.textContent, 'Set B')
})

test('a deliberate measurement after Compare can replace a pin and be undone', async () => {
  const ui = studio('?pin')
  ui.ready()
  const bytes = await savedBytes(ui)
  ui.limit.click()
  ui.limit.click()
  assert.ok(ui.a.disabled && ui.b.disabled && ui.check.disabled)
  ui.player.currentTime = 8.6
  ui.player.onseeked({ type: 'seeked' })
  assert.ok(!ui.a.disabled && !ui.b.disabled && !ui.check.disabled)
  ui.b.click()
  assert.match(ui.b.textContent, /Replace B #3 .*08\.600/)
  assert.notDeepEqual(await savedBytes(ui), bytes)
  ui.undo.click()
  assert.deepEqual(await savedBytes(ui), bytes)
})

test('numbered demo buttons supply known sound times while manual pins are locked', () => {
  const ui = studio()
  ui.ready()
  ui.jump.click()
  assert.ok(ui.a.disabled && ui.b.disabled)
  ui.first.click()
  ui.last.click()
  assert.equal(ui.proof.textContent, '8s')
  assert.equal(ui.save.disabled, false)
})

// Shift activates a separate command on the manual button. A disabled button must still ignore it.
function clearCheck(ui) {
  assert.equal(ui.check.disabled, false)
  ui.check.onclick({ currentTarget: ui.check, shiftKey: true })
}

test('clearing a personal sound removes its evidence and releases the last unload warning', async () => {
  for (const excluded of [false, true]) {
    const ui = studio()
    await ui.choose(ui.file, srt())
    await ui.choose(ui.media, clip)
    ui.ready()
    ui.player.currentTime = 3.4
    ui.check.click()
    if (excluded) {
      ui.skip.checked = true
      ui.skip.onchange()
    }
    assert.ok(ui.wouldWarn())
    clearCheck(ui)
    assert.equal(ui.wouldWarn(), false)
    assert.equal(ui.skip.disabled, true)
    assert.equal(ui.skip.checked, false)
    assert.doesNotMatch(ui.rows.children[0].lastChild.textContent, /Excluded|early|late/)
    assert.equal(ui.reading.textContent, 'Check an unpinned cue by ear.')
    assert.equal(ui.undo.disabled, true)
    assert.equal(ui.player.currentTime, 3.4)
    clearCheck(ui)
    assert.equal(ui.wouldWarn(), false)
    ui.check.click()
    assert.equal(ui.wouldWarn(), true)
  }
})

test('forgetting a check keeps both pins and their exact download but retires a stale copy', async () => {
  const ui = studio()
  ui.ready()
  ui.first.click()
  ui.last.click()
  ui.middle.click()
  withCut(ui, true)
  assert.equal(ui.balance.hidden, false)
  const regular = await savedBytes(ui)
  clearCheck(ui)
  assert.equal(ui.balance.hidden, true)
  assert.equal(ui.balance.disabled, true)
  assert.equal(ui.listen.hidden, true)
  assert.equal(ui.limit.hidden, true)
  assert.deepEqual(await savedBytes(ui), regular)
  ui.undo.click()
  assert.equal(ui.b.textContent, 'Set B')
  assert.equal(ui.skip.disabled, true)
  ui.middle.onclick({ shiftKey: true })
  assert.match(ui.reading.textContent, /Cue #2 check/)
})

test('a shared start allows replacement by sound, but only the owner row can delete the check', async () => {
  const ui = studio()
  const text = ['One', 'Two'].map(line => '00:00:01,000 --> 00:00:02,000\n' + line).join('\n\n')
  await ui.choose(ui.file, srt(text))
  await ui.choose(ui.media, clip)
  ui.ready()
  ui.player.currentTime = 1.2
  ui.check.click()
  ui.rows.children[1].click()
  clearCheck(ui)
  assert.match(ui.reading.textContent, /Cue #1 check/)
  assert.ok(ui.wouldWarn())
  ui.check.click()
  assert.match(ui.reading.textContent, /Cue #2 check/)
  clearCheck(ui)
  assert.equal(ui.wouldWarn(), false)
})

test('Delete check handles a double tap and leaves a sibling and its pin alone', async () => {
  const ui = studio()
  const remove = ui['del-check']
  const lines = ['First', 'Second'].map(label => '00:00:01,000 --> 00:00:02,000\n' + label)
  await ui.choose(ui.file, srt(lines.join('\n\n')))
  await ui.choose(ui.media, clip)
  ui.ready()
  assert.equal(remove.disabled, true)
  ui.player.currentTime = 1.2
  ui.check.click()
  ui.skip.checked = true
  ui.skip.onchange()
  assert.equal(remove.disabled, false)

  ui.rows.children[1].click()
  assert.equal(remove.disabled, true)
  remove.click()
  ui.a.click()
  ui.rows.children[0].click()
  assert.equal(remove.disabled, true)
  remove.click()
  assert.match(ui.a.textContent, /Replace A #2/)
  ui.undo.click()
  assert.equal(ui.skip.checked, true)
  assert.equal(remove.disabled, false)

  remove.click()
  remove.click()
  assert.equal(remove.disabled, true)
  assert.equal(ui.skip.disabled, true)
  assert.equal(ui.wouldWarn(), false)
  assert.equal(ui.player.currentTime, 1.2)
})

test('deleting a check while parked on a prediction cannot unlock measurement or move either pin', async () => {
  const ui = studio()
  ui.ready()
  ui.first.click()
  ui.last.click()
  ui.middle.click()
  withCut(ui, true)
  ui.jump.click()
  assert.equal(ui.check.disabled, true)
  assert.equal(ui['del-check'].disabled, false)
  assert.equal(ui.balance.hidden, false)
  const before = await savedBytes(ui)
  const position = ui.player.currentTime
  ui['del-check'].click()
  assert.equal(ui.check.disabled, true)
  assert.equal(ui['del-check'].disabled, true)
  assert.equal(ui.balance.hidden, true)
  assert.equal(ui.player.currentTime, position)
  assert.deepEqual(await savedBytes(ui), before)
  ui.undo.click()
  assert.equal(ui.b.textContent, 'Set B')
})

// Player readiness, navigation, the two timeline lanes and the live preview.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { readSrt, stamp } = require('../sync')
const { studio, captions, clip, srt, spans } = require('./test_fixture')

test('demo pauses at the first sound and starts with the original captions', () => {
  const ui = studio()
  assert.equal(ui.a.disabled, true)
  assert.equal(ui.player.src, 'beacon.webm')
  ui.ready()
  assert.equal(ui.player.paused, true)
  assert.equal(ui.player.currentTime, 2)
  assert.equal(ui.clock.textContent, '00:00:02.000')
  assert.equal(ui.rows.children.length, 3)
  assert.equal(ui.track.mode, 'showing')
  assert.deepEqual(ui.track.cues.map(c => c.startTime), [3, 10, 17])
  assert.equal(ui.save.disabled, true)
})

test('the guided demo highlights the next action but never gates a valid single-pin export', () => {
  const ui = studio()
  const state = () => [ui.steps.className, ui.proof.textContent, ui.save.disabled, ui.manual.open]
  ui.ready()
  assert.deepEqual(state(), ['A', '10s', true, false])
  assert.equal(ui.rows.children[0].attributes['aria-pressed'], 'true')
  assert.match(ui.reading.textContent, /^Cue #2 check .*2000 ms late$/s)
  ui.first.click()
  assert.deepEqual(state(), ['B', '9s', false, false])
  ui.last.click()
  assert.deepEqual(state(), ['check', '8s', false, false])
  ui.middle.click()
  assert.deepEqual(state(), ['cut', '8s', false, false])
  ui.cut.checked = true
  ui.cut.onchange()
  assert.deepEqual(state(), ['cut', '8.4s', false, false])
  assert.match(ui.reading.textContent, /400 ms late$/)
  ui.undo.click()
  assert.deepEqual(state(), ['B', '10s', false, false])
  ui.reset.click()
  assert.deepEqual(state(), ['A', '11s', true, false])
})

test('B can still go first and browsing the demo preserves the manual disclosure', () => {
  const ui = studio()
  ui.ready()
  ui.manual.open = true
  ui.last.click()
  assert.equal(ui.steps.className, 'A')
  ui.first.click()
  assert.equal(ui.steps.className, 'check')
  ui.middle.click()
  assert.equal(ui.steps.className, 'cut')
  ui.flash(0)
  ui.a.click()
  assert.equal(ui.manual.open, true)
  assert.equal(ui.proof.textContent, '8s')
  ui.undo.click()
  assert.equal(ui.proof.textContent, '7s')
})

test('opening either kind of file reveals manual controls and the demo restores the guided view', async () => {
  for (const videoFirst of [true, false]) {
    const ui = studio()
    ui.ready()
    const video = [ui.media, clip], subtitle = [ui.file, srt()]
    for (const item of videoFirst ? [video, subtitle] : [subtitle, video]) {
      await ui.choose(...item)
      assert.ok(ui.steps.hidden && ui.manual.open)
    }
    ui.ready()
    assert.equal(ui.a.disabled, false)
    assert.equal(ui.b.disabled, false)
    ui.demo.click()
    ui.ready()
    assert.ok(!ui.steps.hidden && !ui.manual.open)
  }
})

test('a rejected file leaves both guide position and manual preference alone', async () => {
  const ui = studio()
  ui.ready()
  ui.first.click()
  ui.manual.open = true
  await ui.choose(ui.file, srt('invalid'))
  assert.equal(ui.steps.className, 'B')
  assert.ok(!ui.steps.hidden && ui.manual.open)
  assert.equal(ui.proof.textContent, '9s')
  assert.equal(ui.save.disabled, false)
})

test('the untouched middle cue lands at 8s, with an 1800ms duration, in preview and download', async () => {
  const ui = studio()
  ui.ready()
  ui.a.click()
  assert.deepEqual(ui.track.cues.map(c => c.startTime), [2, 9, 16])
  ui.flash(2)
  ui.b.click()
  ui.flash(1)
  assert.equal(ui.player.currentTime, 8)
  assert.deepEqual(ui.track.cues.map(c => c.startTime), [2, 8, 14])
  assert.deepEqual(ui.track.cues.map(c => c.endTime), [3.8, 9.8, 15.8])
  assert.match(ui.rows.children[1].lastChild.textContent, /10\.000.*08\.000/)
  ui.original.checked = true
  ui.original.onchange()
  assert.deepEqual(ui.track.cues.map(c => c.startTime), [3, 10, 17])
  ui.save.click()
  ui.save.click()
  assert.equal(ui.downloads.length, 2)
  assert.equal(ui.downloads[0].name, 'Beacon Bay.synced.srt')
  const outputs = await Promise.all(ui.downloads.map(d => d.blob.text()))
  assert.equal(outputs[0], outputs[1])
  assert.deepEqual(spans(readSrt(outputs[0]).cues), [[2000, 3800], [8000, 9800], [14000, 15800]])
  ui.cleanup.forEach(fn => fn())
  assert.equal(ui.blobs.size, 0)
  ui.reset.click()
  assert.equal(ui.save.disabled, true)
  assert.equal(ui.original.checked, false)
})

test('the three demo shortcuts use only two anchors and match a manual export byte for byte', async () => {
  const ui = studio()
  ui.ready()
  ui.first.click()
  assert.equal(ui.player.currentTime, 2)
  assert.match(ui.a.textContent, /#1/)
  assert.equal(ui.b.textContent, 'Set B')
  assert.deepEqual(ui.track.cues.map(c => c.startTime), [2, 9, 16])
  ui.last.click()
  assert.equal(ui.player.currentTime, 14)
  assert.match(ui.b.textContent, /#3/)
  const buttons = [ui.a.textContent, ui.b.textContent]
  ui.middle.click()
  assert.equal(ui.player.currentTime, 8)
  assert.deepEqual([ui.a.textContent, ui.b.textContent], buttons)
  assert.equal(ui.check.textContent, 'Mark sound #2')
  assert.deepEqual(ui.track.cues.map(c => c.startTime), [2, 8, 14])
  ui.save.click()
  ui.reset.click()
  ui.flash(0)
  ui.a.click()
  ui.flash(2)
  ui.b.click()
  ui.save.click()
  assert.equal(await ui.downloads[0].blob.text(), await ui.downloads[1].blob.text())
})

test('the demo readout always follows the visible cue, including manual tweaks and comparison', async () => {
  const ui = studio()
  ui.ready()
  assert.equal(ui.proof.textContent, '10s')
  ui.first.click()
  assert.equal(ui.proof.textContent, '9s')
  assert.match(ui.status.textContent, /Shift -1000 ms.*Set B/)
  ui.last.click()
  assert.equal(ui.proof.textContent, '8s')
  assert.match(ui.status.textContent, /Time scale 0\.857143×/)
  ui.back.click()
  ui.b.click()
  assert.equal(ui.proof.textContent, '7.95s')
  assert.equal(ui.track.cues[1].startTime, 7.95)
  assert.match(ui.status.textContent, /0\.850000×/)
  ui.original.checked = true
  ui.original.onchange()
  assert.equal(ui.proof.textContent, '10s')
  ui.save.click()
  const exported = readSrt(await ui.downloads[0].blob.text())
  assert.equal(exported.cues[1].start, 7950)
  ui.undo.click()
  assert.equal(ui.proof.textContent, '8s')
  ui.reset.click()
  assert.equal(ui.proof.textContent, '10s')
})

test('selection keeps the playhead still; jump respects the chosen preview and nudge pauses', () => {
  const ui = studio()
  ui.ready()
  ui.a.click()
  ui.rows.children[2].click()
  assert.equal(ui.player.currentTime, 2)
  assert.equal(ui.rows.children[2].attributes['aria-pressed'], 'true')
  ui.jump.click()
  assert.equal(ui.player.currentTime, 16)
  ui.original.checked = true
  ui.original.onchange()
  ui.jump.click()
  assert.equal(ui.player.currentTime, 17)
  ui.player.paused = false
  ui.back.click()
  assert.equal(ui.player.paused, true)
  assert.equal(ui.player.currentTime, 16.9)
  ui.ahead.click()
  assert.equal(ui.player.currentTime, 17)
  ui.back.onclick({ shiftKey: true, currentTarget: ui.back })
  assert.equal(ui.player.currentTime, 16.99)
  ui.ahead.onclick({ shiftKey: true, currentTarget: ui.ahead })
  assert.equal(ui.player.currentTime, 17)
})

test('Find nearest follows the preview switch, keeps the time and chooses the first tie', () => {
  const ui = studio()
  ui.ready()
  ui.a.click()
  ui.flash(2)
  ui.b.click()
  ui.player.currentTime = 12
  ui.near.click()
  assert.equal(ui.check.textContent, 'Pinned #3')
  assert.equal(ui.rows.children[2].scrolled, 'nearest')
  ui.original.checked = true
  ui.original.onchange()
  ui.near.click()
  assert.equal(ui.check.textContent, 'Mark sound #2')
  assert.equal(ui.player.currentTime, 12)
  ui.player.currentTime = 6.5
  ui.near.click()
  assert.equal(ui.check.textContent, 'Pinned #1')
  assert.equal(ui.player.currentTime, 6.5)
})

test('a partial last page uses global cue numbers and keeps both pins when browsing', async () => {
  const ui = studio()
  const raw = Array.from({ length: 53 }, (_, i) => {
    const t = (i + 1) * 1000
    return stamp(t) + ' --> ' + stamp(t + 750) + '\nNote ' + (i + 1)
  }).join('\n\n')
  await ui.choose(ui.file, srt(raw))
  await ui.choose(ui.media, clip)
  ui.ready(60)
  ui.player.currentTime = 1.5
  ui.a.click()
  assert.equal(ui.page.children[1].text, '51–53')
  ui.rows.scrollTop = 850
  ui.page.value = '50'
  ui.page.onchange()
  assert.equal(ui.rows.scrollTop, 0)
  assert.equal(ui.rows.children[0].children[0], '51\u2003Note 51')
  assert.equal(ui.rows.children.length, 3)
  assert.equal(ui.check.textContent, 'Mark sound #51')
  assert.match(ui.rows.children[0].lastChild.textContent, /51\.000.*51\.500/)
  ui.rows.children[2].click()
  assert.equal(ui.check.textContent, 'Mark sound #53')
  assert.equal(ui.player.currentTime, 1.5)
  ui.player.currentTime = 53.5
  ui.b.click()
  ui.page.value = '0'
  ui.page.onchange()
  assert.match(ui.b.textContent, /#53/)
  assert.equal(ui.rows.children.length, 50)
  assert.equal(ui.track.cues.length, 53)
  ui.save.click()
  const result = readSrt(await ui.downloads[0].blob.text()).cues
  assert.equal(result.length, 53)
  assert.equal(result.at(-1).end, 54250)
  ui.demo.click()
  ui.ready()
  assert.equal(ui.page.hidden, true)
  assert.equal(ui.rows.children.length, 3)
  assert.equal(ui.check.textContent, 'Mark sound #1')
})

test('cue range is hidden for exactly 50 items and pagination has no phantom page', async () => {
  const ui = studio()
  for (const count of [50, 51, 100, 101]) {
    const text = Array(count).fill(captions.split('\r\n\r\n')[0]).join('\n\n')
    await ui.choose(ui.file, srt(text))
    assert.equal(ui.page.hidden, count === 50)
    assert.equal(ui.page.children.length, Math.ceil(count / 50))
    assert.equal(ui.rows.children.length, 50)
    ui.page.value = ui.page.children.at(-1).value
    ui.page.onchange()
    assert.equal(ui.rows.children.length, count % 50 || 50)
    ui.rows.children.at(-1).click()
    assert.equal(ui.check.textContent, 'Mark sound #' + count)
    assert.equal(ui.save.disabled, true)
  }
})

test('the slider follows the video while both previews use the exact cue endpoints', () => {
  const ui = studio()
  ui.ready(20)
  ui.first.click()
  ui.last.click()
  assert.equal(Number(ui.scrub.max), 20000)
  assert.equal(ui.scrub.disabled, false)
  const ranges = () => ui.track.cues.map(c => [Math.round(c.startTime * 1000), Math.round(c.endTime * 1000)])
  assert.deepEqual(ranges(), [[2000, 3800], [8000, 9800], [14000, 15800]])
  ui.original.checked = true
  ui.original.onchange()
  assert.deepEqual(ranges(), [[3000, 5100], [10000, 12100], [17000, 19100]])
  assert.equal(Number(ui.scrub.max), 20000)
})

test('scrubbing pauses the film without changing the selected cue or either pin', () => {
  const ui = studio()
  ui.ready()
  ui.first.click()
  ui.last.click()
  const pins = [ui.a.textContent, ui.b.textContent]
  ui.player.paused = false
  ui.scrub.value = '8123'
  ui.scrub.oninput()
  assert.equal(ui.player.paused, true)
  assert.equal(ui.player.currentTime, 8.123)
  assert.equal(ui.check.textContent, 'Pinned #3')
  assert.deepEqual([ui.a.textContent, ui.b.textContent], pins)
  ui.near.click()
  assert.equal(ui.check.textContent, 'Mark sound #2')
  ui.jump.click()
  assert.equal(ui.player.currentTime, 8)
})

test('the playhead and clock refresh on pause, seek completion and video release', () => {
  const ui = studio()
  ui.ready()
  for (const [type, value, label] of [['pause', 3.21, '03.210'], ['seeked', 9.123, '09.123'], ['emptied', 0, '00.000']]) {
    ui.player.currentTime = value
    ui.player['on' + type]({ type })
    assert.equal(ui.clock.textContent, '00:00:' + label)
    assert.equal(Number(ui.scrub.value), Math.round(value * 1000))
  }
})

test('nudges stop at both ends and still work for video with unknown duration', () => {
  const ui = studio()
  ui.ready()
  ui.player.currentTime = .04
  ui.back.click()
  assert.equal(ui.player.currentTime, 0)
  ui.player.currentTime = 19.99
  ui.ahead.click()
  assert.equal(ui.player.currentTime, 20)
  ui.demo.click()
  ui.ready(Infinity)
  ui.ahead.click()
  assert.equal(ui.player.currentTime, 2.1)
  ui.rows.children[2].click()
  ui.jump.click()
  assert.equal(ui.player.currentTime, 17)
  assert(Number.isFinite(Number(ui.scrub.max)))
})

test('only the sample has three bell hints, cleared on switching away and restored once on reload', async () => {
  const ui = studio()
  const hints = () => ui.rows.children.flatMap(row => {
    const match = row.children[0].match(/Bell at (\d+)s/)
    return match ? [Number(match[1]) * 1000] : []
  })
  ui.ready()
  ui.first.click()
  ui.last.click()
  assert.deepEqual(hints(), [2000, 8000, 14000])
  await ui.choose(ui.media, clip)
  ui.ready()
  assert.equal(hints().length, 0)
  await ui.choose(ui.file, srt())
  assert.equal(hints().length, 0)
  ui.demo.click()
  ui.ready()
  assert.equal(hints().length, 3)
})

test('a short cue in a long movie keeps its actual duration instead of spreading across adjacent cues', async () => {
  const ui = studio()
  await ui.choose(ui.media, clip)
  ui.ready(7200)
  await ui.choose(ui.file, srt(captions.replace('04,000', '03,100')))
  const first = ui.track.cues[0]
  assert.equal(Math.round(1000 * (first.endTime - first.startTime)), 100)
  assert.equal(Number(ui.scrub.max), 7200000)
})

test('pin controls show actual video positions on both demo and personal tracks', async () => {
  const ui = studio()
  const positions = () => [ui.a, ui.b].flatMap(button => {
    const match = button.textContent.match(/(\d+):(\d+):(\d+)\.(\d+)/)
    if (!match) return []
    const [, hour, minute, second, ms] = match.map(Number)
    return [((hour * 60 + minute) * 60 + second) * 1000 + ms]
  })
  ui.ready()
  assert.deepEqual(positions(), [])
  ui.first.click()
  ui.last.click()
  ui.middle.click()
  assert.deepEqual(positions(), [2000, 14000])
  ui.undo.click()
  assert.deepEqual(positions(), [2000])
  await ui.choose(ui.file, srt())
  await ui.choose(ui.media, clip)
  ui.ready()
  assert.deepEqual(positions(), [])
  ui.player.currentTime = 1.25
  ui.a.click()
  ui.rows.children[1].click()
  ui.player.currentTime = 13.125
  ui.b.click()
  assert.deepEqual(positions(), [1250, 13125])
  ui.player.duration = 40
  ui.player.ondurationchange({ type: 'durationchange' })
  assert.deepEqual(positions(), [1250, 13125])
  ui.player.currentTime = 40
  ui.b.click()
  assert.deepEqual(positions(), [1250, 40000])
  assert.equal(Number(ui.scrub.max), 40000)
  ui.reset.click()
  assert.deepEqual(positions(), [])
})

test('zero or missing duration cannot seek to an invalid time or produce a non-finite slider range', () => {
  for (const length of [0, NaN]) {
    const ui = studio()
    ui.ready(length)
    assert.equal(ui.player.currentTime, 0)
    assert.equal(ui.scrub.disabled, true)
    assert.equal(ui.steps.hidden, true)
    assert.equal(ui.a.disabled, true)
    assert.ok(Number(ui.scrub.max) >= 1)
    assert.ok(Number.isFinite(Number(ui.scrub.max)))
    ui.ready(20)
    assert.equal(ui.scrub.disabled, false)
    assert.equal(ui.player.currentTime, 2)
  }
})

test('when duration is unknown the scale includes the full original and corrected tracks', () => {
  const ui = studio()
  ui.ready(Infinity)
  ui.player.currentTime = 6
  ui.a.click()
  assert.equal(Number(ui.scrub.max), 22100)
  assert.equal(ui.track.cues.at(-1).endTime, 22.1)
  for (const cue of ui.track.cues) assert.ok(cue.endTime * 1000 <= Number(ui.scrub.max) + 1e-8)
  ui.player.currentTime = 1
  ui.a.click()
  assert.equal(Number(ui.scrub.max), 19100)
  assert.equal(ui.track.cues.at(-1).endTime, 17.1)
})

test('late video duration updates rescale the timeline without disturbing pins or preview', () => {
  const ui = studio()
  ui.ready(Infinity)
  ui.first.click()
  ui.last.click()
  ui.middle.click()
  ui.original.checked = true
  ui.original.onchange()
  ui.player.duration = 20.008
  ui.player.ondurationchange({ type: 'durationchange' })
  assert.equal(Number(ui.scrub.max), 20008)
  assert.equal(ui.player.currentTime, 8)
  assert.equal(ui.original.checked, true)
  assert.deepEqual(ui.track.cues.map(c => c.startTime), [3, 10, 17])
  assert.equal(ui.check.textContent, 'Mark sound #2')
  assert.equal(ui.save.disabled, false)
  assert.match(ui.a.textContent, /#1/)
  assert.match(ui.b.textContent, /#3/)
})

test('duration arriving after metadata unlocks editing without another metadata event', async () => {
  for (const initial of [NaN, 0]) {
    const ui = studio()
    await ui.choose(ui.media, clip)
    await ui.choose(ui.file, srt())
    ui.ready(initial)
    assert.equal(ui.a.disabled, true)
    ui.player.duration = 27
    ui.player.ondurationchange({ type: 'durationchange' })
    assert.equal(ui.scrub.disabled, false)
    assert.equal(ui.a.disabled, false)
    assert.equal(Number(ui.scrub.max), 27000)
    assert.equal(ui.track.cues.length, 2)
    ui.player.currentTime = 4
    ui.a.click()
    assert.equal(ui.track.cues[0].startTime, 4)
  }
})

test('expanding the range restores a playhead previously clamped at the last subtitle', async () => {
  const ui = studio()
  await ui.choose(ui.media, clip)
  await ui.choose(ui.file, srt())
  ui.ready(Infinity)
  let value = 0
  Object.defineProperty(ui.scrub, 'value', {
    get() { return value },
    set(v) { value = Math.max(0, Math.min(this.max, Number(v))) }
  })
  ui.player.currentTime = 25
  ui.player.ontimeupdate()
  assert.equal(value, 12000)
  ui.a.click()
  assert.equal(Number(ui.scrub.max), 34000)
  assert.equal(value, 25000)
  ui.player.currentTime = 45
  ui.player.onpause()
  assert.equal(value, 34000)
  ui.player.duration = 60
  ui.player.ondurationchange({ type: 'durationchange' })
  assert.equal(value, 45000)
  assert.equal(ui.clock.textContent, '00:00:45.000')
})

test('late duration opens the demo at the first sound exactly once across either metadata order', () => {
  for (const initial of [0, NaN, 20]) {
    const ui = studio()
    ui.ready(initial)
    ui.player.duration = 20
    ui.player.ondurationchange({ type: 'durationchange' })
    assert.equal(ui.player.currentTime, 2)
    assert.equal(ui.proof.textContent, '10s')
    ui.first.click()
    ui.middle.click()
    ui.original.checked = true
    ui.original.onchange()
    const first = ui.track.cues[0]
    ui.player.onloadedmetadata({ type: 'loadedmetadata' })
    assert.equal(ui.track.cues[0], first)
    assert.equal(ui.player.currentTime, 8)
    assert.ok(ui.original.checked)
  }
})

test('a file with duration before metadata builds the text track just once', async () => {
  const ui = studio()
  await ui.choose(ui.file, srt())
  await ui.choose(ui.media, clip)
  Object.assign(ui.player, { duration: 25, readyState: 1 })
  ui.player.ondurationchange({ type: 'durationchange' })
  assert.equal(ui.track.cues.length, 2)
  const first = ui.track.cues[0]
  ui.ready(25)
  assert.equal(ui.track.cues[0], first)
  assert.equal(ui.player.currentTime, 0)
})

test('the visible bell prompts belong only to the guide and never change exported text', async () => {
  const ui = studio()
  ui.ready()
  const prompts = () => ui.rows.children.map(row => row.children.slice(0, -1).join(''))
  assert.deepEqual(prompts(), [
    '01\u2003[One low chime] · Bell at 2s',
    '02\u2003[Two rising notes] · Bell at 8s',
    '03\u2003[Three bright bells] · Bell at 14s'
  ])
  const guided = prompts()
  assert.match(ui.status.textContent, /Export with one pin/)
  ui.first.click()
  ui.last.click()
  ui.middle.click()
  ui.cut.checked = true
  ui.cut.onchange()
  assert.deepEqual(prompts(), guided)
  for (const button of [ui.save, ui.balance]) {
    button.click()
    const file = await ui.downloads.pop().blob.text()
    assert.doesNotMatch(file, /Bell at/)
    assert.deepEqual(readSrt(file).cues.map(c => c.text), ['[One low chime]', '[Two rising notes]', '[Three bright bells]'])
  }
  await ui.choose(ui.file, srt())
  assert.deepEqual(prompts(), ['01\u2003First', '02\u2003Last'])
})

test('nearest resolves a tie in the preview while gap still knows every demo start is covered', () => {
  const ui = studio()
  ui.ready()
  ui.first.click()
  ui.last.click()
  ui.player.currentTime = 11
  ui.near.click()
  assert.equal(ui.rows.children[1].attributes['aria-pressed'], 'true', 'first of two equally near starts')
  ui.player.currentTime = 11.001
  ui.near.click()
  assert.equal(ui.rows.children[2].attributes['aria-pressed'], 'true')
  ui.original.checked = true
  ui.original.onchange()
  ui.near.click()
  assert.equal(ui.rows.children[1].attributes['aria-pressed'], 'true')
  ui.next.click()
  assert.equal(ui.next.textContent, 'All marked')
  assert.equal(ui.player.currentTime, 11.001)
  assert.equal(ui.downloads.length, 0)
})

// A file can be usable even without a playable clip. Exercise every control group in one session.
test('media refreshes and pin edits unlock only the controls that have usable inputs', async () => {
  const ui = studio()
  const controls = ['scrub', 'back', 'ahead', 'near', 'jump', 'a', 'b', 'undo', 'reset', 'save']
  const transport = controls.slice(0, 3)
  const timing = controls.slice(0, 7)
  const enabled = (...ids) => assert.deepEqual(controls.filter(id => !ui[id].disabled), ids)

  enabled()
  await ui.choose(ui.media, clip)
  ui.ready()
  enabled(...transport)
  await ui.choose(ui.file, srt())
  enabled(...timing)
  ui.a.click()
  enabled(...controls)

  ui.b.click() // An invalid second pin can still be undone.
  enabled(...timing, 'undo', 'reset')
  ui.undo.click()
  enabled(...controls)
  ui.player.error = new Error('decoder failed')
  ui.player.onerror({ type: 'error' })
  enabled('undo', 'reset', 'save')
  ui.reset.click()
  enabled('undo')
  ui.undo.click()
  enabled('undo', 'reset', 'save')

  await ui.choose(ui.media, clip)
  enabled()
  ui.ready()
  enabled(...timing)
})

test('the native player can disable cues between edits or just before loading another clip', async () => {
  const ui = studio()
  ui.ready()
  const list = ui.track.cues
  Object.defineProperty(ui.track, 'cues', {
    get() { return this.mode === 'disabled' ? null : list }
  })
  ui.track.mode = 'disabled'
  assert.equal(ui.track.cues, null)
  ui.first.click()
  assert.equal(ui.track.mode, 'showing')
  assert.deepEqual(ui.track.cues.map(c => c.startTime), [2, 9, 16])
  ui.track.mode = 'disabled'
  ui.last.click()
  assert.deepEqual(ui.track.cues.map(c => c.startTime), [2, 8, 14])
  ui.track.mode = 'disabled'
  await ui.choose(ui.media, clip)
  assert.equal(ui.player.leftOnLoad.at(-1), 0)
  ui.ready()
  assert.equal(ui.track.cues.length, 0)
  ui.track.mode = 'disabled'
  ui.demo.click()
  ui.ready()
  assert.deepEqual(ui.track.cues.map(c => c.startTime), [3, 10, 17])
})

test('media readiness belongs to the recording, even when form state is restored independently', () => {
  for (const [search, sound] of [['', 2], ['?four', 8]]) {
    const ui = studio(search)
    // A browser can restore a form control before it delivers metadata. Never infer a seek from the slider.
    ui.scrub.disabled = false
    ui.ready()
    assert.equal(ui.player.currentTime, sound)
    assert.equal(ui.track.cues.length, search ? 4 : 3)

    const originalCue = ui.track.cues[0]
    ui.player.currentTime = 12.375
    ui.scrub.disabled = true
    ui.player.ondurationchange({ type: 'durationchange' })
    assert.equal(ui.player.currentTime, 12.375)
    assert.equal(ui.track.cues[0], originalCue)
    assert.equal(ui.scrub.max, 20000)
  }
})

test('each edit starts with a fresh output and a failed replacement never exports old times', async () => {
  const ui = studio('?four')
  ui.ready()
  ui.original.checked = true
  ui.original.onchange()
  const before = ui.track.cues.map(cue => cue.startTime)
  assert.deepEqual(before, [2, 8, 9.42, 15])

  // Replacing B with the start of A makes the two-pin clock undefined.
  ui.rows.children[0].click()
  ui.b.click()
  assert.equal(ui.original.checked, false)
  assert.equal(ui.original.disabled, true)
  assert.equal(ui.save.disabled, true)
  assert.equal(ui.balance.disabled, true)
  ui.save.click()
  ui.balance.click()
  assert.equal(ui.downloads.length, 0)

  ui.undo.click()
  assert.equal(ui.save.disabled, false)
  ui.save.click()
  const exported = readSrt(await ui.downloads[0].blob.text())
  assert.deepEqual(exported.cues.map(cue => cue.start), [2000, 7538, 8849, 14000])
})

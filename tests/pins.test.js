// Pin identity, correction, undo and rapid input during delayed playback events.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { readSrt, stamp } = require('../sync')
const { studio, captions, clip, srt, spans } = require('./test_fixture')

test('a bad pair disables saving, retains the original preview and can be fixed in place', () => {
  const ui = studio()
  ui.ready()
  ui.a.click()
  ui.b.click()
  assert.equal(ui.save.disabled, true)
  assert.match(ui.status.textContent, /different start/i)
  assert.deepEqual(ui.track.cues.map(c => c.startTime), [3, 10, 17])
  ui.rows.children[2].click()
  ui.b.click()
  assert.match(ui.status.textContent, /later/i)
  ui.flash(2)
  ui.b.click()
  assert.equal(ui.save.disabled, false)
  assert.equal(ui.track.cues[1].startTime, 8)
})

test('B may come first, the other control offers A and the calculation is independent of click order', () => {
  const ui = studio()
  ui.ready()
  ui.flash(2)
  ui.b.click()
  assert.equal(ui.a.textContent, 'Set A')
  ui.flash(0)
  ui.a.click()
  assert.deepEqual(ui.track.cues.map(c => c.startTime), [2, 8, 14])
})

test('a manual pin during playback reads the paused time without triggering a second seek', () => {
  const ui = studio()
  ui.ready()
  ui.player.paused = false
  let seeks = 0
  Object.defineProperty(ui.player, 'currentTime', {
    get() { return this.paused ? 2.377 : 2.361 },
    set() { seeks++ }
  })
  ui.a.click()
  ui.player.onpause()
  assert.equal(seeks, 0)
  assert.equal(ui.player.paused, true)
  assert.equal(ui.clock.textContent, '00:00:02.377')
  assert.match(ui.a.textContent, /02\.377/)
  assert.equal(ui.track.cues[0].startTime, 2.377)
})

test('a single subtitle can be shifted and exported without suggesting a second pin', async () => {
  const ui = studio()
  await ui.choose(ui.file, srt(captions.split('\r\n\r\n')[0]))
  await ui.choose(ui.media, clip)
  ui.ready()
  ui.player.currentTime = 0
  ui.b.click()
  assert.doesNotMatch(ui.status.textContent, /second pin/i)
  assert.equal(ui.save.disabled, false)
  ui.save.click()
  assert.deepEqual(spans(readSrt(await ui.downloads[0].blob.text()).cues), [[0, 1000]])
})

test('the shift includes its direction and millisecond precision in either pin slot', async () => {
  const ui = studio()
  await ui.choose(ui.media, clip)
  await ui.choose(ui.file, srt())
  ui.ready()
  for (const key of ['a', 'b']) {
    for (const [t, shift] of [[3, '0'], [3.25, '+250'], [2.999, '-1']]) {
      ui.player.currentTime = t
      ui[key].click()
      assert.equal(ui.status.textContent, 'Shift ' + shift + ' ms')
      assert.equal(ui[key === 'a' ? 'b' : 'a'].textContent, key === 'a' ? 'Set B' : 'Set A')
      assert.equal(ui.track.cues[0].startTime, t)
    }
    ui.reset.click()
  }
})

test('pinning in reverse order gives the same scale and an invalid pair clears stale results', () => {
  const ui = studio()
  ui.ready()
  ui.flash(2)
  ui.a.click()
  assert.match(ui.status.textContent, /-3000 ms/)
  ui.flash(0)
  ui.b.click()
  assert.match(ui.status.textContent, /0\.857143×/)
  assert.equal(ui.track.cues[1].startTime + 's', '8s')
  ui.a.click()
  assert.match(ui.status.textContent, /different start/)
  assert.doesNotMatch(ui.status.textContent, /Time scale/)
  assert.equal(ui.track.cues[1].startTime + 's', '10s')
  assert.ok(ui.save.disabled)
  ui.undo.click()
  assert.equal(ui.track.cues[1].startTime + 's', '8s')
  assert.match(ui.status.textContent, /0\.857143×/)
})

test('undo restores valid timings after a bad pin, without moving the playhead or changing the selection', async () => {
  const ui = studio()
  ui.ready()
  assert.equal(ui.undo.disabled, true)
  ui.first.click()
  ui.last.click()
  ui.save.click()
  ui.a.click()
  assert.equal(ui.save.disabled, true)
  assert.match(ui.status.textContent, /different start/i)
  ui.middle.click()
  ui.undo.click()
  assert.equal(ui.check.textContent, 'Mark sound #2')
  assert.equal(ui.player.currentTime, 8)
  assert.equal(ui.status.className === 'error', false)
  assert.deepEqual(ui.track.cues.map(c => c.startTime), [2, 8, 14])
  ui.save.click()
  assert.equal(await ui.downloads[0].blob.text(), await ui.downloads[1].blob.text())
  ui.undo.click()
  assert.deepEqual(ui.track.cues.map(c => c.startTime), [2, 9, 16])
  assert.equal(ui.b.textContent, 'Set B')
  ui.undo.click()
  assert.equal(ui.undo.disabled, true)
  assert.equal(ui.save.disabled, true)
  assert.equal(ui.reset.disabled, true)
  assert.deepEqual(ui.track.cues.map(c => c.startTime), [3, 10, 17])
})

test('reset can be undone, and browsing, comparing and saving never consume an undo step', () => {
  const ui = studio()
  ui.ready()
  ui.last.click()
  ui.first.click()
  ui.reset.click()
  assert.equal(ui.save.disabled, true)
  assert.equal(ui.undo.disabled, false)
  assert.equal(ui.reset.disabled, true)
  ui.undo.click()
  assert.deepEqual(ui.track.cues.map(c => c.startTime), [2, 8, 14])
  ui.middle.click()
  ui.audition('Original')
  ui.near.click()
  ui.save.click()
  ui.undo.click()
  assert.equal(ui.tab('Original')?.attributes['aria-pressed'] === 'true', false)
  assert.equal(ui.a.textContent, 'Set A')
  assert.match(ui.b.textContent, /#3/)
  assert.deepEqual(ui.track.cues.map(c => c.startTime), [0, 7, 14])
  assert.equal(ui.player.currentTime, 8)
})

test('a manual adjustment to a pin can be undone from another page', async () => {
  const ui = studio()
  const raw = Array.from({ length: 123 }, (_, i) =>
    stamp(i * 1000) + ' --> ' + stamp(i * 1000 + 500) + '\nLine ' + (i + 1)).join('\n\n')
  await ui.choose(ui.file, srt(raw))
  await ui.choose(ui.media, clip)
  ui.ready(150)
  ui.a.click()
  ui.player.currentTime = 122
  ui.near.click()
  ui.b.click()
  ui.player.currentTime = 130
  ui.b.click()
  assert.equal(ui.track.cues.at(-1).startTime, 130)
  ui.page.value = '50'
  ui.page.onchange()
  ui.undo.click()
  assert.equal(Number(ui.page.value), 50)
  assert.equal(ui.check.textContent, 'Mark sound #51')
  assert.equal(ui.track.cues.at(-1).startTime, 122)
  assert.equal(ui.player.currentTime, 130)
})

test('repeated pin clicks keep one undo step without rebuilding the native preview', () => {
  const ui = studio()
  ui.ready()
  ui.first.click()
  const one = ui.track.cues[1]
  ui.first.click()
  ui.a.click()
  assert.equal(ui.track.cues[1], one)
  ui.last.click()
  const two = ui.track.cues[1]
  ui.middle.click()
  ui.last.click()
  ui.b.click()
  assert.equal(ui.track.cues[1], two)
  assert.equal(ui.player.currentTime, 14)
  assert.equal(ui.check.textContent, 'Pinned #3')
  ui.undo.click()
  assert.equal(ui.track.cues[1].startTime + 's', '9s')
  ui.undo.click()
  assert.ok(ui.undo.disabled)
  assert.ok(ui.save.disabled)
})

test('an unchanged pin preserves an explicit comparison and adds no undo step', async () => {
  const ui = studio()
  ui.ready()
  ui.first.click()
  ui.last.click()
  ui.audition('Original')
  ui.first.click()
  assert.ok(ui.tab('Original')?.attributes['aria-pressed'] === 'true')
  assert.equal(ui.track.cues[1].startTime + 's', '10s')
  assert.ok(ui.tab('Pinned') && !ui.save.disabled)
  ui.save.click()
  const exported = readSrt(await ui.downloads[0].blob.text())
  assert.equal(exported.cues[1].start, 8000)
  ui.undo.click()
  assert.equal(ui.track.cues[1].startTime + 's', '9s')
  assert.equal(ui.tab('Original')?.attributes['aria-pressed'] === 'true', false)
  assert.equal(ui.b.textContent, 'Set B')
})

test('pin identity includes both the chosen line and the exact playhead millisecond', () => {
  const ui = studio()
  ui.ready()
  ui.player.currentTime = 10
  ui.a.click()
  ui.rows.children[1].click()
  ui.a.click()
  assert.equal(ui.track.cues[1].startTime + 's', '10s')
  ui.player.currentTime = 10.001
  ui.a.click()
  assert.equal(ui.track.cues[1].startTime + 's', '10.001s')
  ui.undo.click()
  assert.equal(ui.track.cues[1].startTime + 's', '10s')
  ui.undo.click()
  assert.equal(ui.track.cues[1].startTime + 's', '17s')
  assert.equal(ui.player.currentTime, 10.001)
})

test('refresh cannot restore a previous scroll offset between press and release', () => {
  const ui = studio()
  assert.equal(ui.history.scrollRestoration, 'manual')
  assert.equal(ui.steps.hidden, true)
  ui.ready(0)
  assert.equal(ui.steps.hidden, true)
  ui.player.duration = 20
  ui.player.ondurationchange({ type: 'durationchange' })
  assert.equal(ui.steps.hidden, false)
  assert.equal(ui.history.scrollRestoration, 'manual')
})

test('back-to-back demo commands commit both pins even before any seek has finished', async () => {
  const ui = studio()
  ui.ready()
  ui.player.seeking = true
  ui.first.click()
  ui.last.click()
  ui.middle.click()
  assert.equal(ui.player.currentTime, 8)
  assert.equal(ui.check.textContent, 'Mark sound #2')
  assert.equal(ui.track.cues[1].startTime + 's', '8s')
  assert.equal(ui.a.textContent, 'Replace A #1 · 00:00:02.000')
  assert.equal(ui.b.textContent, 'Replace B #3 · 00:00:14.000')
  assert.match(ui.status.textContent, /0\.857143×/)
  ui.save.click()
  const file = readSrt(await ui.downloads[0].blob.text())
  assert.deepEqual(spans(file.cues), [[2000, 3800], [8000, 9800], [14000, 15800]])
  ui.player.seeking = false
  ui.player.onseeked()
  ui.undo.click()
  assert.equal(ui.track.cues[1].startTime + 's', '9s')
  ui.undo.click()
  assert.ok(ui.undo.disabled)
  assert.equal(ui.track.cues[1].startTime + 's', '10s')
})

test('media callbacks between rapid actions cannot replace a pin or add phantom edits', () => {
  const ui = studio()
  const media = ['timeupdate', 'seeked', 'pause', 'durationchange', 'loadedmetadata']
  for (const a of media) for (const b of media) {
    ui.demo.click()
    ui.ready()
    ui.first.click()
    ui.player['on' + a]({ type: a })
    ui.last.click()
    ui.player['on' + b]({ type: b })
    ui.middle.click()
    assert.equal(ui.track.cues[1].startTime + 's', '8s', a + ', ' + b)
    assert.equal(ui.track.cues[1].startTime, 8)
    ui.undo.click()
    assert.equal(ui.track.cues[1].startTime + 's', '9s')
    ui.undo.click()
    assert.ok(ui.undo.disabled)
  }
})

test('checking the middle cue with one pin never invents the missing pin', () => {
  const ui = studio()
  ui.ready()
  for (const key of ['first', 'last']) {
    ui[key].click()
    ui.middle.click()
    ui.middle.click()
    const first = key === 'first'
    assert.equal(ui.player.currentTime, 8)
    assert.equal(ui.track.cues[1].startTime + 's', first ? '9s' : '7s')
    assert.equal(first ? ui.b.textContent : ui.a.textContent, first ? 'Set B' : 'Set A')
    ui.undo.click()
    assert.ok(ui.undo.disabled)
  }
})

test('the clock and native playhead report every fast seek before playback events arrive', () => {
  const ui = studio()
  ui.ready()
  const inputs = [
    ['first', 2000], ['last', 14000], ['middle', 8000], ['back', 7900],
    ['jump', 8000], ['ahead', 8100], ['last', 14000], ['first', 2000]
  ]
  for (const [action, target] of inputs) {
    ui[action].click()
    const expected = stamp(target).replace(',', '.')
    assert.equal(ui.clock.textContent, expected, action)
    assert.equal(ui.player.currentTime, target / 1000)
  }
  ui.player.currentTime = 2.007
  ui.player.onseeked()
  assert.equal(ui.clock.textContent, '00:00:02.007')
  assert.equal(ui.player.currentTime, 2.007)
  assert.equal(ui.track.cues[1].startTime + 's', '8s')
})

test('rapid combinations of repeat pins and checks match an independent two-slot history', () => {
  const ui = studio()
  ui.ready()
  const history = [0]
  const middle = ['10s', '9s', '7s', '8s']
  const pool = ['first', 'last', 'middle', 'first', 'last', 'undo', 'reset', 'middle', 'undo']
  let seed = 971
  for (let i = 0; i < 1000; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    const action = pool[seed % pool.length]
    ui[action].click()
    const prior = history.at(-1)
    if (action === 'undo' && history.length > 1) history.pop()
    if (action === 'reset' && prior) history.push(0)
    if (action === 'first' && !(prior & 1)) history.push(prior | 1)
    if (action === 'last' && !(prior & 2)) history.push(prior | 2)
    const expected = history.at(-1)
    assert.equal(ui.track.cues[1].startTime + 's', middle[expected], 'step ' + i + ', ' + action)
    assert.equal(ui.a.textContent, expected & 1 ? 'Replace A #1 · 00:00:02.000' : 'Set A')
    assert.equal(ui.b.textContent, expected & 2 ? 'Replace B #3 · 00:00:14.000' : 'Set B')
    assert.equal(ui.save.disabled, !expected)
    assert.equal(ui.undo.disabled, history.length === 1)
  }
})

test('alternating manual and preset pins in either order produces identical bytes with two undo steps', async () => {
  const files = []
  for (const order of [['first', 'last'], ['last', 'first']]) {
    const ui = studio()
    ui.ready()
    for (const action of order) {
      const slot = action === 'first' ? 'a' : 'b'
      ui.flash(slot === 'a' ? 0 : 2)
      ui[slot].click()
      ui[action].click()
      ui[slot].click()
    }
    ui.middle.click()
    assert.equal(ui.clock.textContent, '00:00:08.000')
    ui.save.click()
    files.push(await ui.downloads[0].blob.text())
    ui.undo.click()
    assert.equal(ui.track.cues[1].startTime + 's', order[0] === 'first' ? '9s' : '7s')
    ui.undo.click()
    assert.ok(ui.undo.disabled)
    assert.equal(ui.track.cues[1].startTime + 's', '10s')
    assert.equal(ui.player.currentTime, 8)
  }
  assert.equal(files[0], files[1])
  assert.deepEqual(spans(readSrt(files[0]).cues), [[2000, 3800], [8000, 9800], [14000, 15800]])
})

test('a rapid seek followed by a manual pin uses the current video time', async () => {
  const ui = studio()
  await ui.choose(ui.file, srt())
  await ui.choose(ui.media, clip)
  ui.ready()
  ui.player.currentTime = 2.25
  ui.player.onseeked({ type: 'seeked' })
  ui.a.click()
  ui.rows.children[1].click()
  ui.player.currentTime = 8.25
  ui.player.onseeked({ type: 'seeked' })
  ui.b.click()
  ui.b.click()
  assert.equal(ui.clock.textContent, '00:00:08.250')
  assert.deepEqual(ui.track.cues.map(c => c.startTime), [2.25, 8.25])
  ui.undo.click()
  assert.equal(ui.b.textContent, 'Set B')
  assert.deepEqual(ui.track.cues.map(c => c.startTime), [2.25, 9.25])
})

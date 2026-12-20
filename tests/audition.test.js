// Check the four live tracks through the same editor used by individual file imports.
// The browser suite separately checks the media timeline and rendered WebVTT cues.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { readSrt, stamp } = require('../sync')
const { studio, srt, clip, spans } = require('./test_fixture')

const sounds = [2000, 8000, 8420, 14000]
const modes = [
  ['Original', [2000, 8000, 9420, 15000]],
  ['Pinned', [2000, 7538, 8849, 14000], 'save', 'synced', 462],
  ['Shift', [2016, 7554, 8865, 14016], 'balance', 'balanced', 446],
  ['Best fit', [2404, 7596, 8824, 13652], 'refit', 'refit', 404]
]

function exercise() {
  const ui = studio('?four')
  ui.ready()
  return ui
}

function active(ui) {
  return ui.mix.children.filter(b => b.attributes['aria-pressed'] === 'true').map(b => b.textContent)
}

function liveTimes(ui) {
  return ui.track.cues.map(c => [Math.round(1000 * c.startTime), Math.round(1000 * c.endTime)])
}

function commit(ui, i, t, key) {
  ui.rows.children[i].click()
  ui.player.currentTime = t / 1000
  ui.player.ontimeupdate()
  ui[key].click()
}

async function download(ui, key) {
  const n = ui.downloads.length
  ui[key].click()
  assert.equal(ui.downloads.length, n + 1)
  const file = ui.downloads[n]
  return [file.name, await file.blob.text()]
}

for (const [name, starts, key, suffix, loss] of modes) {
  test(name + ' shows the right start, signed offset and replay origin at every observation', () => {
    const ui = exercise()
    ui.audition(name)
    assert.deepEqual(active(ui), [loss ? name + ' · ' + loss + ' ms' : name])
    assert.deepEqual(liveTimes(ui).map(pair => pair[0]), starts)
    for (let i = 0; i < sounds.length; i++) {
      ui.rows.children[i].click()
      const diff = starts[i] - sounds[i]
      const offset = diff ? Math.abs(diff) + (diff < 0 ? ' ms early' : ' ms late') : 'On time'
      const heard = stamp(sounds[i]).replace(',', '.')
      assert.equal(ui.replay.textContent, `Replay #${i + 1} · ${heard} · ${offset}`)
      const row = ui.rows.children[i].lastChild.textContent
      assert.ok(row.includes(stamp(starts[i]).replace(',', '.')))
      if (i === 0 || i === 3) {
        const pin = i === 0 ? 'Pin A' : 'Pin B'
        assert.equal(row.split(' · ').slice(1).join(' · '), diff ? pin + ' · ' + offset : pin)
      } else {
        assert.ok(row.endsWith(' · ' + offset), name + ' cue #' + (i + 1))
      }
      ui.replay.click()
      assert.equal(ui.player.paused, false)
      assert.equal(ui.player.currentTime * 1000, sounds[i] - 1000)
    }
  })

  test(name + ' drives Go to cue, nearest cue and prediction locks', () => {
    const ui = exercise()
    ui.audition(name)
    for (let i = 0; i < 4; i++) {
      ui.rows.children[i].click()
      ui.jump.click()
      assert.equal(Math.round(ui.player.currentTime * 1000), starts[i])
      assert.ok(ui.player.paused && ui.a.disabled && ui.b.disabled && ui.check.disabled)
      ui.rows.children[(i + 2) % 4].click()
      ui.near.click()
      assert.equal(ui.rows.children[i].attributes['aria-pressed'], 'true')
      assert.ok(ui.check.disabled)
      ui.ahead.click()
      assert.equal(ui.a.disabled, false)
    }
  })

  if (key) test(name + ' matches its real download at both ends, with pinned export stable', async () => {
    const ui = exercise()
    const before = await download(ui, 'save')
    ui.audition(name)
    const [filename, text] = await download(ui, key)
    assert.equal(filename, 'one-bad-mark.' + suffix + '.srt')
    const cues = readSrt(text).cues
    assert.deepEqual(spans(cues), liveTimes(ui))
    assert.deepEqual(cues.map(c => c.text), ui.track.cues.map(c => c.text))
    assert.deepEqual(await download(ui, 'save'), before)
    assert.deepEqual(active(ui), [name + ' · ' + loss + ' ms'])
  })
}

test('switching does not seek, pause, reload, mutate the saved pins or add to history', async () => {
  const ui = exercise()
  const file = await download(ui, 'save')
  const media = ui.player.src
  const loads = ui.player.leftOnLoad.length
  ui.player.currentTime = 7.811
  await ui.player.play()
  for (let n = 0; n < 100; n++) ui.audition(modes[n % 4][0])
  assert.equal(ui.player.currentTime, 7.811)
  assert.equal(ui.player.src, media)
  assert.equal(ui.player.leftOnLoad.length, loads)
  assert.equal(ui.player.paused, false)
  assert.deepEqual(await download(ui, 'save'), file)
  ui.undo.click()
  assert.ok(ui.save.disabled && ui.undo.disabled)
  assert.deepEqual(active(ui), ['Original'])
  assert.deepEqual(liveTimes(ui).map(p => p[0]), modes[0][1])
})

test('revisiting a plan uses the same native cue objects without duplicating captions', () => {
  const ui = exercise()
  const before = ui.track.cues.slice()
  ui.audition('Best fit')
  const other = ui.track.cues.slice()
  ui.audition('Original')
  ui.audition('Pinned')
  assert.equal(ui.track.cues.length, 4)
  before.forEach((cue, i) => assert.equal(cue, ui.track.cues[i]))
  ui.audition('Best fit')
  other.forEach((cue, i) => assert.equal(cue, ui.track.cues[i]))
})

test('prediction lock survives all switches, selection, and an unrelated seek notification', () => {
  const ui = exercise()
  ui.jump.click()
  const time = ui.player.currentTime
  for (const [mode] of modes) {
    ui.audition(mode)
    ui.player.onseeked({ type: 'seeked' })
    assert.equal(ui.player.currentTime, time)
    assert.ok(ui.a.disabled && ui.b.disabled && ui.check.disabled)
  }
  ui.ahead.onclick({ shiftKey: true, currentTarget: ui.ahead })
  assert.equal(ui.check.disabled, false)
  assert.equal(Math.round(ui.player.currentTime * 1000), 7548)
})

test('a changed SRT or a lost pin never leaves an old best fit available', () => {
  const ui = exercise()
  ui.audition('Best fit')
  ui.variant.checked = true
  ui.variant.onchange()
  assert.equal(ui.tab('Best fit'), undefined)
  assert.ok(ui.refit.disabled)
  assert.ok(active(ui)[0].startsWith('Pinned'))
  assert.deepEqual(liveTimes(ui).map(p => p[0]), [2000, 8000, 9420, 14000])
  ui.undo.click()
  assert.ok(!ui.tab('Pinned') && !ui.tab('Shift'))
  assert.deepEqual(active(ui), ['Original'])
})

test('a skipped mark can still be replayed for inspection while absent from the fit', () => {
  const ui = exercise()
  ui.audition('Shift')
  ui.skip.checked = true
  ui.skip.onchange()
  assert.equal(ui.tab('Best fit'), undefined)
  assert.ok(ui.refit.hidden && ui.refit.disabled)
  assert.ok(ui.replay.textContent.includes('08.000'))
  ui.replay.click()
  assert.equal(ui.player.currentTime, 7)
  ui.skip.checked = false
  ui.skip.onchange()
  assert.deepEqual(active(ui), ['Pinned · 462 ms'])
  ui.audition('Best fit')
  assert.equal(ui.track.cues[1].startTime, 7.596)
})

test('the same choice of plans works with a personal video and imported, out-of-order SRT', async () => {
  const order = [3, 1, 0, 2]
  const source = order.map(i => {
    const start = modes[0][1][i]
    return [i + 10, stamp(start) + ' --> ' + stamp(start + 420), 'Line ' + i].join('\r\n')
  }).join('\r\n\r\n')
  const ui = studio()
  await ui.choose(ui.file, srt(source))
  await ui.choose(ui.media, clip)
  ui.ready()
  for (const [i, action] of ['b', 'check', 'a', 'check'].entries()) commit(ui, i, sounds[order[i]], action)
  assert.ok(ui.wouldWarn())
  for (const [name, starts, key] of modes) {
    ui.audition(name)
    const times = liveTimes(ui)
    assert.deepEqual(times.map(p => p[0]), order.map(i => starts[i]))
    if (key) assert.deepEqual(spans(readSrt((await download(ui, key))[1]).cues), times)
    assert.ok(ui.wouldWarn())
  }
})

test('when a sound is at zero the replay begins at zero and never at a negative time', async () => {
  const ui = studio()
  await ui.choose(ui.file, srt('00:00:00,100 --> 00:00:00,500\nStart'))
  await ui.choose(ui.media, clip)
  ui.ready()
  commit(ui, 0, 0, 'a')
  ui.player.currentTime = 1
  ui.replay.click()
  assert.equal(ui.player.currentTime, 0)
  assert.equal(ui.player.paused, false)
})

test('a single correction offers no redundant Shift or Best fit', () => {
  const ui = studio()
  ui.ready()
  assert.deepEqual(active(ui), ['Original'])
  ui.first.click()
  assert.ok(ui.tab('Pinned') && !ui.tab('Shift') && !ui.tab('Best fit'))
  ui.last.click()
  assert.deepEqual(active(ui), ['Pinned'])
  assert.equal(ui.mix.children.length, 2)
  ui.cut.checked = true
  ui.cut.onchange()
  assert.equal(ui.mix.children.length, 3)
  assert.ok(ui.tab('Shift') && !ui.tab('Best fit'))
})

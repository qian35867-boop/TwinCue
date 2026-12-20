// Exercise ordinary video/SRT inputs. No demo controls and no audio analysis in the app.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { stamp, readSrt } = require('../sync')
const { studio, clip, srt, spans } = require('./test_fixture')

const tram = [1000, 3000, 5000, 8000, 12500, 17000]
const sounds = [2200, 4600, 6200, 7800, 11400, 15000]

function track(starts) {
  return starts.map((t, i) => [i + 1, stamp(t) + ' --> ' + stamp(t + 1400), 'Sound ' + (i + 1)].join('\n')).join('\n\n')
}

async function open(starts = tram) {
  const ui = studio()
  await ui.choose(ui.file, srt(track(starts)))
  assert.ok(ui.near.disabled)
  await ui.choose(ui.media, clip)
  ui.ready(Math.max(...starts, ...sounds) / 1000 + 3)
  return ui
}

function act(ui, number, action, time = sounds[number - 1]) {
  const index = number - 1
  ui.page.value = String(index - index % 50)
  ui.page.onchange()
  ui.rows.children[index % 50].click()
  ui.player.currentTime = time / 1000
  ui.player.ontimeupdate()
  assert.ok(!ui[action].disabled, action + ' on cue ' + number)
  ui[action].click()
}

function pair(ui) {
  act(ui, 1, 'a')
  act(ui, 6, 'b')
  assert.match(ui.a.textContent, /Replace A.*#1.*02\.200/)
  assert.match(ui.b.textContent, /Replace B.*#6.*15\.000/)
  assert.match(ui.check.textContent, /Pinned #6/)
}
// Finding a row must never seek, record, change a pin, dismiss a warning or rewrite a caption.
function nearest(ui, number) {
  const state = () => [
    ui.player.currentTime, ui.player.paused, ui.a.textContent, ui.b.textContent,
    ui.reading.textContent, ui.undo.disabled, ui.save.disabled, ui.status.textContent,
    ui.mix.children.map(b => [b.textContent, b.attributes['aria-pressed']])
  ]
  const before = state()
  const firstCue = ui.track.cues[0]
  assert.equal(ui.near.disabled, false)
  ui.near.click()
  assert.deepEqual(state(), before)
  assert.equal(ui.track.cues[0], firstCue)
  const row = ui.rows.children[(number - 1) % 50]
  assert.equal(row.attributes['aria-pressed'], 'true')
  assert.equal(row.scrolled, 'nearest')
  assert.equal(Number(ui.page.value), Math.floor((number - 1) / 50) * 50)
  assert.match(row.children[0], new RegExp('^0*' + number + '\\s'))
}

async function exportText(ui) {
  ui.save.click()
  return ui.downloads.at(-1).blob.text()
}

test('one observation can guide review before the first pin', async () => {
  const ui = await open()
  act(ui, 2, 'check', 3100)
  nearest(ui, 2)
  assert.match(ui.replay.textContent, /03.100 · 100 ms early/)
  ui.replay.click()
  assert.equal(ui.player.currentTime, 2.1)
  assert.ok(ui.save.disabled && ui.undo.disabled)
})

test('two clean checks can miss a local timing error, and the next clean check cannot hide it', async () => {
  const ui = await open()
  pair(ui)
  const baseline = await exportText(ui)
  assert.deepEqual(spans(readSrt(baseline).cues), [
    [2200, 3320], [3800, 4920], [5400, 6520], [7800, 8920], [11400, 12520], [15000, 16120]
  ])
  for (const n of [4, 5, 3, 2]) {
    act(ui, n, 'check')
    assert.ok(ui.replay.textContent.endsWith(n > 3 ? 'On time' : '800 ms early'))
    assert.equal(await exportText(ui), baseline)
  }
  act(ui, 4, 'check')
  assert.match(ui.reading.textContent, /Worst #2 · 800 ms early/)
  assert.equal(await exportText(ui), baseline)
  ui.undo.click()
  assert.equal(ui.b.textContent, 'Set B')
  assert.match(ui.reading.textContent, /Worst #5 · 2300 ms late/)
  ui.undo.click()
  assert.ok(ui.undo.disabled)
  assert.match(ui.reading.textContent, /Worst #2 · 1600 ms early/)
  assert.doesNotMatch(ui.reading.textContent, /→/)
})

test('moving a pin updates the worst sample, excludes its own start and survives undo and reset', async () => {
  const ui = await open()
  pair(ui)
  act(ui, 4, 'check')
  act(ui, 2, 'check')
  act(ui, 5, 'check')
  const fit = ui.reading.textContent
  assert.match(fit, /Worst #2 · 800 ms early/)
  act(ui, 2, 'a')
  assert.match(ui.rows.children[1].lastChild.textContent, /Pin A/)
  assert.doesNotMatch(ui.reading.textContent, /#2\b/)
  assert.ok(ui.check.disabled)
  ui.undo.click()
  assert.equal(ui.reading.textContent, fit)
  ui.reset.click()
  assert.match(ui.reading.textContent, /Worst #2 · 1600 ms early/)
  assert.doesNotMatch(ui.reading.textContent, /→/)
  ui.undo.click()
  assert.equal(ui.reading.textContent, fit)
})

test('rechecking updates a single observation, including a second subtitle at the very same start', async () => {
  const ui = await open([1000, 3000, 3000, 8000, 12500, 17000])
  pair(ui)
  act(ui, 2, 'check', 4400)
  act(ui, 4, 'check')
  assert.match(ui.reading.textContent, /Worst #2 · 600 ms early/)
  act(ui, 2, 'check', 4500)
  assert.match(ui.reading.textContent, /Worst #2 · 700 ms early/)
  act(ui, 3, 'check', 3800)
  assert.match(ui.reading.textContent, /On time/)
  assert.match(ui.replay.textContent, /#3.*03\.800/)
  assert.doesNotMatch(ui.reading.textContent, /#2|700 ms early/)
  act(ui, 5, 'check')
})
test('nearest follows original, pinned, shifted and refitted timing independently', () => {
  const ui = studio('?four')
  ui.ready()
  for (const [mode, edge] of [['Original', 8.71], ['Pinned', 8.1935], ['Shift', 8.2095], ['Best fit', 8.21]]) {
    ui.audition(mode)
    ui.player.currentTime = edge - 0.001
    nearest(ui, 2)
    ui.player.currentTime = edge + 0.001
    nearest(ui, 3)
  }
})

test('sparse and tied starts prefer the earliest file entry, including across a page boundary', async () => {
  const starts = Array.from({ length: 110 }, (_, i) => 5000 + i * 200)
  starts[50] = 2000
  starts[49] = 1000
  starts[99] = 1000
  const ui = await open(starts)
  for (const [time, index] of [[1, 50], [1.5, 50], [1.501, 51], [4, 1]]) {
    ui.player.currentTime = time
    nearest(ui, index)
  }
})

test('browsing through an invalid fit and a failed import leaves the warning intact', async () => {
  const ui = await open()
  act(ui, 1, 'a', 3000)
  act(ui, 2, 'b', 2500)
  assert.match(ui.status.textContent, /later/)
  nearest(ui, 2)
  await ui.choose(ui.file, srt('broken'))
  assert.match(ui.status.textContent, /unchanged/)
  nearest(ui, 2)
})

test('nearest cannot turn a predicted time into independent evidence', async () => {
  const ui = await open()
  pair(ui)
  ui.rows.children[2].click()
  ui.jump.click()
  const before = ui.reading.textContent
  nearest(ui, 3)
  assert.ok(ui.check.disabled)
  ui.check.click()
  assert.equal(ui.reading.textContent, before)
})

test('a successful replacement clears marks and a media error disables replay', async () => {
  const ui = await open()
  pair(ui)
  act(ui, 2, 'check')
  ui.player.error = { code: 4 }
  ui.player.onerror()
  assert.ok(ui.near.disabled && ui.replay.disabled)
  assert.match(ui.reading.textContent, /800 ms early/)
  await ui.choose(ui.media, clip)
  ui.ready()
  assert.equal(ui.replay.hidden, true)
  assert.equal(ui.save.disabled, true)
  assert.equal(ui.undo.disabled, true)
  assert.equal(ui.near.disabled, false)
})

test('a player that rounds a seek to a frame cannot unlock the jump guard by itself', async () => {
  const ui = await open()
  pair(ui)
  act(ui, 3, 'check')
  const prior = ui.reading.textContent
  ui.jump.click()
  for (const ms of [5399, 5401, 5417, 5433]) {
    ui.player.currentTime = ms / 1000
    ui.player.onseeked({ type: 'seeked' })
    ui.player.ontimeupdate()
    ui.player.onpause()
    ui.player.onplaying() // a stale notification while still paused
    assert.ok(ui.check.disabled)
    ui.check.click()
    assert.equal(ui.reading.textContent, prior)
  }
  ui.player.currentTime = 6.2
  ui.player.onseeked({ type: 'seeked' })
  assert.equal(ui.check.disabled, false)
  ui.jump.click()
  ui.player.paused = false
  ui.player.onplaying()
  ui.player.currentTime = 6.2
  ui.player.ontimeupdate()
  assert.equal(ui.check.disabled, false)
  ui.check.click()
  assert.equal(ui.reading.textContent, prior)
})

test('the six-bell exercise is ordinary SRT data, with one miss after two clean checks', async () => {
  const { readFileSync } = require('node:fs')
  const { join } = require('node:path')
  const input = readFileSync(join(__dirname, '..', 'docs', 'six-bells.srt'), 'utf8')
  const ui = studio()
  await ui.choose(ui.media, clip)
  ui.ready(20)
  await ui.choose(ui.file, new File([input], 'six-bells.srt'))
  assert.ok(ui.steps.hidden)
  assert.doesNotMatch(ui.reading.textContent, /08\.000/)
  act(ui, 1, 'a', 2000)
  act(ui, 4, 'b', 14000)
  const baseline = await exportText(ui)
  for (const [number, ms] of [[2, 8000], [6, 14840], [3, 8420], [5, 14420]]) {
    act(ui, number, 'check', ms)
    if (number === 6) assert.match(ui.reading.textContent, /On time/)
    if (number === 3) assert.match(ui.reading.textContent, /400 ms late/)
  }
  assert.match(ui.reading.textContent, /Worst #3 · 400 ms late/)
  assert.equal(await exportText(ui), baseline)
  assert.deepEqual(spans(readSrt(baseline).cues), [
    [2000, 2360], [8000, 8360], [8820, 9180], [14000, 14360], [14420, 14780], [14840, 15200]
  ])
})

test('at the 12,000 cue limit navigation samples all pages, including both ends', async () => {
  const starts = Array.from({ length: 12000 }, (_, i) => i * 1000)
  const ui = await open(starts)
  for (const n of [0, 999, 11999, 49, 50, 7843]) {
    ui.player.currentTime = n + 0.5
    nearest(ui, n + 1)
  }
})

test('out-of-order cues and duplicates agree with a separately sorted distance list', async () => {
  let seed = 341
  function sample() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed % 900
  }
  const starts = Array.from({ length: 140 }, () => sample() * 100)
  const ui = await open(starts)
  for (let n = 0; n < 180; n++) {
    const ms = sample() * 100 + (n % 2 ? 50 : 0)
    const sorted = starts.map((s, i) => ({ i, d: Math.abs(ms - s) }))
    sorted.sort((a, b) => a.d - b.d || a.i - b.i)
    ui.player.currentTime = ms / 1000
    nearest(ui, sorted[0].i + 1)
  }
})

test('a seek must move at least one millisecond to release a predicted time at either edge', async () => {
  const ui = await open([0, 8000, 25000])
  ui.ready(20.0004)
  for (const [index, outside, inside] of [[0, 'back', 'ahead'], [2, 'ahead', 'back']]) {
    ui.rows.children[index].click()
    ui.jump.click()
    const edge = index === 0 ? 0 : 20000
    const reading = ui.reading.textContent
    for (const shiftKey of [false, true]) {
      ui[outside].onclick({ currentTarget: ui[outside], shiftKey })
      assert.equal(Math.round(ui.player.currentTime * 1000), edge)
      ui.player.onseeked()
      assert.equal(ui.check.disabled, true)
      ui.player.onseeked({ type: 'seeked' })
      ui.check.click()
      assert.equal(ui.reading.textContent, reading)
      assert.equal(ui.check.disabled, true)
    }
    ui[inside].onclick({ currentTarget: ui[inside], shiftKey: true })
    assert.equal(Math.abs(Math.round(ui.player.currentTime * 1000) - edge), 10)
    assert.equal(ui.check.disabled, false)
  }
})

test('an unmoved native seek stays locked, but a known bell can be revisited at the same time', () => {
  const ui = studio()
  ui.ready()
  ui.first.click()
  ui.last.click()
  ui.rows.children[1].click()
  ui.jump.click()
  assert.equal(ui.player.currentTime, 8)
  ui.player.onseeked({ type: 'seeked' })
  assert.equal(ui.check.disabled, true)
  ui.middle.click()
  assert.equal(ui.player.currentTime, 8)
  assert.equal(ui.check.disabled, false)
  assert.match(ui.reading.textContent, /On time/)
})

test('rechecking a saved sound at the current millisecond unlocks without changing any marks', async () => {
  // Cue 5 is an unmarked extra subtitle at the saved sound of cue 3.
  const ui = await open([2000, 8000, 9420, 14000, 8420])
  act(ui, 1, 'a', 2000)
  act(ui, 4, 'b', 14000)
  act(ui, 2, 'check', 8000)
  act(ui, 3, 'check', 8420)
  ui.rows.children[4].click()
  ui.jump.click()
  assert.equal(ui.player.currentTime, 8.42)
  assert.equal(ui.check.disabled, true)
  const reading = ui.reading.textContent
  ui.listen.click()
  assert.equal(ui.player.currentTime, 8.42)
  assert.equal(ui.check.disabled, false)
  assert.equal(ui.reading.textContent, reading)
})

// The label is part of the timing display. It is never written into the user's subtitle text.
function labels(ui) {
  return ui.rows.children.map(row => row.lastChild.textContent.split(' · ')[1] || '')
}

test('the four visible row labels explain what is a pin, a check or an exclusion', async () => {
  for (const mode of ['?four', '?pin']) {
    const ui = studio(mode)
    ui.ready()
    const third = mode === '?four' ? '429 ms late' : '494 ms early'
    const all = ['Pin A', '462 ms early', third, 'Pin B']
    assert.deepEqual(labels(ui), all)
    ui.save.click()
    const before = await ui.downloads.at(-1).blob.text()
    ui.rows.children[2].click()
    ui.skip.checked = true
    ui.skip.onchange()
    assert.deepEqual(labels(ui), ['Pin A', '462 ms early', 'Excluded', 'Pin B'])
    ui.save.click()
    assert.equal(await ui.downloads.at(-1).blob.text(), before)
    ui.skip.checked = false
    ui.skip.onchange()
    assert.deepEqual(labels(ui), all)
    ui.reset.click()
    assert.deepEqual(labels(ui), ['', 'On time', mode === '?four' ? '1000 ms late' : 'On time', ''])
    ui.undo.click()
    assert.deepEqual(labels(ui), all)
  }
})

test('a pinned time covers all simultaneous starts, then undo reveals only the actual observation', async () => {
  const ui = await open([1000, 1000, 3500])
  act(ui, 1, 'check', 1250)
  assert.deepEqual(labels(ui), ['250 ms early', '', ''])
  for (const excluded of [false, true]) {
    ui.skip.checked = excluded
    ui.skip.onchange()
    act(ui, 2, 'b', 1200)
    assert.deepEqual(labels(ui), ['Pin B', 'Pin B', ''])
    assert.equal(ui.skip.disabled, true)
    assert.doesNotMatch(ui.reading.textContent, /check at/)
    ui.undo.click()
    assert.deepEqual(labels(ui), [excluded ? 'Excluded' : '250 ms early', '', ''])
    ui.rows.children[0].click()
    assert.equal(ui.skip.checked, excluded)
  }
  act(ui, 2, 'check', 1300)
  assert.deepEqual(labels(ui), ['', '300 ms early', ''])
})

test('page recycling never lends a check label to another cue', async () => {
  const ui = await open(Array.from({ length: 101 }, (_, i) => i * 1000))
  act(ui, 1, 'check', 200)
  act(ui, 51, 'a', 50100)
  assert.equal(labels(ui)[0], 'Pin A')
  assert.equal(labels(ui).filter(Boolean).length, 1)
  ui.page.value = '100'
  ui.page.onchange()
  assert.deepEqual(labels(ui), [''])
  ui.page.value = '0'
  ui.page.onchange()
  assert.equal(labels(ui)[0], '100 ms early')
  await ui.choose(ui.file, srt())
  assert.deepEqual(labels(ui), ['', ''])
})

test('row errors follow the active preview while pins stay labeled', () => {
  const ui = studio('?four')
  ui.ready()
  const initial = ['Pin A', '462 ms early', '429 ms late', 'Pin B']
  ui.audition('Original')
  ui.rows.children[2].click() // Rebuild the visible labels while previewing original times.
  assert.deepEqual(labels(ui), ['Pin A', 'On time', '1000 ms late', 'Pin B'])
  ui.variant.checked = true
  ui.variant.onchange()
  assert.deepEqual(labels(ui), ['Pin A', 'On time', '1000 ms late', 'Pin B'])
  assert.match(ui.reading.textContent, /1000 ms late/)
  ui.skip.checked = true
  ui.skip.onchange()
  assert.deepEqual(labels(ui), ['Pin A', 'On time', 'Excluded', 'Pin B'])
  ui.variant.checked = false
  ui.variant.onchange()
  assert.deepEqual(labels(ui), ['Pin A', '462 ms early', 'Excluded', 'Pin B'])
  ui.skip.checked = false
  ui.skip.onchange()
  assert.deepEqual(labels(ui), initial)
})

test('an invalid fit shows raw errors, and an adjusted start of zero is still a valid time', async () => {
  const ui = await open([1000, 2000, 3000, 4000])
  act(ui, 1, 'check', 1)
  act(ui, 2, 'a', 1000)
  assert.equal(labels(ui)[0], '1 ms early')
  assert.match(ui.rows.children[0].lastChild.textContent, /→ 00:00:00\.000/)
  act(ui, 3, 'b', 500)
  assert.equal(ui.save.disabled, true)
  assert.equal(labels(ui)[0], '999 ms late')
  ui.undo.click()
  assert.equal(labels(ui)[0], '1 ms early')
})

test('both pin names stay visible during a same-start conflict, including two pins on the same row', async () => {
  for (const secondRow of [1, 2]) {
    for (const [first, second] of [['a', 'b'], ['b', 'a']]) {
      const ui = await open([1000, 1000, 3000])
      act(ui, 1, 'check', 1200)
      act(ui, 1, first, 1000)
      act(ui, secondRow, second, 1300)
      assert.deepEqual(labels(ui), ['Pin A & B', 'Pin A & B', ''])
      assert.match(ui.status.textContent, /different start times/)
      assert.equal(ui.save.disabled, true)
      for (const index of [0, 1]) {
        ui.rows.children[index].click()
        assert.equal(ui.check.disabled, true)
        assert.equal(ui.skip.disabled, true)
      }

      ui.undo.click()
      const remaining = 'Pin ' + first.toUpperCase()
      assert.deepEqual(labels(ui), [remaining, remaining, ''])
      assert.equal(ui.save.disabled, false)
      ui.undo.click()
      assert.deepEqual(labels(ui), ['200 ms early', '', ''])
      assert.equal(ui.check.disabled, false)
    }
  }
})

test('a conflicting pin can be replaced, then undone, without losing an excluded observation', async () => {
  const ui = await open([0, 1000, 1000, 3000])
  act(ui, 2, 'check', 1250)
  ui.skip.checked = true
  ui.skip.onchange()
  act(ui, 2, 'b', 1100)
  act(ui, 3, 'a', 1150)
  assert.equal(ui.save.disabled, true)
  act(ui, 4, 'a', 3100)
  assert.deepEqual(labels(ui), ['', 'Pin B', 'Pin B', 'Pin A'])
  assert.equal(ui.save.disabled, false)
  ui.undo.click()
  assert.deepEqual(labels(ui), ['', 'Pin A & B', 'Pin A & B', ''])
  ui.reset.click()
  assert.deepEqual(labels(ui), ['', 'Excluded', '', ''])
  ui.rows.children[1].click()
  assert.equal(ui.skip.checked, true)
})

test('native scrubbing releases a prediction only after a real move, including from time zero', async () => {
  const ui = await open([0, 5000, 25000])
  ui.ready(20)
  for (const [index, origin, direction] of [[0, 0, 1], [1, 5000, -1], [1, 5000, 1], [2, 20000, -1]]) {
    ui.rows.children[index].click()
    ui.jump.click()
    assert.equal(ui.player.currentTime * 1000, origin)
    const before = ui.reading.textContent
    for (const delta of [0, 3, 5, 33, 50, 51, 61]) {
      ui.player.currentTime = (origin + direction * delta) / 1000
      ui.player.ontimeupdate({ type: 'timeupdate' })
      if (delta === 51) assert.ok(ui.check.disabled, 'wait for the seek to settle')
      ui.player.onseeked({ type: 'seeked' })
      assert.equal(ui.player.paused, true)
      assert.equal(ui.check.disabled, delta <= 50)
      assert.equal(ui.reading.textContent, before)
    }
    ui.check.click()
    assert.match(ui.reading.textContent, /61 ms|5061 ms/)
  }
})

test('Go to cue can be left by native seeking without replacing the original check', async () => {
  const ui = studio('?four')
  ui.ready()
  ui.jump.click()
  const before = ui.reading.textContent
  assert.equal(ui.player.currentTime, 7.538)
  assert.equal(ui.check.disabled, true)
  ui.player.currentTime = 7.540
  ui.player.onseeked({ type: 'seeked' })
  assert.equal(ui.check.disabled, true)
  ui.player.currentTime = 9.5
  ui.player.onseeked({ type: 'seeked' })
  assert.equal(ui.check.disabled, false)
  assert.equal(ui.reading.textContent, before)
  ui.replay.click()
  assert.equal(ui.player.currentTime, 7)
  assert.equal(ui.reading.textContent, before)
})

test('a successful recheck re-enables all three buttons after a predicted start', () => {
  const ui = studio('?four')
  ui.ready()
  ui.jump.click()
  assert.ok(ui.a.disabled && ui.b.disabled && ui.check.disabled)
  ui.audition('Shift')
  assert.ok(ui.a.disabled && ui.b.disabled && ui.check.disabled)
  ui.replay.click()
  assert.ok(!ui.a.disabled && !ui.b.disabled && !ui.check.disabled)
})

// Unit tests for studio.js. No browser, server, local files from the user or network.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { readFileSync } = require('node:fs')
const { join } = require('node:path')
const { runInNewContext } = require('node:vm')
const { readSrt } = require('../sync')

const source = name => readFileSync(join(__dirname, '..', name), 'utf8')
const html = source('index.html')
const captions = '8\r\n00:00:03,000 --> 00:00:04,000\r\nFirst\r\n\r\n9\r\n00:00:10,000 --> 00:00:12,000\r\nLast\r\n'
const clip = new File(['dummy'], 'clip.webm')
const srt = (text = captions) => new File([text], 'trial.SRT')
const spans = cues => cues.map(c => [c.start, c.end])

function studio() {
  const nodes = {}, blobs = new Map(), downloads = [], cleanup = []
  let serial = 0
  const url = {
    createObjectURL(value) {
      const key = 'blob:fixture/' + ++serial
      blobs.set(key, value)
      return key
    },
    revokeObjectURL(key) { blobs.delete(key) }
  }
  function node(tag) {
    return {
      tag, children: [], textContent: '', attributes: {}, style: {}, disabled: false, checked: false, value: '',
      className: '',
      append(...children) { this.children.push(...children) },
      add(option) { this.children.push(option) },
      scrollIntoView(options) { this.scrolled = options.block },
      replaceChildren(...children) { this.children = children },
      get lastChild() { return this.children.at(-1) },
      setAttribute(key, value) { this.attributes[key] = value },
      removeAttribute(key) { delete this.attributes[key]; if (key === 'src') this.src = '' },
      click() {
        if (this.disabled) return
        if (this.tag === 'a') downloads.push({ name: this.download, blob: blobs.get(this.href) })
        else this.onclick?.({ target: this, currentTarget: this })
      }
    }
  }
  for (const [, tag, id] of html.matchAll(/<(\w+)[^>]*\bid="([^"]+)"/g)) nodes[id] = node(tag)
  for (const [, id, value] of html.matchAll(/<button id="([^"]+)" value="([^"]+)"/g)) nodes[id].value = value
  const paint = {
    canvas: nodes.bars, rectangles: [],
    fillRect(...args) { this.rectangles.push([this.fillStyle, ...args]) },
    clearRect() { this.rectangles.length = 0 }
  }
  nodes.bars.width = Number(html.match(/<canvas[^>]*width="(\d+)"/)[1])
  nodes.bars.height = Number(html.match(/<canvas[^>]*height="(\d+)"/)[1])
  nodes.bars.getContext = type => {
    assert.equal(type, '2d')
    return paint
  }
  const track = {
    cues: [],
    addCue(cue) { this.cues.push(cue) },
    removeCue(cue) { this.cues.splice(this.cues.indexOf(cue), 1) }
  }
  const player = Object.assign(nodes.player, {
    leftOnLoad: [],
    addTextTrack() { return track },
    pause() { this.paused = true },
    load() {
      this.leftOnLoad.push(track.cues.length)
      this.error = null
      this.readyState = 0
      this.duration = NaN
      this.currentTime = 0
      this.paused = true
    }
  })
  class Cue {
    constructor(startTime, endTime, text) { Object.assign(this, { startTime, endTime, text }) }
  }
  class Option {
    constructor(text, value) { Object.assign(this, { text, value: String(value) }) }
  }
  const history = { scrollRestoration: 'auto' }
  const document = {
    createElement: node,
    getElementById: id => nodes[id],
  }
  runInNewContext(source('sync.js') + '\n' + source('studio.js'), {
    document, history, VTTCue: Cue, Option, URL: url, Blob, TextDecoder, setTimeout: fn => cleanup.push(fn)
  })
  function ready(duration = 20) {
    player.duration = duration
    player.readyState = 1
    player.onloadedmetadata({ type: 'loadedmetadata' })
    player.ontimeupdate()
  }
  function choose(input, file) {
    input.files = file ? [file] : []
    input.value = file?.name || ''
    return input.onchange({ target: input })
  }
  // Simulate manual cue selection and frame seeking, independent of the demo buttons.
  function flash(index) {
    nodes.rows.children[index].click()
    player.currentTime = [2, 8, 14][index]
    player.ontimeupdate()
  }
  return { ...nodes, history, flash, ready, choose, track, downloads, blobs, cleanup, paint }
}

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

test('loading the video first clears all demo captions and reports the missing SRT', async () => {
  const ui = studio()
  ui.ready()
  ui.a.click()
  ui.choose(ui.media, clip)
  ui.ready()
  assert.equal(ui.steps.hidden, true)
  assert.equal(ui.track.cues.length, 0)
  assert.equal(ui.rows.children.length, 0)
  assert.equal(ui.a.disabled, true)
  assert.match(ui.status.textContent, /SRT/i)
  ui.player.currentTime = 2.345
  await ui.choose(ui.file, srt())
  assert.equal(ui.player.currentTime, 2.345)
  assert.equal(ui.file.value, '')
  assert.equal(ui.a.disabled, false)
  assert.equal(ui.track.cues.length, 2)
})

test('loading SRT first detaches the demo video and waits for a real clip', async () => {
  const ui = studio()
  ui.ready()
  await ui.choose(ui.file, srt())
  assert.equal(ui.player.src, '')
  assert.match(ui.status.textContent, /video/i)
  assert.equal(ui.b.disabled, true)
  ui.choose(ui.media, clip)
  ui.ready()
  assert.equal(ui.media.value, '')
  assert.equal(ui.a.disabled, false)
  assert.equal(ui.track.cues[0].text, 'First')
  const old = ui.player.src
  ui.demo.click()
  ui.ready()
  assert.equal(ui.blobs.has(old), false)
  assert.equal(ui.track.cues.length, 3)
})

test('B may come first; the hint offers A and the calculation is independent of click order', () => {
  const ui = studio()
  ui.ready()
  ui.flash(2)
  ui.b.click()
  assert.match(ui.status.textContent, /\bset A\b/i)
  ui.flash(0)
  ui.a.click()
  assert.deepEqual(ui.track.cues.map(c => c.startTime), [2, 8, 14])
})

test('UTF-8 decoding, raw tags, real Blob bytes, safe names and reload preserve the original file', async () => {
  const ui = studio()
  ui.choose(ui.media, clip)
  ui.ready()
  const raw = '\uFEFF' + captions.replace('First', '<b>Fish & chips</b>\r\n\u4e16\u754c')
  await ui.choose(ui.file, srt(raw))
  assert.equal(ui.track.cues[0].text, '&lt;b>Fish &amp; chips&lt;/b>\r\n\u4e16\u754c')
  ui.player.currentTime = 3.5
  ui.a.click()
  ui.save.click()
  const { name, blob } = ui.downloads[0]
  assert.equal(name, 'trial.synced.srt')
  assert.deepEqual(Buffer.from(await blob.arrayBuffer()), Buffer.from(raw.replaceAll(',000', ',500')))
  await ui.choose(ui.file, new File([blob], name))
  assert.equal(ui.save.disabled, true)
  assert.deepEqual(ui.track.cues.map(c => c.startTime), [3.5, 10.5])
})

test('malformed or invalid UTF-8 leaves the previous track intact', async () => {
  const ui = studio()
  ui.ready()
  for (const bad of [srt('bad'), srt(new Uint8Array([255, 254, 0]))]) {
    await ui.choose(ui.file, bad)
    assert.equal(ui.status.className === 'error', true)
    assert.equal(ui.track.cues.length, 3)
    assert.equal(ui.player.src, 'beacon.webm')
    assert.equal(ui.file.value, '')
  }
})

test('stale asynchronous reads cannot override the latest choice, including reloading the demo', async () => {
  const ui = studio()
  ui.ready()
  let finish
  const slow = { name: 'slow.srt', arrayBuffer: () => new Promise(resolve => { finish = resolve }) }
  const reading = ui.choose(ui.file, slow)
  ui.demo.click()
  ui.ready()
  finish(await srt().arrayBuffer())
  await reading
  assert.equal(ui.player.src, 'beacon.webm')
  assert.equal(ui.track.cues.length, 3)
})

test('oversized input is rejected before reading its bytes', async () => {
  const ui = studio()
  let read = false
  await ui.choose(ui.file, { name: 'huge.srt', size: 100000000, arrayBuffer: () => { read = true } })
  assert.equal(read, false)
  assert.match(ui.status.textContent, /MiB/)
})

test('Find nearest follows the preview switch, keeps the time and chooses the first tie', () => {
  const ui = studio()
  ui.ready()
  ui.a.click()
  ui.flash(2)
  ui.b.click()
  ui.player.currentTime = 12
  ui.near.click()
  assert.equal(ui.chosen.textContent, 'Selected cue 3')
  assert.equal(ui.rows.children[2].scrolled, 'nearest')
  ui.original.checked = true
  ui.original.onchange()
  ui.near.click()
  assert.equal(ui.chosen.textContent, 'Selected cue 2')
  assert.equal(ui.player.currentTime, 12)
  ui.player.currentTime = 6.5
  ui.near.click()
  assert.equal(ui.chosen.textContent, 'Selected cue 1')
  assert.equal(ui.player.currentTime, 6.5)
})

test('a 12,000-cue input can be located from either end and re-exported', async () => {
  const ui = studio()
  const { stamp } = require('../sync')
  const track = Array.from({ length: 12000 }, (_, i) => {
    const t = (i + 1) * 1000
    return (i + 1) + '\n' + stamp(t) + ' --> ' + stamp(t + 900) + '\nword ' + i
  }).join('\n\n')
  await ui.choose(ui.file, srt(track))
  ui.choose(ui.media, clip)
  ui.ready(13000)
  ui.player.currentTime = 11999.9
  ui.near.click()
  assert.equal(ui.chosen.textContent, 'Selected cue 12000')
  assert.equal(ui.rows.children.length, 50)
  assert.equal(ui.page.hidden, false)
  assert.equal(ui.page.children.length, 240)
  assert.equal(Number(ui.page.value), 11950)
  assert.equal(ui.page.children.at(-1).text, '11951–12000')
  assert.equal(ui.rows.children.at(-1).attributes['aria-pressed'], 'true')
  assert.equal(ui.rows.children.at(-1).children[0], '12000\u2003word 11999')
  assert.equal(ui.player.currentTime, 11999.9)
  ui.b.click()
  ui.player.currentTime = 0.9
  ui.near.click()
  assert.equal(ui.chosen.textContent, 'Selected cue 1')
  assert.equal(Number(ui.page.value), 0)
  assert.equal(ui.track.cues.length, 12000)
  assert.equal(ui.rows.children[0].children[0], '01\u2003word 0')
  ui.a.click()
  ui.save.click()
  const { cues } = readSrt(await ui.downloads[0].blob.text())
  assert.equal(cues.length, 12000)
  assert.equal(cues[0].start, 900)
  assert.equal(cues.at(-1).end, 12000800)
  assert.equal(cues[8733].text, 'word 8733')
  await ui.choose(ui.file, srt(track + '\n\n' + captions))
  assert.match(ui.status.textContent, /12,000/)
  assert.equal(ui.rows.children.length, 50)
  assert.equal(ui.track.cues.length, 12000)
})

test('a later local file wins over a slow read or a delayed error', async () => {
  for (const success of [true, false]) {
    const ui = studio()
    ui.ready()
    let finish, fail
    const slow = { name: 'slow.srt', arrayBuffer: () => new Promise((res, rej) => { finish = res; fail = rej }) }
    const reading = ui.choose(ui.file, slow)
    await ui.choose(ui.file, srt(captions.replace('First', 'New content')))
    if (success) finish(await srt().arrayBuffer())
    else fail(Error('Slow read failed'))
    await reading
    assert.equal(ui.rows.children[0].children[0], '01\u2003New content')
    assert.equal(ui.status.className === 'error', false)
    await ui.choose(ui.media, clip)
    ui.ready()
    assert.equal(ui.track.cues[0].text, 'New content')
    assert.equal(ui.status.className === 'error', false)
  }
})

test('video errors disable both navigation paths and pins until a good file loads', async () => {
  const ui = studio()
  ui.ready()
  await ui.choose(ui.file, srt())
  ui.choose(ui.media, clip)
  ui.player.error = { code: 4 }
  ui.player.onerror()
  for (const control of [ui.jump, ui.near, ui.a, ui.b]) assert.equal(control.disabled, true)
  assert.match(ui.status.textContent, /cannot play/i)
  ui.choose(ui.media, clip)
  ui.ready()
  assert.equal(ui.near.disabled, false)
  assert.equal(ui.a.disabled, false)
  assert.equal(ui.status.className === 'error', false)
})

test('replacing media detaches old cues before load and reserves space for native controls', async () => {
  const ui = studio()
  ui.ready()
  ui.a.click()
  ui.flash(2)
  ui.b.click()
  ui.flash(1)
  ui.save.click()
  const { name, blob } = ui.downloads[0]
  await ui.choose(ui.file, new File([blob], name))
  ui.choose(ui.media, clip)
  ui.ready()
  assert.deepEqual(ui.track.cues.map(c => c.line), [-4, -4, -4])
  assert.deepEqual(ui.track.cues.map(c => c.startTime), [2, 8, 14])
  ui.player.currentTime = 14
  ui.demo.click()
  ui.ready()
  assert.deepEqual(ui.player.leftOnLoad, [0, 0, 0, 0])
  assert.deepEqual(ui.track.cues.map(c => c.startTime), [3, 10, 17])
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
  assert.equal(ui.chosen.textContent, 'Selected cue 2')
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

test('the timeline uses actual video length and both endpoints of every cue', () => {
  const ui = studio()
  ui.ready(20)
  ui.first.click()
  ui.last.click()
  assert.equal(Number(ui.scrub.max), 20000)
  assert.equal(ui.scrub.disabled, false)
  const bars = ui.paint.rectangles.filter(([, , , width, height]) => width < ui.bars.width && height === 12)
  const ms = x => Math.round(20000 * x / ui.bars.width)
  const times = bars.map(([, left, , width]) => [ms(left), ms(left + width)])
  assert.deepEqual(times, [
    [3000, 5100], [10000, 12100], [17000, 19100],
    [2000, 3800], [8000, 9800], [14000, 15800]
  ])
  assert.notEqual(bars[0][0], bars[3][0])
  assert.notEqual(bars[0][2], bars[3][2])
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
  assert.equal(ui.chosen.textContent, 'Selected cue 3')
  assert.deepEqual([ui.a.textContent, ui.b.textContent], pins)
  ui.near.click()
  assert.equal(ui.chosen.textContent, 'Selected cue 2')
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

test('choosing or replacing a matching clip keeps the existing list and selection but clears its pins', async () => {
  const ui = studio()
  ui.ready()
  await ui.choose(ui.file, srt())
  ui.rows.children[1].click()
  const row = ui.rows.children[1]
  for (let i = 0; i < 2; i++) {
    await ui.choose(ui.media, clip)
    assert.equal(ui.track.cues.length, 0)
    ui.ready()
    assert.ok(ui.rows.children[1] === row, 'A movie change must not rebuild the SRT list')
    assert.equal(ui.chosen.textContent, 'Selected cue 2')
    assert.equal(ui.save.disabled, true)
    ui.player.currentTime = 11
    ui.b.click()
    assert.equal(ui.save.disabled, false)
  }
})

test('importing a good SRT does not hide a video error, and replacing the video restores the controls', async () => {
  const ui = studio()
  ui.ready()
  await ui.choose(ui.media, clip)
  ui.player.error = { code: 4 }
  ui.player.onerror()
  await ui.choose(ui.file, srt())
  assert.match(ui.status.textContent, /cannot play/i)
  assert.equal(ui.status.className === 'error', true)
  for (const key of ['a', 'b', 'back', 'ahead', 'near', 'jump', 'scrub', 'save']) assert.ok(ui[key].disabled, key)
  await ui.choose(ui.media, clip)
  ui.ready()
  assert.equal(ui.status.className === 'error', false)
  assert.equal(ui.scrub.disabled, false)
  assert.equal(ui.rows.children.length, 2)
})

test('an empty file selection never drops a working setup or reports a decoding failure', async () => {
  const ui = studio()
  ui.ready()
  ui.first.click()
  for (const picker of [ui.media, ui.file]) {
    await ui.choose(picker, undefined)
    assert.equal(ui.player.src, 'beacon.webm')
    assert.equal(ui.status.className === 'error', false)
    assert.equal(ui.save.disabled, false)
    assert.equal(ui.track.cues[1].startTime, 9)
  }
})

test('the export name keeps one synced suffix after a round trip', async () => {
  const ui = studio()
  ui.ready()
  ui.first.click()
  ui.save.click()
  const { name, blob } = ui.downloads[0]
  await ui.choose(ui.file, new File([blob], name))
  await ui.choose(ui.media, clip)
  ui.ready()
  ui.player.currentTime = 2
  ui.a.click()
  ui.save.click()
  assert.equal(ui.downloads[1].name, 'Beacon Bay.synced.srt')
  assert.equal(await ui.downloads[1].blob.text(), await blob.text())
})

test('only the sample has flash markers, cleared on switching away and restored once on reload', async () => {
  const ui = studio()
  const flashes = () => ui.paint.rectangles.filter(([, , , , h]) => h > ui.bars.height / 2)
  ui.ready()
  ui.first.click()
  ui.last.click()
  assert.deepEqual(flashes().map(([, x]) => Math.round(x * ui.scrub.max / ui.bars.width)), [2000, 8000, 14000])
  await ui.choose(ui.media, clip)
  ui.ready()
  assert.equal(flashes().length, 0)
  await ui.choose(ui.file, srt())
  assert.equal(flashes().length, 0)
  ui.demo.click()
  ui.ready()
  assert.equal(flashes().length, 3)
})

test('zero or missing duration cannot seek to an invalid time or produce non-finite geometry', () => {
  for (const length of [0, NaN]) {
    const ui = studio()
    ui.ready(length)
    assert.equal(ui.player.currentTime, 0)
    assert.equal(ui.scrub.disabled, true)
    assert.equal(ui.steps.hidden, true)
    assert.equal(ui.a.disabled, true)
    assert.ok(Number(ui.scrub.max) >= 1)
    for (const [, ...coords] of ui.paint.rectangles) assert.ok(coords.every(Number.isFinite))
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
  for (const [, x, , w] of ui.paint.rectangles) assert.ok(x + w <= ui.bars.width + 1e-8)
  ui.player.currentTime = 1
  ui.a.click()
  assert.equal(Number(ui.scrub.max), 19100)
  assert.equal(ui.track.cues.at(-1).endTime, 17.1)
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
  assert.equal(Number(ui.scrub.value), 2377)
  assert.equal(ui.track.cues[0].startTime, 2.377)
})

test('a short cue in a long movie keeps its actual duration instead of spreading across adjacent cues', async () => {
  const ui = studio()
  await ui.choose(ui.media, clip)
  ui.ready(7200)
  await ui.choose(ui.file, srt(captions.replace('04,000', '03,100')))
  const bar = ui.paint.rectangles.find(([, , , width]) => width < ui.bars.width)
  assert.equal(Math.round(7200000 * bar[3] / ui.bars.width), 100)
})

test('a partial last page uses global cue numbers and keeps both pins when browsing', async () => {
  const ui = studio()
  const { stamp } = require('../sync')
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
  assert.equal(ui.chosen.textContent, 'Selected cue 51')
  assert.match(ui.rows.children[0].lastChild.textContent, /51\.000.*51\.500/)
  ui.rows.children[2].click()
  assert.equal(ui.chosen.textContent, 'Selected cue 53')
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
  assert.equal(ui.chosen.textContent, 'Selected cue 1')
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
    assert.equal(ui.chosen.textContent, 'Selected cue ' + count)
    assert.equal(ui.save.disabled, true)
  }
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
  assert.equal(ui.chosen.textContent, 'Selected cue 2')
  assert.equal(ui.save.disabled, false)
  assert.match(ui.a.textContent, /#1/)
  assert.match(ui.b.textContent, /#3/)
})

test('a single subtitle can be shifted and exported without suggesting a second pin', async () => {
  const ui = studio()
  await ui.choose(ui.file, srt(captions.split('\r\n\r\n')[0]))
  await ui.choose(ui.media, clip)
  ui.ready()
  ui.player.currentTime = 0
  ui.b.click()
  assert.match(ui.status.textContent, /ready to export/i)
  ui.save.click()
  assert.deepEqual(spans(readSrt(await ui.downloads[0].blob.text()).cues), [[0, 1000]])
})

test('the size limit accepts exactly 4 MiB and rejects one extra byte without replacing the track', async () => {
  const ui = studio()
  const raw = captions.padEnd(4 * 1024 * 1024, ' ')
  const exact = new File([raw], 'exact.srt')
  await ui.choose(ui.file, exact)
  assert.equal(ui.rows.children.length, 2)
  await ui.choose(ui.media, clip)
  ui.ready()
  ui.player.currentTime = 3
  ui.a.click()
  await ui.choose(ui.file, new File([raw, ' '], 'oversized.srt'))
  assert.match(ui.status.textContent, /4 MiB.*unchanged/i)
  assert.match(ui.count.textContent, /exact\.srt/)
  ui.save.click()
  const saved = ui.downloads[0]
  assert.equal(saved.name, 'exact.synced.srt')
  assert.equal(saved.blob.size, 4194304)
  assert.equal((await saved.blob.text()) === raw, true)
})

test('two hours of drift are corrected on every page, including the last two endpoints', async () => {
  const ui = studio()
  const { stamp } = require('../sync')
  const text = Array.from({ length: 12000 }, (_, i) => [
    String(i + 1), stamp(i * 600) + ' --> ' + stamp(i * 600 + 500), 'Cue ' + (i + 1)
  ].join('\r\n')).join('\r\n\r\n')
  await ui.choose(ui.file, srt(text))
  await ui.choose(ui.media, clip)
  ui.ready(7200)
  ui.ahead.click()
  ui.a.click()
  ui.player.currentTime = 7200
  ui.near.click()
  ui.jump.click()
  ui.back.click()
  ui.b.click()
  assert.equal(ui.player.currentTime, 7199.4)
  assert.equal(ui.rows.children.length, 50)
  assert.equal(ui.chosen.textContent, 'Selected cue 12000')
  assert.equal(ui.rows.children.at(-1).children[0], '12000\u2003Cue 12000')
  assert.equal(ui.track.cues.length, 12000)
  ui.original.checked = true
  ui.original.onchange()
  assert.equal(ui.track.cues[0].startTime, 0)
  ui.save.click()
  const result = await ui.downloads[0].blob.text()
  const fixed = readSrt(result).cues
  assert.equal(fixed.length, 12000)
  assert.equal(result.match(/\r\n/g).length, text.match(/\r\n/g).length)
  for (const [i, cue] of fixed.entries()) {
    // Here the entire change in delay is 100 ms over 7,199,400 ms.
    const expected = t => t + 100 - Math.ceil(100 * t / 7199400 - 0.5)
    assert.equal(cue.start, expected(600 * i))
    assert.equal(cue.end, expected(600 * i + 500))
    assert.equal(cue.text, 'Cue ' + (i + 1))
  }
  await ui.choose(ui.file, srt(text + '\r\n\r\n' + captions))
  assert.equal(ui.chosen.textContent, 'Selected cue 12000')
  assert.match(ui.status.textContent, /12,000/)
  assert.equal(Number(ui.page.value), 11950)
  await ui.choose(ui.media, clip)
  ui.ready(7200)
  assert.equal(ui.chosen.textContent, 'Selected cue 12000')
  assert.equal(Number(ui.page.value), 11950)
  assert.equal(ui.save.disabled, true)
  ui.demo.click()
  ui.ready()
  assert.equal(ui.page.hidden, true)
  assert.equal(ui.track.cues.length, 3)
  assert.equal(ui.player.currentTime, 2)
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
  assert.equal(ui.chosen.textContent, 'Selected cue 2')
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
  ui.original.checked = true
  ui.original.onchange()
  ui.near.click()
  ui.save.click()
  ui.undo.click()
  assert.equal(ui.original.checked, false)
  assert.equal(ui.a.textContent, 'Set A')
  assert.match(ui.b.textContent, /#3/)
  assert.deepEqual(ui.track.cues.map(c => c.startTime), [0, 7, 14])
  assert.equal(ui.player.currentTime, 8)
})

test('new files start a clean edit history, while rejected imports leave undo intact', async () => {
  const ui = studio()
  ui.ready()
  ui.first.click()
  ui.last.click()
  await ui.choose(ui.file, srt('invalid'))
  ui.undo.click()
  assert.deepEqual(ui.track.cues.map(c => c.startTime), [2, 9, 16])
  await ui.choose(ui.file, srt())
  assert.equal(ui.undo.disabled, true)
  await ui.choose(ui.media, clip)
  ui.ready()
  ui.a.click()
  assert.equal(ui.undo.disabled, false)
  await ui.choose(ui.media, clip)
  ui.ready()
  assert.equal(ui.undo.disabled, true)
  ui.a.click()
  ui.demo.click()
  ui.ready()
  assert.equal(ui.undo.disabled, true)
  assert.equal(ui.save.disabled, true)
})

test('a manual adjustment to a pin can be undone from another page', async () => {
  const ui = studio()
  const { stamp } = require('../sync')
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
  assert.equal(ui.chosen.textContent, 'Selected cue 51')
  assert.equal(ui.track.cues.at(-1).startTime, 122)
  assert.equal(ui.player.currentTime, 130)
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

test('a late playback failure protects the last valid export but disables preview and new pins', async () => {
  const ui = studio()
  ui.ready()
  ui.first.click()
  ui.last.click()
  ui.save.click()
  ui.player.error = { code: 3 }
  ui.player.onerror({ type: 'error' })
  for (const key of ['a', 'b', 'scrub', 'original', 'near', 'jump']) assert.equal(ui[key].disabled, true, key)
  assert.match(ui.status.textContent, /cannot play/i)
  assert.equal(ui.save.disabled, false)
  ui.save.click()
  assert.equal(await ui.downloads[0].blob.text(), await ui.downloads[1].blob.text())
  ui.reset.click()
  assert.equal(ui.save.disabled, true)
  ui.undo.click()
  assert.equal(ui.save.disabled, false)
  ui.demo.click()
  ui.ready()
  assert.equal(ui.save.disabled, true)
  assert.equal(ui.a.disabled, false)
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

test('the shift includes its direction and millisecond precision in either pin slot', async () => {
  const ui = studio()
  await ui.choose(ui.media, clip)
  await ui.choose(ui.file, srt())
  ui.ready()
  for (const key of ['a', 'b']) {
    for (const [t, shift] of [[3, '0'], [3.25, '+250'], [2.999, '-1']]) {
      ui.player.currentTime = t
      ui[key].click()
      assert.equal(ui.status.textContent, 'Shift ' + shift + ' ms · Set ' + (key === 'a' ? 'B' : 'A') + ' for drift.')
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
  assert.equal(ui.proof.textContent, '8s')
  ui.a.click()
  assert.match(ui.status.textContent, /different start/)
  assert.doesNotMatch(ui.status.textContent, /Time scale/)
  assert.equal(ui.proof.textContent, '10s')
  assert.ok(ui.save.disabled)
  ui.undo.click()
  assert.equal(ui.proof.textContent, '8s')
  assert.match(ui.status.textContent, /0\.857143×/)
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
  assert.equal(ui.chosen.textContent, 'Selected cue 3')
  ui.undo.click()
  assert.equal(ui.proof.textContent, '9s')
  ui.undo.click()
  assert.ok(ui.undo.disabled)
  assert.ok(ui.save.disabled)
})

test('an unchanged pin preserves an explicit comparison and adds no undo step', async () => {
  const ui = studio()
  ui.ready()
  ui.first.click()
  ui.last.click()
  ui.original.checked = true
  ui.original.onchange()
  ui.first.click()
  assert.ok(ui.original.checked)
  assert.equal(ui.proof.textContent, '10s')
  assert.match(ui.status.textContent, /SRT uses new times/)
  ui.save.click()
  const exported = readSrt(await ui.downloads[0].blob.text())
  assert.equal(exported.cues[1].start, 8000)
  ui.undo.click()
  assert.equal(ui.proof.textContent, '9s')
  assert.equal(ui.original.checked, false)
  assert.equal(ui.b.textContent, 'Set B')
})

test('pin identity includes both the chosen line and the exact playhead millisecond', () => {
  const ui = studio()
  ui.ready()
  ui.player.currentTime = 10
  ui.a.click()
  ui.rows.children[1].click()
  ui.a.click()
  assert.equal(ui.proof.textContent, '10s')
  ui.player.currentTime = 10.001
  ui.a.click()
  assert.equal(ui.proof.textContent, '10.001s')
  ui.undo.click()
  assert.equal(ui.proof.textContent, '10s')
  ui.undo.click()
  assert.equal(ui.proof.textContent, '17s')
  assert.equal(ui.player.currentTime, 10.001)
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

test('timeline pins show actual video positions on both demo and personal tracks', async () => {
  const ui = studio()
  const markers = () => ui.paint.rectangles.filter(([ink]) => ink === '#ffe066')
  const positions = () => markers().map(([, x]) => Math.round(x * ui.scrub.max / ui.bars.width))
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
  const [, x, , w] = markers()[1]
  assert.equal(x + w, ui.bars.width)
  ui.reset.click()
  assert.deepEqual(positions(), [])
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
  assert.equal(ui.chosen.textContent, 'Selected cue 2')
  assert.equal(ui.proof.textContent, '8s')
  assert.equal(ui.a.textContent, 'A · #1 · 00:00:02.000')
  assert.equal(ui.b.textContent, 'B · #3 · 00:00:14.000')
  assert.match(ui.status.textContent, /0\.857143×/)
  ui.save.click()
  const file = readSrt(await ui.downloads[0].blob.text())
  assert.deepEqual(spans(file.cues), [[2000, 3800], [8000, 9800], [14000, 15800]])
  ui.player.seeking = false
  ui.player.onseeked()
  ui.undo.click()
  assert.equal(ui.proof.textContent, '9s')
  ui.undo.click()
  assert.ok(ui.undo.disabled)
  assert.equal(ui.proof.textContent, '10s')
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
    assert.equal(ui.proof.textContent, '8s', a + ', ' + b)
    assert.equal(ui.track.cues[1].startTime, 8)
    ui.undo.click()
    assert.equal(ui.proof.textContent, '9s')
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
    assert.equal(ui.proof.textContent, first ? '9s' : '7s')
    assert.equal(first ? ui.b.textContent : ui.a.textContent, first ? 'Set B' : 'Set A')
    ui.undo.click()
    assert.ok(ui.undo.disabled)
  }
})

test('the clock and thumb report every fast seek before playback events arrive', () => {
  const ui = studio()
  ui.ready()
  const inputs = [
    ['first', 2000], ['last', 14000], ['middle', 8000], ['back', 7900],
    ['jump', 8000], ['ahead', 8100], ['last', 14000], ['first', 2000]
  ]
  for (const [action, target] of inputs) {
    ui[action].click()
    const expected = require('../sync').stamp(target).replace(',', '.')
    assert.equal(ui.clock.textContent, expected, action)
    assert.equal(Number(ui.scrub.value), target, action)
    assert.equal(ui.player.currentTime, target / 1000)
  }
  ui.player.currentTime = 2.007
  ui.player.onseeked()
  assert.equal(ui.clock.textContent, '00:00:02.007')
  assert.equal(Number(ui.scrub.value), 2007)
  assert.equal(ui.proof.textContent, '8s')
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
    assert.equal(ui.proof.textContent, middle[expected], 'step ' + i + ', ' + action)
    assert.equal(ui.a.textContent, expected & 1 ? 'A · #1 · 00:00:02.000' : 'Set A')
    assert.equal(ui.b.textContent, expected & 2 ? 'B · #3 · 00:00:14.000' : 'Set B')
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
    assert.equal(ui.proof.textContent, order[0] === 'first' ? '9s' : '7s')
    ui.undo.click()
    assert.ok(ui.undo.disabled)
    assert.equal(ui.proof.textContent, '10s')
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
  ui.scrub.value = 2250
  ui.scrub.oninput()
  ui.a.click()
  ui.rows.children[1].click()
  ui.scrub.value = 8250
  ui.scrub.oninput()
  ui.b.click()
  ui.b.click()
  assert.equal(ui.clock.textContent, '00:00:08.250')
  assert.deepEqual(ui.track.cues.map(c => c.startTime), [2.25, 8.25])
  ui.undo.click()
  assert.equal(ui.b.textContent, 'Set B')
  assert.deepEqual(ui.track.cues.map(c => c.startTime), [2.25, 9.25])
})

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
    assert.equal(ui.chosen.textContent, 'Selected cue 2')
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
  assert.match(ui.reading.textContent, /unpinned|shares a pin/)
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
  const { stamp } = require('../sync')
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

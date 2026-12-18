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
    const classes = new Set()
    return {
      tag, children: [], textContent: '', attributes: {}, disabled: false, checked: false, value: '',
      classList: {
        contains: key => classes.has(key),
        toggle: (key, on) => on ? classes.add(key) : classes.delete(key)
      },
      append(...children) { this.children.push(...children) },
      scrollIntoView(options) { this.scrolled = options.block },
      replaceChildren(...children) { this.children = children },
      get lastChild() { return this.children.at(-1) },
      setAttribute(key, value) { this.attributes[key] = value },
      removeAttribute(key) { delete this.attributes[key]; if (key === 'src') this.src = '' },
      click() {
        if (this.disabled) return
        if (this.tag === 'a') downloads.push({ name: this.download, blob: blobs.get(this.href) })
        else this.onclick?.({ target: this })
      }
    }
  }
  for (const [, tag, id] of html.matchAll(/<(\w+)[^>]*\bid="([^"]+)"/g)) nodes[id] = node(tag)
  const steps = html.match(/<div id="steps">([\s\S]+?)<\/div>/)[1]
  for (const button of steps.matchAll(/<button>(.*?)<\/button>/g)) nodes.steps.append(node('button'))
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
  const document = {
    createElement: node,
    getElementById: id => nodes[id],
    querySelectorAll: query => query === '#steps button' ? nodes.steps.children : []
  }
  runInNewContext(source('sync.js') + '\n' + source('studio.js'), {
    document, VTTCue: Cue, URL: url, Blob, TextDecoder, setTimeout: fn => cleanup.push(fn)
  })
  function ready(duration = 20) {
    player.duration = duration
    player.readyState = 1
    player.onloadedmetadata()
    player.ontimeupdate()
  }
  function choose(input, file) {
    input.files = [file]
    input.value = file.name
    return input.onchange({ target: input })
  }
  function flash(index) {
    nodes.steps.children[index].click()
    player.ontimeupdate()
  }
  return { ...nodes, flash, ready, choose, track, downloads, blobs, cleanup }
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
  ui.back.onclick({ shiftKey: true })
  assert.equal(ui.player.currentTime, 16.99)
  ui.ahead.onclick({ shiftKey: true })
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
    assert.equal(ui.status.classList.contains('error'), true)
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
  assert.equal(ui.player.currentTime, 11999.9)
  ui.b.click()
  ui.player.currentTime = 0.9
  ui.near.click()
  assert.equal(ui.chosen.textContent, 'Selected cue 1')
  ui.a.click()
  ui.save.click()
  const { cues } = readSrt(await ui.downloads[0].blob.text())
  assert.equal(cues.length, 12000)
  assert.equal(cues[0].start, 900)
  assert.equal(cues.at(-1).end, 12000800)
  assert.equal(cues[8733].text, 'word 8733')
  await ui.choose(ui.file, srt(track + '\n\n' + captions))
  assert.match(ui.status.textContent, /12,000/)
  assert.equal(ui.rows.children.length, 12000)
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
    assert.equal(ui.track.cues[0].text, 'New content')
    assert.equal(ui.status.classList.contains('error'), false)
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
  assert.equal(ui.status.classList.contains('error'), false)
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

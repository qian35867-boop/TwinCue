// Local import order, rejected files, replacement video, limits and export.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { readSrt, stamp } = require('../sync')
const { studio, captions, clip, srt, spans } = require('./test_fixture')

test('loading the video first clears all demo captions and reports the missing SRT', async () => {
  const ui = studio()
  ui.ready()
  ui.a.click()
  ui.choose(ui.media, clip)
  ui.ready()
  assert.equal(ui.steps.hidden, true)
  assert.equal(ui.track.cues.length, 0)
  assert.equal(ui.rows.children.length, 0)
  assert.equal(ui.check.textContent, 'Open SRT')
  assert.equal(ui.check.disabled, true)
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
    assert.equal(ui.check.textContent, 'Mark sound #2')
    assert.equal(ui.save.disabled, true)
    ui.player.currentTime = 11
    ui.b.click()
    assert.equal(ui.save.disabled, false)
  }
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

test('a 12,000-cue input can be located from either end and re-exported', async () => {
  const ui = studio()
  const track = Array.from({ length: 12000 }, (_, i) => {
    const t = (i + 1) * 1000
    return (i + 1) + '\n' + stamp(t) + ' --> ' + stamp(t + 900) + '\nword ' + i
  }).join('\n\n')
  await ui.choose(ui.file, srt(track))
  ui.choose(ui.media, clip)
  ui.ready(13000)
  ui.player.currentTime = 11999.9
  ui.near.click()
  assert.equal(ui.check.textContent, 'Mark sound #12000')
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
  assert.equal(ui.check.textContent, 'Mark sound #1')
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

test('two hours of drift are corrected on every page, including the last two endpoints', async () => {
  const ui = studio()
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
  assert.equal(ui.check.textContent, 'Pinned #12000')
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
  assert.equal(ui.check.textContent, 'Pinned #12000')
  assert.match(ui.status.textContent, /12,000/)
  assert.equal(Number(ui.page.value), 11950)
  await ui.choose(ui.media, clip)
  ui.ready(7200)
  assert.equal(ui.check.textContent, 'Mark sound #12000')
  assert.equal(Number(ui.page.value), 11950)
  assert.equal(ui.save.disabled, true)
  ui.demo.click()
  ui.ready()
  assert.equal(ui.page.hidden, true)
  assert.equal(ui.track.cues.length, 3)
  assert.equal(ui.player.currentTime, 2)
})

// Concurrent captions are a rendering concern. Keep the cue list and downloads intact.
function overlapFile(intervals) {
  return intervals.map(([start, end], i) =>
    [String(i + 1), stamp(start) + ' --> ' + stamp(end), 'Caption ' + (i + 1)].join('\n')
  ).join('\n\n')
}

test('the overlay remains on at 32 simultaneous captions and is hidden at 33', () => {
  for (const n of [2, 31, 32, 33, 100]) {
    const source = readSrt(overlapFile(Array(n).fill([2000, 3000])))
    assert.equal(source.crowded, n > 32)
    assert.equal(source.cues.length, n)
  }
})

test('touching ranges do not overlap, even in reverse order and near the clock limit', () => {
  const end = 360_000_000 - 1
  const before = Array(32).fill([end - 2000, end - 1000])
  const after = Array(32).fill([end - 1000, end])
  assert.equal(readSrt(overlapFile([...after, ...before])).crowded, false)
  before[0] = [end - 2000, end - 999]
  assert.equal(readSrt(overlapFile([...after, ...before])).crowded, true)
})

test('the two sorted clocks agree with counting every active cue at each start', () => {
  let seed = 829
  function random(max) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed % max
  }
  const found = new Set()
  for (let sample = 0; sample < 200; sample++) {
    const records = Array.from({ length: 33 + random(75) }, () => {
      const start = random(150)
      return [start, start + 1 + random(140)]
    })
    const crowded = records.some(([t]) => records.filter(([a, b]) => a <= t && t < b).length > 32)
    found.add(crowded)
    assert.equal(readSrt(overlapFile(records)).crowded, crowded)
  }
  assert.equal(found.size, 2)
})

test('heavy overlap hides only the video overlay and clears on a normal import', async () => {
  const ui = studio()
  const raw = overlapFile(Array.from({ length: 599 }, (_, i) => [1000 + i, 1800 + i]))
  await ui.choose(ui.file, srt(raw))
  await ui.choose(ui.media, clip)
  ui.ready()
  assert.equal(ui.track.mode, 'hidden')
  assert.equal(ui.track.cues.length, 0)
  assert.equal(ui.count.textContent, 'CC off · overlap · 599')
  assert.equal(ui.rows.children.length, 50)
  ui.player.currentTime = 2
  ui.a.click()
  assert.equal(ui.track.cues.length, 0)
  ui.jump.click()
  assert.equal(ui.player.currentTime, 2)
  ui.original.checked = true
  ui.original.onchange()
  ui.jump.click()
  assert.equal(ui.player.currentTime, 1)
  assert.equal(ui.track.cues.length, 0)
  assert.equal(ui.track.mode, 'hidden')
  ui.save.click()
  const [download] = ui.downloads
  assert.equal(download.name, 'trial.synced.srt')
  const result = readSrt(await download.blob.text()).cues
  assert.equal(result.length, 599)
  assert.equal(result.at(-1).end, 3398)
  assert.equal(result.at(-1).text, 'Caption 599')
  await ui.choose(ui.file, srt(overlapFile([[2000, 4000], [2100, 3900]])))
  assert.equal(ui.track.mode, 'showing')
  assert.equal(ui.track.cues.length, 2)
  assert.equal(ui.count.textContent, 'trial.SRT · 2')
})

test('only a personal track with pins or recorded checks asks the browser to protect the session', async () => {
  const ui = studio()
  ui.ready()
  assert.equal(ui.wouldWarn(), false)
  await ui.choose(ui.file, srt())
  await ui.choose(ui.media, clip)
  ui.ready()
  ui.rows.children[1].click()
  ui.jump.click()
  assert.equal(ui.wouldWarn(), false)
  ui.a.click()
  assert.equal(ui.wouldWarn(), false)
  ui.ahead.click()
  ui.a.click()
  assert.equal(ui.wouldWarn(), true)
  ui.save.click()
  assert.equal(ui.downloads.length, 1)
  // The export cannot be reopened to recover observations. The browser might also cancel a download.
  assert.equal(ui.wouldWarn(), true)
  ui.undo.click()
  assert.equal(ui.wouldWarn(), false)
  ui.back.click()
  ui.check.click()
  assert.equal(ui.wouldWarn(), true)
  ui.skip.checked = true
  ui.skip.onchange()
  assert.equal(ui.wouldWarn(), true)
  await ui.choose(ui.file, srt('broken'))
  assert.equal(ui.wouldWarn(), true)
  await ui.choose(ui.file, srt())
  assert.equal(ui.wouldWarn(), false)
})

test('pins that cannot export are protected until reset, and undo reattaches the warning', async () => {
  const ui = studio()
  await ui.choose(ui.file, srt())
  await ui.choose(ui.media, clip)
  ui.ready()
  ui.rows.children[1].click()
  ui.player.currentTime = 1
  ui.a.click()
  assert.equal(ui.save.disabled, true)
  assert.equal(ui.wouldWarn(), true)
  ui.reset.click()
  assert.equal(ui.wouldWarn(), false)
  ui.undo.click()
  assert.equal(ui.wouldWarn(), true)
  await ui.choose(ui.media, clip)
  ui.ready()
  assert.equal(ui.wouldWarn(), false)
})

test('practice files do not arm the browser leave warning', () => {
  for (const mode of ['', '?four', '?pin']) {
    const ui = studio(mode)
    ui.ready()
    ui.first.click()
    ui.last.click()
    ui.middle.click()
    assert.equal(ui.wouldWarn(), false)
    ui.demo.click()
    assert.equal(ui.wouldWarn(), false)
  }
})

test('changing the clip retains the page, row and scroll offset on long personal tracks', async () => {
  const ui = studio()
  const text = Array.from({ length: 110 }, (_, i) =>
    [i + 1, stamp(i * 1000) + ' --> ' + stamp(i * 1000 + 450), 'Line ' + i].join('\n')).join('\n\n')
  await ui.choose(ui.file, srt(text))
  ui.page.value = '50'
  ui.page.onchange()
  const row = ui.rows.children[34]
  row.click()
  ui.rows.scrollTop = 450
  await ui.choose(ui.media, clip)
  ui.ready(111)
  assert.equal(ui.rows.scrollTop, 450)
  assert.equal(ui.rows.children[34], row)
  assert.equal(row.attributes['aria-pressed'], 'true')
  assert.equal(Number(ui.page.value), 50)
  await ui.choose(ui.file, srt())
  assert.equal(ui.rows.scrollTop, 0)
  assert.equal(Number(ui.page.value), 0)
})

test('text imports lose only their final source extension before either type of download', async () => {
  const raw = '\uFEFF03\r\n00:00:01,000 --> 00:00:02,000 X1:1.5\nFirst\r\n\r\n' +
    '04\n00:00:04,000 --> 00:00:04,500 Y2:40.25 X1:3\r\nSecond\n\n' +
    '05\n00:00:07,000 --> 00:00:08,000\nThird'
  for (const name of ['edit.en.TXT', 'edit.en.synced.txt', 'edit.en.balanced.SRT']) {
    const ui = studio()
    await ui.choose(ui.file, new File([raw], name))
    await ui.choose(ui.media, clip)
    ui.ready()
    for (const [i, seconds, id] of [[0, 1, 'a'], [2, 7, 'b'], [1, 3.6, 'check']]) {
      ui.rows.children[i].click()
      ui.player.currentTime = seconds
      ui[id].click()
    }
    ui.save.click()
    ui.balance.click()
    const [saved, copy] = ui.downloads
    assert.equal(saved.name, 'edit.en.synced.srt')
    assert.equal(copy.name, 'edit.en.balanced.srt')
    assert.deepEqual(Buffer.from(await saved.blob.arrayBuffer()), Buffer.from(raw))
    const original = readSrt(raw)
    const bytes = Buffer.from(await copy.blob.arrayBuffer())
    const shifted = readSrt(bytes.toString('utf8'))
    assert.deepEqual(spans(shifted.cues), [[800, 1800], [3800, 4300], [6800, 7800]])
    const stripClocks = data => data.replace(/\d\d:\d\d:\d\d,\d{3}/g, '<clock>')
    assert.equal(stripClocks(bytes.toString('utf8')), stripClocks(original.lines.join('')))
  }
})

test('a slow read or error cannot disturb a replacement video or edits made on it', async () => {
  for (const success of [true, false]) {
    const ui = studio()
    const active = srt(captions.replace('First', 'Keep this cue'))
    await ui.choose(ui.file, active)
    await ui.choose(ui.media, clip)
    ui.ready()

    const { promise, resolve, reject } = Promise.withResolvers()
    const reading = ui.choose(ui.file, { name: 'slow.srt', arrayBuffer: () => promise })
    await ui.choose(ui.media, new File(['next'], 'new.webm'))
    ui.ready()
    ui.player.currentTime = 3.1
    ui.a.click()
    const summary = ui.status.textContent
    const pin = ui.a.textContent
    assert.match(pin, /Replace A #1/)
    ui.save.click()

    if (success) resolve(await srt().arrayBuffer())
    else reject(Error('Read failed'))
    await reading
    assert.equal(ui.film.textContent, 'new.webm')
    assert.equal(ui.track.cues[0].text, 'Keep this cue')
    assert.equal(ui.a.textContent, pin)
    assert.equal(ui.status.textContent, summary)
    assert.equal(ui.status.className, '')
    assert.equal(ui.undo.disabled, false)
    ui.save.click()
    const [before, after] = ui.downloads
    assert.equal(after.name, before.name)
    assert.equal(await after.blob.text(), await before.blob.text())
  }
})

test('a malformed merged cue cannot quietly turn into dialogue or damage the current download', async () => {
  const ui = studio()
  ui.ready()
  ui.first.click()
  ui.last.click()
  ui.save.click()
  const baseline = await ui.downloads[0].blob.text()
  for (const arrow of ['->', '-->', '--->', '→']) {
    const data = '00:00:01,000 --> 00:00:02,000\nFirst\n00:00:03 ' + arrow + ' 00:00:04\nSecond'
    await ui.choose(ui.file, srt(data))
    assert.equal(ui.status.textContent, 'Missing blank before line 3 Track unchanged.')
    assert.equal(ui.save.disabled, false)
    ui.save.click()
    assert.equal(await ui.downloads.at(-1).blob.text(), baseline)
  }
  for (const words of ['00:00:03 -> start here', 'At 00:00:03 -> 00:00:04', '00:00:03 → north']) {
    const raw = '00:00:00,000 --> 00:00:01,000\n' + words
    assert.equal(readSrt(raw).cues[0].text, words)
  }
})

test('a new video invalidates a failed player’s export and undo before any metadata arrives', async () => {
  const ui = studio()
  await ui.choose(ui.file, srt())
  await ui.choose(ui.media, clip)
  ui.ready()
  ui.player.currentTime = 2
  ui.a.click()
  ui.rows.children[1].click()
  ui.player.currentTime = 8
  ui.b.click()
  ui.player.error = { code: 3 }
  ui.player.onerror({ type: 'error' })
  assert.equal(ui.save.disabled, false)
  assert.equal(ui.undo.disabled, false)
  ui.save.click()

  await ui.choose(ui.media, new File(['replacement'], 'replacement.webm'))
  assert.equal(ui.player.readyState, 0)
  for (const id of ['save', 'balance', 'reset', 'undo', 'a', 'b', 'check']) {
    assert.equal(ui[id].disabled, true, id)
    ui[id].click()
  }
  assert.equal(ui.downloads.length, 1)
  assert.equal(ui.rows.children.length, 2)
  assert.equal(ui.wouldWarn(), false)
  ui.player.ondurationchange({ type: 'durationchange' })
  ui.ready()
  assert.equal(ui.undo.disabled, true)
  assert.equal(ui.save.disabled, true)
  assert.equal(ui.track.cues[0].startTime, 3)
  ui.player.currentTime = 11
  ui.b.click()
  assert.equal(ui.save.disabled, false)
  ui.undo.click()
  assert.equal(ui.save.disabled, true)
})

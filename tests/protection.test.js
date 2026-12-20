// Confirm a replacement only after the new track is readable. Reject late file results.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { studio, clip, srt } = require('./test_fixture')

async function personal() {
  const replies = [], questions = []
  const ui = studio('', Math, [], message => {
    questions.push(message)
    return replies.shift() ?? false
  })
  await ui.choose(ui.media, clip)
  ui.ready()
  await ui.choose(ui.file, srt())
  assert.equal(questions.length, 0)
  return { ui, questions, replies }
}

const replace = {
  demo: ui => ui.demo.click(),
  video: ui => ui.choose(ui.media, new File(['video'], 'next.webm')),
  subtitles: ui => ui.choose(ui.file, srt('1\n00:00:01,000 --> 00:00:02,000\nNext'))
}

for (const [type, choose] of Object.entries(replace)) {
  test('declining new ' + type + ' keeps the video, pins, check, undo and exported bytes', async () => {
    const { ui, questions, replies } = await personal()
    ui.player.currentTime = 4
    ui.a.click()
    ui.rows.children[1].click()
    ui.player.currentTime = 9
    ui.check.click()
    ui.skip.checked = true
    ui.skip.onchange()
    const { src } = ui.player
    ui.save.click()
    await choose(ui)
    assert.equal(questions.length, 1)
    assert.equal(ui.player.src, src)
    assert.ok(ui.blobs.has(src))
    assert.equal(ui.player.currentTime, 9)
    assert.equal(ui.skip.checked, true)
    assert.equal(ui.undo.disabled, false)
    assert.equal(ui.wouldWarn(), true)
    ui.save.click()
    const bytes = await Promise.all(ui.downloads.map(file => file.blob.text()))
    assert.equal(bytes.length, 2)
    assert.equal(bytes[0], bytes[1])
    ui.undo.click()
    assert.equal(ui.save.disabled, true)
    assert.equal(ui.skip.checked, true)
    replies.push(true)
    await choose(ui)
    assert.equal(questions.length, 2)
    assert.equal(ui.undo.disabled, true)
    assert.equal(ui.wouldWarn(), false)
    assert.equal(ui.player.src === src, type === 'subtitles')
  })
}

test('invalid replacements never ask to discard pins or invalidate the current export', async () => {
  const { ui, questions } = await personal()
  ui.a.click()
  for (const file of [srt(''), srt('broken'), srt(new Uint8Array([255])), srt('x'.repeat(2 ** 22 + 1))]) {
    await ui.choose(ui.file, file)
    assert.match(ui.status.textContent, /unchanged/i)
    assert.equal(questions.length, 0)
    assert.equal(ui.save.disabled, false)
    assert.equal(ui.wouldWarn(), true)
  }
})

for (const fail of [false, true]) {
  test('cancelling a demo retires an older ' + (fail ? 'read error' : 'subtitle choice'), async () => {
    const { ui, questions } = await personal()
    const file = srt()
    const bytes = await file.arrayBuffer()
    let finish
    file.arrayBuffer = () => new Promise((resolve, reject) => {
      finish = () => fail ? reject(Error('late read')) : resolve(bytes)
    })
    const pending = ui.choose(ui.file, file)
    ui.a.click()
    const status = ui.status.textContent
    ui.demo.click()
    assert.equal(questions.length, 1)
    finish()
    await pending
    assert.equal(questions.length, 1)
    assert.equal(ui.status.textContent, status)
    assert.equal(ui.wouldWarn(), true)
    assert.equal(ui.save.disabled, false)
  })
}

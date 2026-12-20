// Optional offline browser tests. Run with an installed Playwright browser, as described in the README.
// Only interact through the page, native media and files. This test never imports the app.
const assert = require('node:assert/strict')
const { readFileSync } = require('node:fs')
const { join } = require('node:path')
const { pathToFileURL } = require('node:url')
const { chromium, firefox } = require('playwright')

const engine = process.argv[2] || 'chromium'
assert.ok(['chromium', 'firefox', 'chrome', 'msedge'].includes(engine))
const root = join(__dirname, '..')
const home = pathToFileURL(join(root, 'index.html')).href

async function run() {
  const channel = ['chrome', 'msedge'].includes(engine) ? engine : undefined
  const browser = await (engine === 'firefox' ? firefox : chromium).launch({ channel })
  try {
    const page = await browser.newPage({ offline: true, acceptDownloads: true })
    const failures = []
    page.on('pageerror', error => failures.push(error.message))
    page.on('request', request => {
      if (/^https?:/.test(request.url())) failures.push(request.url())
    })
    page.setDefaultTimeout(10_000)
    const timeMs = () => page.locator('#player').evaluate(video => Math.round(video.currentTime * 1000))
    const ready = () => page.waitForFunction(() => {
      const video = document.querySelector('video')
      return video.readyState >= 2 && !video.seeking && !document.querySelector('#jump').disabled
    })
    const control = id => page.locator('#' + id)
    const click = id => control(id).click()
    const text = id => control(id).textContent()
    const second = () => control('player').evaluate(v => v.textTracks[0].cues[1].startTime)

    // Two rapid presses on each pin still make exactly two edits, even while the player seeks.
    await page.goto(home)
    await ready()
    await control('first').dblclick()
    await control('last').dblclick()
    await click('middle')
    await ready()
    assert.equal(await second(), 8)
    assert.equal(await timeMs(), 8000)
    await click('undo')
    assert.equal(await second(), 9)
    await click('undo')
    assert.equal(await second(), 10)
    console.log(engine, 'rapid pins and undo passed')

    // Inspect the active native subtitle, then watch the media clock advance through playback.
    await page.goto(home + '?pin')
    await ready()
    const video = control('player')
    async function selectedRow(expected) {
      const active = await page.locator('#rows button[aria-pressed="true"]').allTextContents()
      assert.equal(active.length, 1)
      assert.match(active[0], expected)
    }
    await selectedRow(/First note/)
    await page.waitForFunction(() => {
      const track = document.querySelector('video').textTracks[0]
      return Array.from(track.activeCues || []).some(cue => cue.text === '[Second note]')
    })
    await video.evaluate(v => v.play())
    await page.waitForFunction(() => document.querySelector('video').currentTime > 8.1)
    await video.evaluate(v => v.pause())
    await page.locator('#rows button').nth(2).click()
    await selectedRow(/Second note/)
    await page.locator('#mix button', { hasText: 'Original' }).click()
    assert.match(await text('replay'), /08.420 · On time/)
    for (let repeat = 0; repeat < 3; repeat++) {
      await click('jump')
      await ready()
      assert.equal(await timeMs(), 8420)
      for (const id of ['check', 'a', 'b']) assert.equal(await control(id).isEnabled(), false)
      await click('replay')
      await page.waitForFunction(() => !document.querySelector('#a').disabled)
      await video.evaluate(v => v.pause())
    }
    await page.locator('#mix button', { hasText: 'Pinned' }).click()
    await click('jump')
    await ready()
    assert.equal(await timeMs(), 7926)
    for (const id of ['check', 'a', 'b']) assert.equal(await control(id).isDisabled(), true)
    await video.evaluate(v => { v.currentTime = 9 })
    await ready()
    await page.waitForFunction(() => !document.querySelector('#check').disabled)
    for (const id of ['check', 'a', 'b']) assert.equal(await control(id).isEnabled(), true)
    await click('listen')
    await ready()
    assert.equal(await timeMs(), 14000)
    await selectedRow(/Final bells/)
    await click('variant')
    assert.equal(await text('reading'), 'On time')
    await page.reload()
    await ready()
    assert.equal(await control('variant').isChecked(), false)
    assert.match(await text('listen'), /#4.*Without it 0 ms.*≥30 ms/)
    assert.match(await text('reading'), /494 ms early/)
    console.log(engine, 'playback, native subtitles, seeking, comparison and reload passed')

    // Switching only the fourth cue changes the omission test from a guaranteed miss to a replay.
    await page.goto(home + '?four')
    await ready()
    assert.match(await text('replay'), /#2 · 00:00:08\.000/)
    assert.match(await text('reading'), /≥404 ms.*one mark.*≥215 ms/)
    // The alternate slope can move both pins. Its download must not change the preview or next export.
    const four = readFileSync(join(root, 'docs', 'one-bad-mark.srt'), 'utf8')
    const rebalanced = four.replace('02,000 --> 00:00:02,420', '02,404 --> 00:00:02,768')
      .replace('08,000 --> 00:00:08,420', '07,596 --> 00:00:07,959')
      .replace('09,420 --> 00:00:09,840', '08,824 --> 00:00:09,188')
      .replace('15,000 --> 00:00:15,420', '13,652 --> 00:00:14,016')
    const shown = await text('rows')
    assert.match(await text('refit'), /404 ms/)
    await download('refit', 'one-bad-mark.refit.srt', rebalanced)
    assert.equal(await text('rows'), shown)
    assert.match(await page.locator('#mix [aria-pressed=true]').textContent(), /^Pinned/)
    await click('variant')
    assert.equal(await control('refit').isVisible(), false)
    assert.match(await text('listen'), /#3.*Without it 0 ms.*≥404 ms/)
    await page.reload()
    await ready()
    assert.equal(await control('variant').isChecked(), false)
    assert.match(await text('count'), /one-bad-mark/)
    // A narrow captions panel can occur on a phone or on a tablet with both columns side by side.
    // Each exercise fits in its own list, even when the error labels wrap. The page can scroll normally.
    for (const width of [280, 320, 360, 390, 740, 768, 820, 900, 925, 1024, 1280]) {
      await page.setViewportSize({ width, height: 700 })
      const panel = await page.locator('main').boundingBox()
      const check = await control('check').boundingBox()
      assert.ok(check.x + check.width <= panel.x + panel.width)
      await page.locator('#rows button').nth(2).click()
      for (const action of [null, 'variant', 'skip', 'variant', 'skip']) {
        if (action) await click(action)
        const rows = await control('rows').evaluate(list => ({
          count: list.children.length,
          overflow: list.scrollHeight - list.clientHeight,
          clipped: list.scrollWidth - list.clientWidth
        }))
        assert.deepEqual(rows, { count: 4, overflow: 0, clipped: 0 }, 'four captions at ' + width + ' px')
      }
    }
    await page.setViewportSize({ width: 1280, height: 720 })
    console.log(engine, 'four-mark edition, narrow layout and reset passed')

    // Upload bytes with a BOM, mixed line endings and position fields. Keep the video local.
    const raw = '\uFEFF03\r\n00:00:01,000 --> 00:00:02,000 X1:1.5\nFirst\r\n\r\n' +
      '04\n00:00:04,000 --> 00:00:04,500 Y2:40.25 X1:3\r\nSecond\n\n' +
      '05\n00:00:07,000 --> 00:00:08,000\nThird'
    const upload = (name, data) => control('file').setInputFiles({
      name, mimeType: 'application/x-subrip', buffer: Buffer.from(data)
    })
    await upload('edit.en.TXT', raw)
    await page.waitForFunction(() => document.querySelector('#count').textContent.includes('edit.en.TXT'))
    await control('media').setInputFiles(join(root, 'beacon.webm'))
    await ready()
    for (const [index, time, action] of [[0, 1, 'a'], [2, 7, 'b'], [1, 3.6, 'check']]) {
      await page.locator('#rows button').nth(index).click()
      await video.evaluate((v, t) => { v.currentTime = t }, time)
      await ready()
      await click(action)
    }

    // A broken import must leave BOTH downloads intact. Compare the exact bytes saved by the browser.
    await upload('bad.srt', '2\n00:61:00,000 --> 00:62:00,000\nInvalid minutes')
    await page.waitForFunction(() => document.querySelector('#status').textContent.includes('Track unchanged'))
    async function download(id, name, expected) {
      const [file] = await Promise.all([page.waitForEvent('download'), click(id)])
      assert.equal(file.suggestedFilename(), name)
      assert.deepEqual(readFileSync(await file.path()), Buffer.from(expected))
    }
    const balanced = raw.replace('01,000', '00,800').replace('02,000', '01,800')
      .replace('04,000', '03,800').replace('04,500', '04,300')
      .replace('07,000', '06,800').replace('08,000', '07,800')
    await download('save', 'edit.en.synced.srt', raw)
    await download('balance', 'edit.en.balanced.srt', balanced)

    // Handle one expected confirmation per action, before the upload or click can trigger it.
    async function replace(choose, accept) {
      const answer = page.waitForEvent('dialog').then(async dialog => {
        const type = dialog.type()
        if (accept && type === 'confirm') await dialog.accept()
        else await dialog.dismiss()
        assert.equal(type, 'confirm')
      })
      await Promise.all([answer, choose()])
    }
    await replace(() => click('demo'), false)
    await replace(() => control('media').setInputFiles(join(root, 'beacon.webm')), false)
    await replace(() => upload('replacement.srt', raw), false)
    assert.match(await text('count'), /edit\.en\.TXT/)
    assert.equal(await control('undo').isDisabled(), false)
    await download('save', 'edit.en.synced.srt', raw)
    await download('balance', 'edit.en.balanced.srt', balanced)
    console.log(engine, 'cancelled replacements preserved both downloads and pin history')

    // Forgetting one observation after a rejected import cannot change the user's pinned result.
    await click('skip')
    assert.match(await text('rows'), /Excluded/)
    await control('check').click({ modifiers: ['Shift'] })
    assert.equal(await control('skip').isDisabled(), true)
    assert.equal(await control('balance').isVisible(), false)
    assert.doesNotMatch(await text('reading'), /excluded/)
    await download('save', 'edit.en.synced.srt', raw)
    await click('check')
    assert.equal(await control('balance').isVisible(), true)
    await download('balance', 'edit.en.balanced.srt', balanced)
    const remove = page.getByRole('button', { name: 'Delete check', exact: true })
    await remove.focus()
    await page.keyboard.press('Enter')
    assert.equal(await remove.isDisabled(), true)
    assert.equal(await control('balance').isVisible(), false)
    await download('save', 'edit.en.synced.srt', raw)
    await click('check')
    await download('balance', 'edit.en.balanced.srt', balanced)
    console.log(engine, 'Shift and keyboard deletion, restore and re-export passed')
    // Two languages often share the full interval. They must remain separate native and exported cues.
    const timing = '00:00:01,000 --> 00:00:02,000'
    const simultaneous = '1\n' + timing + '\nHello\n\n2\n' + timing + '\nBonjour'
    await replace(() => upload('together.srt', simultaneous), true)
    await page.waitForFunction(() => document.querySelector('#count').textContent.includes('together.srt'))
    await ready()
    assert.equal(await page.locator('#rows button').count(), 2)
    await video.evaluate(v => { v.currentTime = 1.5 })
    await ready()
    await page.waitForFunction(() => document.querySelector('video').textTracks[0].activeCues.length === 2)
    const both = await video.evaluate(v => Array.from(v.textTracks[0].activeCues, cue => cue.text).sort())
    assert.deepEqual(both, ['Bonjour', 'Hello'])
    await click('a')
    assert.equal(await video.evaluate(v => v.textTracks[0].cues.length), 2)
    const shifted = simultaneous.replaceAll(timing, '00:00:01,500 --> 00:00:02,500')
    await download('save', 'together.synced.srt', shifted)
    await replace(() => control('media').setInputFiles(join(root, 'beacon.webm')), true)
    await ready()
    assert.equal(await video.evaluate(v => v.textTracks[0].cues.length), 2)
    assert.equal(await control('save').isDisabled(), true)
    console.log(engine, 'two simultaneous native captions and their exported bytes passed')

    // The fresh video reset both pins. The only remaining manual work is a check we can erase.
    const armed = () => page.evaluate(() => typeof window.onbeforeunload === 'function')
    assert.equal(await armed(), false)
    await click('check')
    await click('skip')
    assert.equal(await armed(), true)
    await control('check').click({ modifiers: ['Shift'] })
    assert.equal(await armed(), false)
    assert.equal(await control('skip').isDisabled(), true)
    assert.doesNotMatch(await text('reading'), /excluded/)
    console.log(engine, 'deleting the last personal check cleared the exit warning')

    // Start with a check only. Two pins then make three different, byte-verifiable downloads possible.
    const timings = (a, b, c, d, e, f) => '\uFEFF1\r\n00:00:00,' + a + '-->00:00:00,' + b + ' X1:2.5\nA\n\n' +
      '2\n00:00:00,' + c + ' --> 00:00:00,' + d + '\nB\r\n\r\n3\r00:00:00,' + e + '\t-->\t00:00:00,' + f + '\rC'
    const input = timings('000', '050', '100', '150', '200', '250')
      .replace('00:00:00,000', '0:00:00.000').replace('00:00:00,250', '0:00:00.250')
    await upload('clock.refit.srt', input)
    await page.waitForFunction(() => document.querySelector('#count').textContent.includes('clock.refit.srt'))
    await ready()
    async function mark(index, time, id) {
      await page.locator('#rows button').nth(index).click()
      await video.evaluate((v, t) => { v.currentTime = t }, time)
      await ready()
      assert.equal(await timeMs(), Math.round(time * 1000))
      await click(id)
    }
    await mark(2, 0.32, 'check')
    await video.evaluate(v => { v.currentTime = 0 })
    await ready()
    await click('near')
    await selectedRow(/01.*A/)
    assert.equal(await control('save').isDisabled(), true)
    await mark(0, 0.1, 'a')
    await mark(1, 0.2, 'b')
    assert.match(await text('refit'), /5 ms/)
    await upload('joined.srt', '1\n0:00:01.000 --> 0:00:02.000\nA\n2\n0:00:03.000 => 0:00:04.000\nB')
    await page.waitForFunction(() => document.querySelector('#status').textContent.includes('Missing blank'))
    const best = timings('095', '150', '205', '260', '315', '370')
    const pinned = timings('100', '150', '200', '250', '300', '350')
    await download('save', 'clock.synced.srt', pinned)
    await download('balance', 'clock.balanced.srt', timings('110', '160', '210', '260', '310', '360'))
    await download('refit', 'clock.refit.srt', best)
    await download('save', 'clock.synced.srt', pinned)
    await page.locator('#rows button').nth(2).click()
    await click('skip')
    assert.equal(await control('refit').isVisible(), false)
    await click('skip')
    await download('refit', 'clock.refit.srt', best)
    await replace(() => upload('result.srt', best), true)
    await ready()
    await page.waitForFunction(() => document.querySelector('#count').textContent.includes('result.srt'))
    assert.equal(await control('refit').isVisible(), false)
    for (const [index, time] of ['095', '205', '315'].entries()) {
      assert.ok((await page.locator('#rows button').nth(index).textContent()).includes('00:00:00.' + time))
    }
    console.log(engine, 'standalone checks, all three downloads and verified 5 ms re-import passed')
    assert.deepEqual(failures, [])
    console.log(engine, 'local import, failed replacement, byte-exact downloads and offline use passed')
  } finally {
    await browser.close()
  }
}

run().catch(error => {
  console.error(error)
  process.exitCode = 1
})

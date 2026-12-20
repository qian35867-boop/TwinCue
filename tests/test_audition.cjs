// Offline end-to-end tests. No app imports, mocks, network access or synthetic video.
const assert = require('node:assert/strict')
const { readFileSync } = require('node:fs')
const { resolve } = require('node:path')
const { pathToFileURL } = require('node:url')
const { chromium, firefox } = require('playwright')
const channel = process.argv[2] || 'chromium'
const root = resolve(__dirname, '..')
const home = pathToFileURL(resolve(root, 'index.html')).href

// Independent clock reader for the test's exports. Read only the start and end of each SRT range.
function timestamps(text) {
  const stamp = str => {
    const [hours, minutes, seconds, ms] = str.split(/[:,]/).map(Number)
    return ((hours * 60 + minutes) * 60 + seconds) * 1000 + ms
  }
  return text.trim().split(/\r?\n\r?\n/).map(block => block.split(/\r?\n/)[1].split(' --> ').map(stamp))
}

async function main() {
  const engine = channel === 'firefox' ? firefox : chromium
  const browser = await engine.launch(['chrome', 'msedge'].includes(channel) ? { channel } : {})
  try {
    const page = await browser.newPage({ acceptDownloads: true, offline: true })
    const issues = []
    page.setDefaultTimeout(8000)
    page.on('pageerror', e => issues.push(e.message))
    page.on('request', req => {
      if (/^https?:/.test(req.url())) issues.push(req.url())
    })

    const video = page.locator('#player')
    const button = name => page.locator('#mix button').filter({ hasText: name })
    const active = () => page.locator('#mix [aria-pressed=true]').allTextContents()
    const click = id => page.locator('#' + id).click()
    const row = i => page.locator('#rows button').nth(i - 1)
    const ready = () => page.waitForFunction(() => {
      const v = document.querySelector('video')
      return !v.seeking && v.readyState >= 2 && !document.querySelector('#jump').disabled
    })
    const spans = () => video.evaluate(v => [...v.textTracks[0].cues].map(c =>
      [Math.round(c.startTime * 1000), Math.round(c.endTime * 1000)]))
    const seek = async ms => {
      await video.evaluate((v, t) => {
        v.pause()
        v.currentTime = t / 1000
      }, ms)
      await ready()
    }
    const save = async id => {
      const [download] = await Promise.all([page.waitForEvent('download'), click(id)])
      assert.equal(await download.failure(), null)
      return { name: download.suggestedFilename(), bytes: readFileSync(await download.path()) }
    }
    const checkFrame = async (mode, expected) => {
      await button(mode).click()
      assert.equal((await active()).length, 1)
      assert.ok((await active())[0].startsWith(mode))
      await page.waitForFunction(want => {
        const v = document.querySelector('video')
        const t = v.textTracks[0]
        return v.textTracks.length === 1 && t.mode === 'showing' &&
          t.activeCues && t.activeCues.length === want
      }, expected)
    }
    await page.goto(home + '?four')
    await ready()
    const plans = [
      ['Pinned', 'save', 'synced', 462],
      ['Shift', 'balance', 'balanced', 446],
      ['Best fit', 'refit', 'refit', 404]
    ]
    const baseline = await save('save')
    const sound = [2000, 8000, 8420, 14000]
    assert.deepEqual(await active(), ['Pinned · 462 ms'])
    // Distinguish a 16 ms shift and a different slope using the browser's own active captions.
    await seek(2200)
    await checkFrame('Pinned', 1)
    await checkFrame('Shift', 1)
    await checkFrame('Best fit', 0)
    await checkFrame('Pinned', 1)
    assert.equal(await video.evaluate(v => v.paused), true)
    assert.equal(await video.evaluate(v => Math.round(v.currentTime * 1000)), 2200)

    for (const [mode, id, suffix, max] of plans) {
      await button(mode).click()
      const track = await spans()
      assert.equal(track.length, 4)
      assert.equal(Math.max(...track.map(([start], i) => Math.abs(start - sound[i]))), max)
      const file = await save(id)
      assert.equal(file.name, 'one-bad-mark.' + suffix + '.srt')
      assert.deepEqual(timestamps(file.bytes.toString('utf8')), track)
      assert.deepEqual((await save('save')).bytes, baseline.bytes)
      assert.deepEqual(await active(), [mode + ' · ' + max + ' ms'])
      for (let i = 0; i < 4; i++) {
        await row(i + 1).click()
        const error = track[i][0] - sound[i]
        const label = error ? Math.abs(error) + ' ms ' + (error < 0 ? 'early' : 'late') : 'On time'
        assert.ok((await page.locator('#replay').textContent()).endsWith(label))
        await click('jump')
        await ready()
        const landing = await video.evaluate(v => Math.round(v.currentTime * 1000))
        assert.ok(Math.abs(landing - track[i][0]) < 5, mode + ' landing ' + landing)
        assert.equal(await page.locator('#a').isDisabled(), true)
      }
    }
    // Rehearse a pin. All three corrections must start the clip at the same *heard* reference.
    await row(1).click()
    for (const [mode] of plans) {
      await button(mode).click()
      await seek(18000)
      await video.evaluate(v => {
        v.addEventListener('seeking', () => { v.replayStart = v.currentTime }, { once: true })
      })
      await click('replay')
      await page.waitForFunction(() => {
        const v = document.querySelector('video')
        return !v.paused && !v.seeking && v.currentTime > 1.05 && v.currentTime < 2.5
      })
      const start = await video.evaluate(v => v.replayStart)
      assert.ok(Math.abs(start - 1) < 0.12, 'Replay from one second. Heard ' + start)
    }

    // Record real media events around nine transitions. A playhead reset, restart or rate change fails.
    await video.evaluate(v => {
      v.transitions = []
      for (const name of ['pause', 'play', 'seeking', 'loadstart', 'ratechange', 'volumechange']) {
        v.addEventListener(name, () => v.transitions.push(name))
      }
    })
    let last = await video.evaluate(v => v.currentTime)
    const from = last
    for (const [mode] of [...plans, ...plans, ...plans]) {
      await button(mode).click()
      const state = await video.evaluate(v => [v.paused, v.playbackRate, v.muted, v.currentTime, v.transitions])
      assert.deepEqual(state.slice(0, 3), [false, 1, false])
      assert.deepEqual(state[4], [])
      assert.ok(state[3] >= last)
      last = state[3]
    }
    assert.ok(last > from)
    assert.deepEqual((await save('save')).bytes, baseline.bytes)
    await click('undo')
    assert.equal(await button('Best fit').count(), 0)
    assert.equal(await button('Shift').count(), 0)
    assert.equal(await page.locator('#save').isDisabled(), true)
    assert.deepEqual(await active(), ['Original'])
    assert.deepEqual(issues, [])
    console.log(channel + ' offline: native cues, three matching downloads, replay, continuous playback and undo passed.')
  } finally {
    await browser.close()
  }
}

main().catch(err => {
  console.error(err)
  process.exitCode = 1
})

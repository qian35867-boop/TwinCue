// A test double for the page, video player, text track and download sink.
// Load the application scripts in the same order as index.html. No test code ships to the browser.
const assert = require('node:assert/strict')
const { readFileSync } = require('node:fs')
const { join } = require('node:path')
const { runInNewContext } = require('node:vm')

const source = name => readFileSync(join(__dirname, '..', name), 'utf8')
const html = source('index.html')
const captions = '8\r\n00:00:03,000 --> 00:00:04,000\r\nFirst\r\n\r\n9\r\n00:00:10,000 --> 00:00:12,000\r\nLast\r\n'
const clip = new File(['dummy'], 'clip.webm')
const srt = (text = captions) => new File([text], 'trial.SRT')
const spans = cues => cues.map(c => [c.start, c.end])

function studio(search = '', math = Math, restored = [], confirm = () => true) {
  const nodes = {}, blobs = new Map(), downloads = [], cleanup = []
  let serial = 0
  const url = {
    createObjectURL(value) {
      assert.ok(value instanceof Blob, 'Expected a video File or exported subtitle Blob')
      const key = 'blob:fixture/' + ++serial
      blobs.set(key, value)
      return key
    },
    revokeObjectURL(key) { blobs.delete(key) }
  }

  // Click behaves like the real disabled controls. Save the blob the link points to when it is clicked.
  function node(tag) {
    return {
      tag, children: [], textContent: '', attributes: {}, style: {}, disabled: false, checked: false, value: '',
      className: '',
      append(...children) { this.children.push(...children) },
      add(option) { this.children.push(option) },
      scrollIntoView(options) { this.scrolled = options.block },
      replaceChildren(...children) { this.children = children },
      get lastChild() { return this.children.at(-1) },
      set ariaPressed(value) { this.attributes['aria-pressed'] = String(value) },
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

  // Tests can deliver media events out of order, independently of player.load().
  const track = {
    cues: [],
    addCue(cue) { this.cues.push(cue) },
    removeCue(cue) { this.cues.splice(this.cues.indexOf(cue), 1) }
  }
  const player = Object.assign(nodes.player, {
    leftOnLoad: [],
    addTextTrack() { return track },
    pause() { this.paused = true },
    play() {
      this.paused = false
      this.onplaying?.({ type: 'playing' })
      return Promise.resolve()
    },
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
  const sandbox = {
    confirm, document, history, Math: math, location: { search }, VTTCue: Cue, Option, URL: url, Blob, TextDecoder,
    setTimeout: fn => cleanup.push(fn)
  }
  sandbox.window = sandbox
  for (const id of restored) nodes[id].checked = true
  runInNewContext(source('sync.js') + '\n' + source('examples.js') + '\n' + source('studio.js'), sandbox)

  function wouldWarn() {
    const event = new Event('beforeunload', { cancelable: true })
    sandbox.onbeforeunload?.(event)
    return event.defaultPrevented
  }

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
  function tab(name) {
    return nodes.mix.children.find(button => button.textContent.split(' · ')[0] === name)
  }

  function audition(name) {
    const button = tab(name)
    assert.ok(button, 'Expected a live preview for ' + name)
    button.click()
    assert.equal(button.attributes['aria-pressed'], 'true')
  }
  return {
    ...nodes, history, flash, ready, choose, wouldWarn, tab, audition,
    track,
    downloads, blobs, cleanup
  }
}

module.exports = { studio, captions, clip, srt, spans }

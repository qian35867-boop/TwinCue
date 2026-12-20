// Static distribution checks, separate from playback tests.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { readFileSync, readdirSync, statSync } = require('node:fs')
const { resolve } = require('node:path')
const file = name => resolve(__dirname, '..', name)
const text = name => readFileSync(file(name), 'utf8')
const html = text('index.html')

test('the offline entry point loads local assets and three classic scripts in order', () => {
  const refs = Array.from(html.matchAll(/\b(?:src|href)="([^"]+)"/g), m => m[1])
  assert.deepEqual(refs.filter(s => s.endsWith('.js')), ['sync.js', 'examples.js', 'studio.js'])
  assert(refs.includes('style.css'))
  for (const ref of refs) {
    if (ref === '?four' || ref === '?pin') continue // Query on the same offline entry point.
    assert.match(ref, /^[\w-]+\.(?:js|css|svg)$/)
    assert(statSync(file(ref)).size > 0)
  }
  assert.doesNotMatch(html, /type="module"|<base|<form/i)
  assert.doesNotMatch(text('style.css'), /@import|url\s*\(/i)
  const media = readFileSync(file('beacon.webm'))
  assert.equal(media.readUInt32BE(), 0x1a45dfa3)
  assert(media.includes(Buffer.from('V_VP9')))
  assert(media.includes(Buffer.from('A_OPUS')))
  assert(text('studio.js').includes("'beacon.webm'"))
})

test('all controls used by the controller exist once and SVGs are static vector artwork', () => {
  const ids = Array.from(html.matchAll(/\bid="([^"]+)"/g), m => m[1])
  assert.equal(ids.length, new Set(ids).size)
  for (const [, id] of text('studio.js').matchAll(/\$\('([^']+)'\)/g)) assert(ids.includes(id), id)
  for (const path of ['mark.svg', ...readdirSync(file('icons')).map(name => 'icons/' + name)]) {
    const svg = text(path)
    assert.match(svg, /<svg .*viewBox=/)
    assert.doesNotMatch(svg, /<script|<style|<foreignObject|href=|\bon\w+=|url\(/i)
  }
})

test('the current film, historical recordings and example SRTs stay outside the app', () => {
  const historical = ['timing', 'check', 'listen', 'limit', 'tour', 'marks', 'contrast', 'recheck']
  for (const name of ['audition', ...historical]) {
    const movie = readFileSync(file('docs/' + name + '.mp4'))
    assert.equal(movie.toString('ascii', 4, 8), 'ftyp')
    assert(movie.includes(Buffer.from('avc1')) && movie.includes(Buffer.from('mp4a')))
    assert(movie.indexOf('moov') > 0 && movie.indexOf('moov') < movie.indexOf('mdat'))
    if (name === 'audition') continue
    const still = readFileSync(file('docs/' + name + '.png'))
    assert.deepEqual([still.readUInt32BE(16), still.readUInt32BE(20)], [1280, 720])
  }
  const subtitles = readdirSync(file('docs')).filter(name => name.endsWith('.srt'))
  assert.equal(subtitles.length, 6)
  for (const name of subtitles) assert.ok(require('../sync').readSrt(text('docs/' + name)).cues.length)
  for (const source of ['index.html', 'style.css', 'studio.js', 'examples.js', 'sync.js']) {
    assert.doesNotMatch(text(source), /docs\/|\bfetch\s*\(|XMLHttpRequest|WebSocket|sendBeacon/)
  }
})

test('the uninitialized page has no actionable calibration controls', () => {
  assert.match(html, /<input [^>]*id="skip"[^>]*\bdisabled\b/)
  assert.match(html, /<aside\b[^>]*id="steps"[^>]*\bhidden\b/)
  for (const id of ['a', 'b', 'save', 'balance', 'refit', 'undo', 'reset', 'back', 'ahead', 'jump', 'near', 'check', 'del-check']) {
    const [tag] = html.match(new RegExp('<button[^>]*id="' + id + '"[^>]*>'))
    assert.match(tag, /\bdisabled\b/, id)
  }
  for (const id of ['listen', 'replay', 'balance', 'refit']) {
    const [tag] = html.match(new RegExp('<button[^>]*id="' + id + '"[^>]*>'))
    assert.match(tag, /\bhidden\b/, id)
  }
})

test('reserve the logo, native timeline and clock and keep long cue text inside its row', () => {
  const css = text('style.css')
  const [logo] = html.match(/<img[^>]*src="mark.svg"[^>]*>/)
  for (const key of ['width', 'height']) {
    const px = text('mark.svg').match(new RegExp(key + '="(\\d+)"'))[1]
    assert(logo.includes(key + '="' + px + '"'))
  }
  // The logo is the only page image. The target icon is used only by the written example.
  assert.equal(html.match(/<img\b/g).length, 1)
  assert.deepEqual(readdirSync(file('icons')), ['locate.svg'])
  assert.match(text('docs/experiments.md'), /\.\.\/icons\/locate\.svg/)
  assert.match(html, /<video id="player" controls playsinline preload="auto">/)
  assert.match(html, /id="clock" role="timer"/)
  assert.match(html, /id="rows" role="group" aria-label="Cue list"/)
  assert.doesNotMatch(html, /\sstyle="/)
  assert.match(css, /#clock\s*\{[^}]*min-width:\s*12ch\b/)
  assert.match(css, /#rows\s*\{[^}]*align-content:\s*start/)
  assert.match(css, /#rows button\s*\{[^}]*overflow-wrap:\s*anywhere/)
})

test('only a held pin or demo button gets extra release space, with native click activation', () => {
  const css = text('style.css')
  const release = css.match(/:is\(#pins, #steps\) button:enabled:active::after\s*\{([^}]+)}/)[1]
  assert.match(release, /position:\s*absolute/)
  assert.match(release, /inset:\s*-6px/)
  assert.match(css, /^\*\s*\{[^}]*touch-action:\s*manipulation/m)
  assert.match(css, /^button, header :is\(label, a\)\s*\{[^}]*position:\s*relative/m)
  assert.doesNotMatch(text('studio.js'), /pointerdown|mousedown|touchstart|setPointerCapture/i)
  for (const id of ['a', 'b', 'first', 'last', 'middle']) {
    assert.match(html, new RegExp('<button id="' + id + '"'))
  }
})

test('the two calibration buttons stay level when a five-digit cue number wraps', () => {
  const css = text('style.css')
  // The flex row keeps its default stretch. Check that no alignment override breaks it.
  assert.match(css, /#pins\s*\{[^}]*display:\s*flex\b/)
  const rules = css.replace(/\/\*[\s\S]*?\*\//g, '')
  for (const [, selectors, declarations] of rules.matchAll(/([^{}]+)\{([^{}]*)}/g)) {
    const targets = selectors.split(',').map(selector => selector.trim())
    if (targets.includes('#pins')) assert.doesNotMatch(declarations, /align-items:/)
    if (targets.includes('button') || targets.includes('#pins button')) {
      assert.doesNotMatch(declarations, /align-self:/)
    }
  }
  assert.match(css, /#pins button\s*\{[^}]*flex:\s*1\b/)
})

test('keyboard order starts with the guided example and includes live choices and manual timing', () => {
  const names = ['first', 'last', 'middle', 'cut', 'mix', 'replay', 'listen', 'jump', 'near', 'rows',
    'check', 'del-check', 'skip', 'undo', 'reset', 'a', 'b', 'balance', 'refit', 'save']
  const order = names.map(id => html.indexOf('id="' + id + '"'))
  assert.ok(order.every((pos, i) => pos > 0 && (!i || pos > order[i - 1])))
  assert.doesNotMatch(html, /tabindex|<details/i)
  assert.match(html, /<nav aria-label="Live preview" id="mix">/)
  assert.match(html, /id="save" disabled>Export pinned SRT/)
})

test('the README uses current local screenshots and offers a local listening exercise', () => {
  for (const name of ['studio', 'refit']) {
    const image = readFileSync(file('docs/' + name + '.png'))
    assert.deepEqual([image.readUInt32BE(16), image.readUInt32BE(20)], [1280, 720])
    assert.ok(text('README.md').includes('(docs/' + name + '.png)'))
  }
  assert.ok(text('README.md').includes('(docs/refit.png)](docs/audition.mp4)'))
})

test('all guides link to bundled files, valid headings, permitted query strings and every film', () => {
  const movies = new Set()
  for (const guide of ['README.md', 'docs/experiments.md', 'docs/reading.md']) {
    for (const [, link] of text(guide).matchAll(/\]\(([^)]+)\)/g)) {
      if (link.startsWith('https://')) continue
      const [path, anchor] = link.split('#')
      const [name, query] = path.split('?')
      const target = name ? resolve(file(guide), '..', name) : file(guide)
      assert.ok(statSync(target).isFile(), link)
      if (query) {
        assert.equal(target, file('index.html'))
        assert.ok(['pin', 'four'].includes(query))
      }
      if (name.endsWith('.mp4')) movies.add(target)
      if (!anchor || !target.endsWith('.md')) continue
      const headings = Array.from(text(target).matchAll(/^#+ (.+)$/gm), match =>
        match[1].toLowerCase().replace(/[?,]/g, '').replaceAll(' ', '-'))
      assert.ok(headings.includes(anchor), link)
    }
  }
  const bundled = readdirSync(file('docs')).filter(name => name.endsWith('.mp4')).map(name => file('docs/' + name))
  assert.deepEqual([...movies].sort(), bundled.sort())
})

test('each source link opens the named function, handler or test', () => {
  const targets = [
    ["Pin buttons", "studio.js", "const actions ="],
    ["New session", "studio.js", "function load("],
    ["Review choices", "studio.js", "function review("],
    ["Recheck action", "studio.js", "bind($('listen')"],
    ["Omission costs", "sync.js", "const omit ="],
    ["Pin example", "tests/proof.test.js", "test('cue 3 misses by 494"],
    ["Nearest cue", "studio.js", "$('near').onclick"],
    ["Download handler", "studio.js", "function exportSrt("],
    ["SRT switch", "studio.js", "for (const [box, pair]"],
    ["Interval test", "tests/test_speed_window.js", "function speedWindow("],
    ["All omissions", "tests/proof.test.js", "test('both files"],
    ["Export check", "tests/proof.test.js", "test('the report changes"],
    ["the data types", "sync.js", "@typedef {{start: number, end: number}} Span"],
    ["the report fields", "sync.js", "@typedef {object} TimingReport"],
    ["Timing examples", "examples.js", "const trials ="],
    ["Private files", "tests/audition.test.js", "test('the same choice of plans"],
    ["readSrt", "sync.js", "function readSrt("],
    ["calibrate", "sync.js", "function calibrate("],
    ["bestClock", "sync.js", "function bestClock("],
    ["analyzeTiming", "sync.js", "function analyzeTiming("],
    ["serialize", "sync.js", "function serialize("],
    ["update", "studio.js", "function update("],
    ["record", "studio.js", "function record("],
    ["select", "studio.js", "function select("],
    ["preview", "studio.js", "function preview("],
    ["drawRow", "studio.js", "function drawRow("]
  ]
  const readme = text('README.md')
  const links = [...readme.matchAll(/\[([^\]]+)\]\(([\w./-]+\.js)#L(\d+)\)/g)]
  assert.equal(links.length, targets.length)
  for (const [label, path, fragment] of targets) {
    const result = links.find(([, name, file]) => name === label && file === path)
    assert.ok(result, label)
    const line = Number(result[3])
    assert.ok(text(path).split('\n')[line - 1]?.includes(fragment), label + ' in ' + path + ' line ' + line)
  }
})

test('both examples open in their own tab without giving that tab control of the editor', () => {
  const links = Array.from(html.matchAll(/<a href="(\?\w+)" target="_blank">([^<]+)<\/a>/g), m => m.slice(1))
  assert.deepEqual(links, [['?four', 'Compare 3'], ['?pin', 'Can one bad pin explain the drift?']])
  assert.doesNotMatch(html, /rel="opener"/)
})

test('every session initializes both SRT switches and restores exclusion from the selected mark only', () => {
  for (const id of ['variant', 'cut', 'skip']) {
    const [input] = html.match(new RegExp('<input[^>]*id="' + id + '"[^>]*>'))
    assert.match(input, /type="checkbox"/)
    assert.doesNotMatch(input, /\bchecked\b/)
  }
  assert.match(html, /<aside id="challenge" hidden>/)
  // Firefox can restore dynamic checkbox state. editions.test.js also verifies an actual restored session.
  assert.match(text('studio.js'), /set\(box, \{ checked: false/)
  assert.match(text('studio.js'), /\$\('skip'\)\.checked = !!m\?\.skip/)
})

// Treat the two README calculations as executable examples. Supply the public timing model only.
test('the two README calculations print the exact outputs shown to readers', () => {
  const { runInNewContext } = require('node:vm')
  const { format } = require('node:util')
  const model = require('../sync')
  const guide = text('README.md')
  const examples = Array.from(guide.matchAll(/\x60{3}js\n([\s\S]+?)\n\x60{3}\s+Expect \x60([^\x60]+)\x60/g))
  assert.equal(examples.length, 2)
  for (const [, source, expected] of examples) {
    const output = []
    runInNewContext(source, {
      require(name) {
        assert.equal(name, './sync')
        return model
      },
      console: { log: (...args) => output.push(format(...args)) }
    }, { timeout: 1000 })
    assert.deepEqual(output, [expected])
  }
})

test('both guides provide local paths to the examples, comparison and proof', () => {
  for (const name of ['README.md', 'docs/experiments.md']) {
    const guide = text(name)
    const home = name === 'README.md' ? 'index.html' : '../index.html'
    const film = name === 'README.md' ? 'docs/audition.mp4' : 'audition.mp4'
    assert.ok(guide.includes('](' + home + '?four)'))
    assert.ok(guide.includes('](' + home + '?pin)'))
    assert.ok(guide.includes('](' + film + ')'))
    assert.ok(guide.includes('node --test tests/proof.test.js'))
    assert.ok(guide.includes('**Exclude**'))
  }
})

// Static distribution checks, separate from playback tests.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { readFileSync, readdirSync, statSync } = require('node:fs')
const { resolve } = require('node:path')
const file = name => resolve(__dirname, '..', name)
const text = name => readFileSync(file(name), 'utf8')
const html = text('index.html')

test('the offline entry point loads local assets and both classic scripts in order', () => {
  const refs = Array.from(html.matchAll(/\b(?:src|href)="([^"]+)"/g), m => m[1])
  assert.deepEqual(refs.filter(s => s.endsWith('.js')), ['sync.js', 'studio.js'])
  assert(refs.includes('style.css'))
  for (const ref of refs) {
    if (ref === '?four' || ref === '?pin') continue // Query on the same offline entry point.
    assert.match(ref, /^(?:(?:icons\/)?[\w-]+\.(?:js|css|svg)|docs\/tour\.mp4)$/)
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

test('the eight films and the optional SRTs are documentation only', () => {
  for (const name of ['timing', 'check', 'listen', 'limit', 'tour', 'marks', 'contrast', 'recheck']) {
    const movie = readFileSync(file('docs/' + name + '.mp4'))
    assert.equal(movie.toString('ascii', 4, 8), 'ftyp')
    assert(movie.includes(Buffer.from('avc1')) && movie.includes(Buffer.from('mp4a')))
    assert(movie.indexOf('moov') > 0 && movie.indexOf('moov') < movie.indexOf('mdat'))
    const still = readFileSync(file('docs/' + name + '.png'))
    assert.deepEqual([still.readUInt32BE(16), still.readUInt32BE(20)], [1280, 720])
  }
  // The offline-friendly link is optional. Opening it must leave the edit in the original tab.
  const demoFilm = '<a href="docs/tour.mp4" target="_blank">15s sync demo</a>'
  assert.ok(html.includes(demoFilm))
  assert.doesNotMatch(html.replace(demoFilm, '') + text('studio.js') + text('sync.js') + text('style.css'), /docs\//)
})

test('the uninitialized page has no actionable calibration controls', () => {
  assert.match(html, /<input [^>]*id="skip"[^>]*\bdisabled\b/)
  assert.match(html, /<aside\b[^>]*id="steps"[^>]*\bhidden\b/)
  for (const id of ['a', 'b', 'save', 'balance', 'refit', 'listen', 'undo', 'reset', 'back', 'ahead', 'jump', 'near', 'check', 'del-check', 'next']) {
    const tag = html.match(new RegExp('<button[^>]*id="' + id + '"[^>]*>'))[0]
    assert.match(tag, /\bdisabled\b/, id)
  }
})

test('reserve logo and clock space and keep a five-digit measurement button on one line', () => {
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
  assert.match(html, /<input id="scrub" type="range" aria-label="Seek in video" disabled>/)
  assert.match(css, /#scrub[^{]*\{[^}]*width:\s*100%/)
  assert.match(html, /id="clock" role="timer"/)
  assert.match(html, /id="rows" role="group" aria-label="Cue list"/)
  assert.deepEqual(html.match(/\sstyle="[^"]*"/g), [' style="float: right"'])
  // Mark sound #12000 becomes Pinned #12000 on click. A line break would move both pin targets.
  assert.match(css, /#check[^{]*\{[^}]*white-space:\s*nowrap\b/)
  assert.match(css, /#clock\s*\{[^}]*min-width:\s*12ch\b/)
})

test('only a held pin or demo button gets extra release space, with native click activation', () => {
  const css = text('style.css')
  const release = css.match(/:is\(#pins, #steps\) button:enabled:active::after\s*\{([^}]+)}/)[1]
  assert.match(release, /position:\s*absolute/)
  assert.match(release, /inset:\s*-6px/)
  assert.match(css, /^\*\s*\{[^}]*touch-action:\s*manipulation/m)
  assert.match(css, /^button, header label\s*\{[^}]*position:\s*relative/m)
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

test('keyboard reading order matches the four labeled demo steps and exposes a native manual disclosure', () => {
  const order = ['first', 'last', 'middle', 'cut'].map(id => html.indexOf('id="' + id + '"'))
  assert.ok(order.every((pos, i) => pos > 0 && (!i || pos > order[i - 1])))
  assert.doesNotMatch(html, /tabindex/i)
  assert.match(html, /<details id="manual">\s*<summary>Manual timing<\/summary>/)
  const details = html.split('<details id="manual">')[1].split('</details>')[0]
  for (const id of ['a', 'b', 'next', 'check']) assert(details.includes('id="' + id + '"'))
  for (const id of ['undo', 'reset', 'reading', 'save', 'balance', 'refit']) assert(!details.includes('id="' + id + '"'))
})

test('the live preview in the README links directly to the studio and uses a local screenshot', () => {
  const screenshot = readFileSync(file('docs/studio.png'))
  assert.deepEqual([screenshot.readUInt32BE(16), screenshot.readUInt32BE(20)], [1280, 720])
  assert.ok(text('README.md').includes('(docs/studio.png)](https://qian35867-boop.github.io/TwinCue/)'))
})

test('all guides link to bundled files, working section headings and optional media', () => {
  const base = 'https://qian35867-boop.github.io/TwinCue/'
  const movies = new Set()
  for (const guide of ['README.md', 'docs/experiments.md', 'docs/reading.md']) {
    for (const [, link] of text(guide).matchAll(/\]\(([^)]+)\)/g)) {
      if (link.startsWith(base + 'docs/')) {
        const movie = link.slice(base.length)
        assert.ok(statSync(file(movie)).isFile(), link)
        movies.add(movie)
      }
      if (link.startsWith('https://')) continue
      const [name, anchor] = link.split('#')
      const target = name ? resolve(file(guide), '..', name) : file(guide)
      assert.ok(statSync(target).isFile(), link)
      if (!anchor || !target.endsWith('.md')) continue
      const headings = Array.from(text(target).matchAll(/^#+ (.+)$/gm), match =>
        match[1].toLowerCase().replace(/[?,]/g, '').replaceAll(' ', '-'))
      assert.ok(headings.includes(anchor), link)
    }
  }
  const bundled = readdirSync(file('docs')).filter(name => name.endsWith('.mp4')).map(name => 'docs/' + name)
  assert.deepEqual([...movies].sort(), bundled.sort())
})

test('each step in the code walkthrough opens the described line', () => {
  const targets = new Map([
    ['Pin buttons', 'const actions ='],
    ['Bound calculation', 'function minimumMiss'],
    ['Review action', "bind($('limit')"],
    ['Recheck action', "bind($('listen')"],
    ['Omission costs', 'const omit ='],
    ['Pin example', "test('cue 3 misses by 494"],
    ['Nearest and gap', "$('near').onclick"],
    ['Download handler', "function exportSrt("],
    ['SRT switch', 'for (const [box, pair]'],
    ['Interval test', 'function speedWindow('],
    ['All omissions', "test('both files"],
    ['Export check', "test('the report changes"],
    ['the data types', '@typedef {{start: number, end: number}} Span'],
    ['the report fields', '@typedef {object} TimingReport']
  ])
  const locations = text('README.md').matchAll(/\[([^\]]+)\]\(([\w./-]+\.js)#L(\d+)\)/g)
  const seen = new Set()
  for (const [, name, path, line] of locations) {
    const declaration = targets.get(name) || 'function ' + name + '('
    const source = text(path).split('\n')[Number(line) - 1]
    assert.ok(source?.includes(declaration), name + ' in ' + path + ' line ' + line)
    seen.add(name)
  }
  for (const name of [...targets.keys(), 'update', 'calibrate', 'select', 'renderTiming', 'analyzeTiming', 'serialize']) {
    assert.ok(seen.has(name), name)
  }
})

test('both four-mark exercises open their own local file in a separate tab', () => {
  assert.equal(html.match(/href="\?pin"/g)?.length, 1)
  assert.match(html, /<a href="\?pin" target="_blank">Pin example<\/a>/)
  assert.equal(html.match(/href="\?four"/g)?.length, 1)
  assert.match(html, /<a href="\?four" target="_blank">4-mark test<\/a>/)
  assert.doesNotMatch(html, /rel="opener"/)
})

test('a new page cannot restore edition switches from a previous visit', () => {
  for (const id of ['variant', 'third', 'cut']) {
    const control = html.match(new RegExp('<input[^>]*id="' + id + '"[^>]*>'))[0]
    assert.match(control, /autocomplete="off"/)
    assert.doesNotMatch(control, /\bchecked\b/)
  }
  assert.match(html, /<aside id="challenge" hidden>/)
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

test('both guides open the exercise and its film at their published addresses', () => {
  const site = 'https://qian35867-boop.github.io/TwinCue/'
  for (const name of ['README.md', 'docs/experiments.md']) {
    const guide = text(name)
    assert.ok(guide.includes('](' + site + '?four)'))
    assert.ok(guide.includes('](' + site + '?pin)'))
    assert.ok(guide.includes('](' + site + 'docs/recheck.mp4)'))
    assert.ok(guide.includes('](' + site + 'docs/marks.mp4)'))
    assert.ok(guide.includes('](' + site + 'docs/contrast.mp4)'))
    assert.ok(guide.includes('node --test tests/proof.test.js'))
    assert.ok(guide.includes('**Exclude check**'))
  }
})

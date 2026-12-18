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
    assert.match(ref, /^(?:icons\/)?[\w-]+\.(?:js|css|svg)$/)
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

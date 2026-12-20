// Keep the code tour synchronized with the small program that actually runs.
// Ignore line wrapping and statement separators, preserving strings and template text.
const assert = require('node:assert/strict')
const { test } = require('node:test')
const { readFileSync } = require('node:fs')
const { join } = require('node:path')

const source = name => readFileSync(join(__dirname, '..', name), 'utf8').replaceAll('\r', '')
const guide = source('docs/reading.md')
const snippets = /\(\.\.\/(\w+\.js)#L(\d+)-L(\d+)\)\n\n~~~js\n([\s\S]+?)\n~~~/g

function compact(code) {
  const tokens = /'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`|[;\s]+/g
  return code.replace(tokens, token => /^[;\s]/.test(token) ? '' : token)
}

test('the twelve expanded readings match their linked lines in the running program', () => {
  const blocks = Array.from(guide.matchAll(snippets))
  assert.equal(blocks.length, 12)
  for (const [, file, first, last, excerpt] of blocks) {
    assert.ok(['sync.js', 'studio.js'].includes(file))
    const raw = source(file).split('\n').slice(first - 1, Number(last))
    const code = raw.filter(line => !/^\s*(?:\/\/|\/\*|\*)/.test(line)).join('\n')
    assert.equal(compact(excerpt), compact(code), file + ' lines ' + first + ' to ' + last)
  }
})

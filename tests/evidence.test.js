// Reproduce the small table in the README using both the actual editor and a separate feasibility test.
// Run with node --test tests/evidence.test.js. The interval search covers start times only.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { readFileSync } = require('node:fs')
const { join } = require('node:path')
const { stamp } = require('../sync')
const { studio, srt, clip } = require('./test_fixture')
const { fits } = require('./test_speed_window')

const readme = readFileSync(join(__dirname, '..', 'README.md'), 'utf8').split(/\r?\n/)
const examples = [
  {
    name: 'Pin example',
    starts: [2000, 8000, 8420, 15000],
    sounds: [2000, 8000, 8420, 14000],
    pins: [0, 3],
    mode: '?pin'
  },
  {
    name: 'Four-mark test',
    starts: [2000, 8000, 9420, 15000],
    sounds: [2000, 8000, 8420, 14000],
    pins: [0, 3],
    mode: '?four'
  },
  {
    name: 'Five marks, crossed sounds',
    starts: [0, 50, 100, 10000, 10001],
    sounds: [0, 110, 100, 10099, 10000],
    pins: [0, 2]
  },
  {
    name: 'Five marks, distant cut',
    starts: [0, 100, 10000, 10001, 10101],
    sounds: [0, 100, 10000, 10100, 10101],
    pins: [0, 1]
  },
  {
    name: 'Five marks, rounding matters',
    starts: [10000, 10010, 10020, 10030, 10040],
    sounds: [10008, 10009, 10018, 10025, 10034],
    pins: [4, 0]
  },
  {
    name: 'Six marks, increasing sounds',
    starts: [0, 50, 100, 10000, 10001, 10101],
    sounds: [0, 90, 100, 10000, 10100, 10101],
    pins: [0, 2]
  }
]

// All examples have small, nonnegative integer answers. Try them in order without consulting the app.
function independentMinima(starts, sounds) {
  const cues = starts.map(start => ({ start }))
  const marks = sounds.map((time, index) => [index, time])
  const upper = Math.max(...starts.map((start, i) => Math.abs(start - sounds[i])))
  return marks.map(omitted => {
    const rest = marks.filter(mark => mark !== omitted)
    for (let error = 0; error <= upper; error++) {
      if (fits(cues, rest, error)) return error
    }
    assert.fail('The unmodified start times must fit at the upper bound')
  })
}

async function openEditor({ starts, sounds, pins, mode }) {
  const ui = studio(mode)
  if (mode) {
    ui.ready()
    return ui
  }
  const data = starts.map((t, i) =>
    [i + 1, stamp(t) + ' --> ' + stamp(t + 30), 'Caption ' + (i + 1)].join('\n'))
  await ui.choose(ui.file, srt(data.join('\n\n')))
  await ui.choose(ui.media, clip)
  ui.ready()
  for (const [i, time] of sounds.entries()) {
    ui.rows.children[i].click()
    ui.player.currentTime = time / 1000
    ui[i === pins[0] ? 'a' : i === pins[1] ? 'b' : 'check'].click()
  }
  return ui
}

for (const example of examples) {
  test(example.name + ' matches the README and an independent fit', async t => {
    const costs = independentMinima(example.starts, example.sounds)
    const best = Math.min(...costs)
    const ui = await openEditor(example)
    let claim
    if (ui.listen.hidden) {
      const floor = ui.limit.textContent.match(/If any 1 mark is left out, one speed misses ≥(\d+) ms/)
      assert.ok(floor)
      assert.equal(Number(floor[1]), best)
      claim = 'At least ' + floor[1] + ' ms'
    } else {
      const replay = ui.listen.textContent.match(/^Recheck #(\d+).*≥(\d+) ms/)
      assert.ok(replay)
      const suggested = Number(replay[1]) - 1
      assert.ok(suggested >= 0 && suggested < costs.length)
      assert.ok(ui.listen.textContent.includes('Without it ' + best + ' ms'))
      assert.equal(Number(replay[2]), costs.toSorted((a, b) => a - b)[1])
      assert.ok(Number(replay[2]) >= 2)
      assert.ok(costs[suggested] <= 1)
      assert.equal(costs[suggested], best)
      for (const [i, cost] of costs.entries()) {
        if (i !== suggested) assert.ok(cost >= Number(replay[2]))
      }
      claim = 'Recheck #' + replay[1]
    }
    const row = '| ' + [example.name, claim, costs.join(', '), best + ' ms'].join(' | ') + ' |'
    assert.ok(readme.includes(row), row)
    t.diagnostic(row)
  })
}

test('the pin exercise labels and both on-time rows are visible in the editor', () => {
  const ui = studio('?pin')
  ui.ready()
  const labels = () => ui.rows.children.map(row => row.lastChild.textContent.split(' · ').at(-1))
  const before = labels()
  assert.deepEqual(before, ['Pin A', '462 ms early', '494 ms early', 'Pin B'])
  assert.ok(readme.some(line => line.includes(before.map(item => '**' + item + '**').join(', '))))
  ui.variant.checked = true
  ui.variant.onchange()
  assert.deepEqual(labels(), ['Pin A', 'On time', 'On time', 'Pin B'])
})

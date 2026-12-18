const $ = id => document.getElementById(id)
const player = $('player'), rows = $('rows'), original = $('original')
const track = player.addTextTrack('subtitles', 'TwinCue')
const clock = ms => stamp(ms).replace(',', '.')
const now = () => Math.round(player.currentTime * 1000)
const sample = readSrt(['One low chime', 'Two rising notes', 'Three bright bells'].map((text, i) => {
  const t = 3000 + i * 7000
  return (i + 1) + '\n' + stamp(t) + ' --> ' + stamp(t + 2100) + '\n[' + text + ']'
}).join('\n\n'))
let movie, source, corrected, selected, pins, filename, pending

function seek(ms) {
  player.pause()
  if (Number.isFinite(player.duration)) player.currentTime = ms / 1000
}

function select(index) {
  rows.children[selected]?.removeAttribute('aria-pressed')
  selected = index
  rows.children[index]?.setAttribute('aria-pressed', 'true')
  $('chosen').textContent = source ? 'Selected cue ' + (index + 1) : 'No cue selected'
}

// Use native cues for frame-synchronized playback, including in full screen.
function preview() {
  track.mode = 'showing'
  while (track.cues.length) track.removeCue(track.cues[0])
  const cues = original.checked || !corrected ? source?.cues : corrected
  for (const { start, end, text } of cues || []) {
    track.addCue(new VTTCue(start / 1000, end / 1000, text.replaceAll('&', '&amp;').replaceAll('<', '&lt;')))
  }
}

function message(text, error = false) {
  $('status').textContent = text
  $('status').classList.toggle('error', error)
}

function update() {
  const count = pins.filter(Boolean).length
  const ready = player.readyState && !player.error
  corrected = null
  try {
    if (source) corrected = align(source.cues, pins)
    const shifts = pins.filter(Boolean).map(([i, t]) => (t - source.cues[i].start) + ' ms')
    if (count === 1) shifts.push('Set ' + (pins[0] ? 'B' : 'A') + ' for drift.')
    const help = !source ? 'Open an SRT file.' : !ready ? 'Open a playable video.' : 'Set A at the first sound.'
    message(count ? shifts.join('  ·  ') : help)
  } catch (error) { message(error.message, true) }
  for (const [i, cue] of (source?.cues || []).entries()) {
    const next = corrected ? clock(corrected[i].start) : 'Invalid'
    rows.children[i].lastChild.textContent = clock(cue.start) + (count ? ' → ' + next : '')
  }
  for (const [i, letter] of ['A', 'B'].entries()) {
    const button = $(letter.toLowerCase()), pin = pins[i]
    button.disabled = !source || !ready
    button.textContent = pin ? letter + ' · #' + (pin[0] + 1) + ' · ' + clock(pin[1]) : 'Set ' + letter
  }
  original.disabled = $('save').disabled = !corrected || !count
  $('reset').disabled = !count
  $('jump').disabled = !source || !ready
  original.checked = false
  preview()
}

function load(srt, name) {
  source = srt
  filename = name
  const demo = source === sample
  $('steps').hidden = !demo
  $('title').textContent = demo ? 'Try the demo  ·  Beacon Bay' : 'How to sync'
  $('hint').textContent = demo ? 'Set A at the first flash. Click Last flash, then Set B. Check the middle at 8s.'
    : 'Pause at a sound, select its cue and set A. Repeat with B near the end to correct drift.'
  $('count').textContent = source ? name + ' · ' + source.cues.length : 'Open an SRT file'
  rows.replaceChildren()
  for (const [i, cue] of (source?.cues || []).entries()) {
    const button = document.createElement('button')
    button.append(cue.text, document.createElement('small'))
    button.onclick = () => select(i)
    rows.append(button)
  }
  select(0)
  $('reset').onclick()
}

function video(file, demo = false) {
  if (demo) pending = null
  if (movie) URL.revokeObjectURL(movie)
  movie = file && URL.createObjectURL(file)
  $('film').textContent = file?.name || (demo ? 'Beacon Bay.webm' : 'Open a video to start')
  if (movie || demo) player.src = movie || 'beacon.webm'
  else player.removeAttribute('src')
  player.load()
}

player.onloadedmetadata = () => {
  if (source === sample) seek(2000)
  update()
}
player.onerror = () => { update(); message('Cannot play this video. Try another format.', true) }
player.ontimeupdate = () => { $('clock').textContent = clock(now()) }
$('back').onclick = () => seek(now() - 100)
$('ahead').onclick = () => seek(now() + 100)
$('jump').onclick = () => seek((original.checked || !corrected ? source.cues : corrected)[selected].start)
original.onchange = preview
$('reset').onclick = () => { pins = []; update() }
$('steps').onclick = event => {
  const index = Array.from($('steps').children).indexOf(event.target)
  if (index >= 0) { select(index); seek(2000 + index * 6000) }
}
function pin(i) {
  player.pause()
  pins[i] = [selected, now()]
  update()
}
$('a').onclick = () => pin(0)
$('b').onclick = () => pin(1)

$('open').onclick = () => $('media').click()
$('import').onclick = () => $('file').click()
$('media').onchange = event => {
  video(event.target.files[0])
  load(source === sample ? null : source, filename)
  event.target.value = ''
}
$('file').onchange = async event => {
  const file = pending = event.target.files[0]
  event.target.value = ''
  try {
    if (file.size > 4194304) throw Error('Choose an SRT up to 4 MiB.')
    const utf8 = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true })
    const srt = readSrt(utf8.decode(await file.arrayBuffer()))
    if (pending !== file) return
    if (source === sample) video()
    load(srt, file.name)
  } catch (e) {
    if (pending === file) message(e.name === 'TypeError' ? 'Use a UTF-8 encoded SRT.' : e.message, true)
  }
}
$('save').onclick = () => {
  const link = document.createElement('a')
  link.download = filename.replace(/\.srt$/i, '') + '.synced.srt'
  link.href = URL.createObjectURL(new Blob([serialize(source.lines, corrected)], { type: 'application/x-subrip' }))
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 30000)
}
$('demo').onclick = () => { video(null, true); load(sample, 'Beacon Bay.srt') }
$('demo').onclick()

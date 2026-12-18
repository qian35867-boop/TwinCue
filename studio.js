const $ = id => document.getElementById(id)
const player = $('player'), rows = $('rows'), original = $('original')
const track = player.addTextTrack('subtitles', 'TwinCue')
const clock = ms => stamp(ms).replace(',', '.')
const now = () => Math.round(player.currentTime * 1000)
const sample = readSrt(['One low chime', 'Two rising notes', 'Three bright bells'].map((text, i) => {
  const t = 3000 + i * 7000
  return (i + 1) + '\n' + stamp(t) + ' --> ' + stamp(t + 2100) + '\n[' + text + ']'
}).join('\n\n'), 'Beacon Bay.srt')
let movie, source, corrected, selected, pins, pending
const visibleCues = () => (original.checked || !corrected) ? source?.cues : corrected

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
function preview(cues = visibleCues() || []) {
  track.mode = 'showing'
  while (track.cues.length) track.removeCue(track.cues[track.cues.length - 1])
  for (const { start, end, text } of cues) {
    const literal = text.replaceAll('&', '&amp;').replaceAll('<', '&lt;')
    // Reserve three rows for the native controls when playback is paused.
    track.addCue(Object.assign(new VTTCue(start / 1000, end / 1000, literal), { line: -4 }))
  }
}

function message(text, error = false) {
  $('status').textContent = text
  $('status').classList.toggle('error', error)
}

// Always project from the imported times. A failed projection falls back to the original preview.
function update() {
  const marks = pins.filter(Boolean)
  const ready = player.readyState && !player.error
  corrected = null
  try {
    if (source) corrected = align(source.cues, pins)
    const shifts = marks.map(([i, t]) => '#' + (i + 1) + ' ' + (t - source.cues[i].start) + ' ms')
    if (marks.length === 1) shifts.push('Set ' + (pins[0] ? 'B' : 'A') + ' for drift.')
    const help = !source ? 'Open an SRT file.' : !ready ? 'Open a playable video.' : 'Set A at the first sound.'
    message(shifts.join('  ·  ') || help)
  } catch (error) { message(error.message, true) }
  for (const [i, cue] of (source?.cues || []).entries()) {
    const next = corrected ? clock(corrected[i].start) : 'Invalid'
    rows.children[i].lastChild.textContent = clock(cue.start) + (marks.length ? ' → ' + next : '')
  }
  for (const [i, letter] of ['A', 'B'].entries()) {
    const button = $(letter.toLowerCase()), pin = pins[i]
    button.disabled = !source || !ready
    button.textContent = pin ? letter + ' · #' + (pin[0] + 1) + ' · ' + clock(pin[1]) : 'Set ' + letter
  }
  original.disabled = $('save').disabled = !corrected || !marks.length
  $('reset').disabled = !marks.length
  $('near').disabled = $('jump').disabled = !source || !ready
  original.checked = false
  preview()
}

function load(srt) {
  source = srt
  $('steps').hidden = source !== sample
  $('hint').hidden = source === sample
  $('count').textContent = source ? source.name + ' · ' + source.cues.length : 'Open an SRT file'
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
  // Detach active cues before the player forgets its old timeline.
  preview([])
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
player.ontimeupdate = player.onemptied = () => { $('clock').textContent = clock(now()) }
$('back').onclick = e => seek(now() - (e.shiftKey ? 10 : 100))
$('ahead').onclick = e => seek(now() + (e.shiftKey ? 10 : 100))
$('jump').onclick = () => seek(visibleCues()[selected].start)
$('near').onclick = () => {
  const cues = visibleCues(), at = now()
  const distance = cue => Math.abs(cue.start - at)
  select(cues.reduce((best, cue, i) => distance(cue) < distance(cues[best]) ? i : best, 0))
  rows.children[selected].scrollIntoView({ block: 'nearest' })
}
original.onchange = () => preview()
$('reset').onclick = () => { pins = []; update() }
for (const [i, step] of document.querySelectorAll('#steps button').entries()) {
  step.onclick = () => { select(i); seek(2000 + i * 6000) }
}
$('a').onclick = $('b').onclick = event => {
  player.pause()
  pins[event.target === $('a') ? 0 : 1] = [selected, now()]
  update()
}

$('open').onclick = () => $('media').click()
$('import').onclick = () => $('file').click()
$('media').onchange = event => {
  video(event.target.files[0])
  load(source === sample ? null : source)
  event.target.value = ''
}
// A late file read must not overwrite a newer selection or a fresh demo.
$('file').onchange = async event => {
  const file = pending = event.target.files[0]
  event.target.value = ''
  try {
    if (file.size > 4194304) throw Error('Choose an SRT up to 4 MiB.')
    const utf8 = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true })
    const srt = readSrt(utf8.decode(await file.arrayBuffer()), file.name)
    if (pending !== file) return
    if (source === sample) video()
    load(srt)
  } catch (e) {
    if (pending === file) message((e.name === 'TypeError' ? 'Use UTF-8.' : e.message) + ' Track unchanged.', true)
  }
}
$('save').onclick = () => {
  const link = document.createElement('a')
  link.download = source.name.replace(/\.srt$/i, '') + '.synced.srt'
  link.href = URL.createObjectURL(new Blob([serialize(source.lines, corrected)], { type: 'application/x-subrip' }))
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 30000)
}
$('demo').onclick = () => { video(null, true); load(sample) }
$('demo').onclick()

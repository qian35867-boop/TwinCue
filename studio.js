const $ = id => document.getElementById(id)
const player = $('player'), rows = $('rows'), original = $('original'), scrub = $('scrub')
const track = player.addTextTrack('subtitles', 'TwinCue')
const clock = ms => stamp(ms).replace(',', '.')
const now = () => Math.round(player.currentTime * 1000)
const sample = readSrt(['One low chime', 'Two rising notes', 'Three bright bells'].map((text, i) => {
  const t = 3000 + 7000 * i
  return (i + 1) + '\n' + stamp(t) + ' --> ' + stamp(t + 2100) + '\n[' + text + ']'
}).join('\n\n'), 'Beacon Bay.srt')
let source, corrected, selected, pins, pending
const visibleCues = () => original.checked || !corrected ? source?.cues : corrected

// With no target, pause on the exact current frame without starting another seek.
function pauseAt(ms) {
  player.pause()
  if (ms != null && player.duration > 0) player.currentTime = Math.max(0, Math.min(ms / 1000, player.duration))
}
function select(index) {
  rows.children[selected]?.setAttribute('aria-pressed', 'false')
  selected = index
  rows.children[index]?.setAttribute('aria-pressed', 'true')
  $('chosen').textContent = source ? 'Selected cue ' + (index + 1) : 'No cue selected'
}

// Draw ticks once per edit. The range thumb moves independently as the film plays.
function draw() {
  const ctx = $('bars').getContext('2d'), width = ctx.canvas.width
  ctx.clearRect(0, 0, width, ctx.canvas.height)
  // Some recordings have no duration metadata. In that case use the subtitle span.
  const ms = Math.round(player.duration * 1000)
  const extent = list => (list || []).reduce((end, cue) => Math.max(end, cue.end), 1)
  scrub.max = ms > 0 && Number.isFinite(ms) ? ms : Math.max(extent(source?.cues), extent(corrected))
  const scale = width / scrub.max
  for (const [cues, y, ink] of [[source?.cues, 6, '#ffb189'], [corrected, 30, '#67e3cf']]) {
    ctx.fillStyle = '#353857'
    ctx.fillRect(0, y, width, 12)
    ctx.fillStyle = ink
    for (const c of cues || []) ctx.fillRect(c.start * scale, y, (c.end - c.start) * scale, 12)
  }
  ctx.fillStyle = '#ffffff96'
  if (source === sample) for (const ms of [2000, 8000, 14000]) ctx.fillRect(ms * scale, 1, 3, 46)
}

// Use native cues for full screen. Leave room for the playback controls.
function preview(cues = visibleCues() || []) {
  track.mode = 'showing'
  while (track.cues.length) track.removeCue(track.cues[track.cues.length - 1])
  for (const { start, end, text } of cues) {
    const literal = text.replaceAll('&', '&amp;').replaceAll('<', '&lt;')
    track.addCue(Object.assign(new VTTCue(start / 1000, end / 1000, literal), { line: -4 }))
  }
}
function message(text, error = false) {
  $('status').textContent = text
  $('status').classList.toggle('error', error)
}

// Always calculate from the original file, including after replacing either pin.
function update(event) {
  const marks = pins.filter(Boolean), ready = player.readyState && player.duration > 0 && !player.error
  if (event?.type === 'loadedmetadata' && source === sample) pauseAt(2000)
  scrub.disabled = $('back').disabled = $('ahead').disabled = !ready
  $('near').disabled = $('jump').disabled = $('a').disabled = $('b').disabled = !source || !ready
  $('steps').hidden = source !== sample || !ready
  $('reset').disabled = !marks.length
  original.checked = false
  corrected = null
  try {
    if (player.error) throw Error('Cannot play this video. Try another format.')
    if (marks.length) corrected = align(source.cues, pins)
    const start = source === sample ? 'Pin the first flash to shift all cues.' : 'Select a cue. Pause at its sound.'
    const help = !source ? 'Open an SRT file.' : !ready ? 'Open a video.' : start
    const next = 'Offset applied. Set ' + (pins[0] ? 'B' : 'A') + ' on another cue for drift.'
    message(!corrected ? help : marks.length === 1 ? next : corrected.length + ' cues retimed. Toggle Show original.')
  } catch (error) { message(error.message, true) }
  original.disabled = $('save').disabled = !corrected
  for (const [i, cue] of (source?.cues || []).entries()) {
    const change = corrected ? ' → ' + clock(corrected[i].start) : ' – ' + clock(cue.end)
    rows.children[i].lastChild.textContent = clock(cue.start) + change
  }
  const label = (key, pin) => pin ? key + ' · #' + (pin[0] + 1) + ' · ' + clock(pin[1]) : 'Set ' + key
  $('a').textContent = label('A', pins[0])
  $('b').textContent = label('B', pins[1])
  draw()
  preview(ready ? visibleCues() : [])
}

// Switching away from the demo always drops its video. A user's own clip stays for new SRTs.
function load(srt, file) {
  if (file || source === sample || srt === sample) {
    preview([]) // Detach active cues before changing timelines.
    URL.revokeObjectURL(player.src)
    $('film').textContent = file?.name || (srt === sample ? 'Beacon Bay.webm' : 'Open a video to start')
    if (file || srt === sample) player.src = file ? URL.createObjectURL(file) : 'beacon.webm'
    else player.removeAttribute('src')
    player.load()
  }
  if (file && source === srt) return $('reset').onclick()
  source = srt
  $('count').textContent = srt ? srt.name + ' · ' + srt.cues.length : 'Open an SRT file'
  rows.replaceChildren()
  for (const [i, cue] of (srt?.cues || []).entries()) {
    const button = document.createElement('button')
    button.append(cue.text, document.createElement('small'))
    button.onclick = () => select(i)
    rows.append(button)
  }
  select(0)
  $('reset').onclick()
}
player.onloadedmetadata = player.onerror = update
player.ontimeupdate = player.onemptied = player.onseeked = player.onpause = () => {
  scrub.value = now()
  $('clock').textContent = clock(now())
}
scrub.oninput = () => pauseAt(scrub.value)
$('back').onclick = e => pauseAt(now() - (e.shiftKey ? 10 : 100))
$('ahead').onclick = e => pauseAt(now() + (e.shiftKey ? 10 : 100))
$('jump').onclick = () => pauseAt(visibleCues()[selected].start)
$('near').onclick = () => {
  const cues = visibleCues(), at = now()
  const distance = cue => Math.abs(cue.start - at)
  select(cues.reduce((best, cue, i) => distance(cue) < distance(cues[best]) ? i : best, 0))
  rows.children[selected].scrollIntoView({ block: 'nearest' })
}
original.onchange = () => preview()
$('reset').onclick = () => { pins = []; update() }
function pin(slot, index = selected, time) {
  select(index)
  pauseAt(time)
  if (slot === null) return
  pins[slot] = [index, time ?? now()]
  update()
}
$('a').onclick = () => pin(0)
$('b').onclick = () => pin(1)
$('first').onclick = () => pin(0, 0, 2000)
$('last').onclick = () => pin(1, 2, 14000)
$('middle').onclick = () => pin(null, 1, 8000)

// A late file read must never overwrite a newer choice.
$('file').onchange = $('media').onchange = async ({ target }) => {
  const file = target.files[0]
  if (!file) return
  target.value = ''
  if (target === $('media')) return load(source === sample ? null : source, file)
  pending = file
  try {
    if (file.size > 4194304) throw Error('Choose an SRT up to 4 MiB.')
    const utf8 = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true })
    const srt = readSrt(utf8.decode(await file.arrayBuffer()), file.name)
    if (pending === file) load(srt)
  } catch (e) {
    if (pending === file) message((e.name === 'TypeError' ? 'Use UTF-8.' : e.message) + ' Track unchanged.', true)
  }
}
$('save').onclick = () => {
  const link = document.createElement('a')
  link.download = source.name.replace(/(?:\.synced)?\.srt$/i, '') + '.synced.srt'
  link.href = URL.createObjectURL(new Blob([serialize(source.lines, corrected)], { type: 'application/x-subrip' }))
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 30000)
}
$('demo').onclick = () => { pending = null; load(sample) }
$('demo').onclick()

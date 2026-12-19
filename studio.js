// Reload starts a fresh demo. Do not restore an old scroll position under an active pointer.
history.scrollRestoration = 'manual'
const $ = id => document.getElementById(id)
const player = $('player'), rows = $('rows'), original = $('original'), scrub = $('scrub')
const page = $('page'), pageSize = 50, track = player.addTextTrack('subtitles', 'TwinCue')
const clock = ms => stamp(ms).replace(',', '.'), now = () => Math.round(player.currentTime * 1000)
// One version of the subtitle track includes an extra second after the first bell.
const sounds = ['One low chime', 'Two rising notes', 'Three bright bells']
const example = extra => readSrt([3000, 10000 + extra, 17000 + extra].map((start, i) =>
  `${i + 1}\n${stamp(start)} --> ${stamp(start + 2100)}\n[${sounds[i]}]`).join('\n\n'), 'Beacon Bay.srt')
let source, result, selected, edits, pending, reference, sample
const visibleCues = () => (original.checked ? source : result || source)?.cues

// With no target, pause on the exact current frame without starting another seek.
function pauseAt(ms) {
  player.pause()
  if (ms != null && player.duration > 0) player.currentTime = Math.max(0, Math.min(ms / 1000, player.duration))
  showTime() // Reflect the seek immediately, then let media events confirm the actual position.
}
// Reuse up to 50 buttons. Track times, searching and export always use every cue.
function select(index) {
  selected = index
  $('reading').textContent = reference ? checkTiming(reference) : 'Test a different cue at its sound.'
  $('chosen').textContent = source ? 'Selected cue ' + (index + 1) : 'No cue selected'
  const base = index - index % pageSize, group = source?.cues.slice(base, base + pageSize) || []
  page.value = base
  if (rows.children.length !== group.length) rows.replaceChildren(...group.map(() => document.createElement('button')))
  for (const [j, cue] of group.entries()) {
    const i = base + j, button = rows.children[j], time = document.createElement('small')
    time.textContent = clock(cue.start) + (result ? ' → ' + clock(result.cues[i].start) : ' – ' + clock(cue.end))
    button.setAttribute('aria-pressed', String(i === index))
    button.replaceChildren(pad(i + 1) + '\u2003' + cue.text, time)
    button.onclick = () => select(i)
  }
}

// Keep a sound out of the fit. A second subtitle with the same start as a pin is not independent either.
function checkTiming([index, heard], pins = edits.at(-1)) {
  const start = source.cues[index].start
  if (pins.some(pin => pin && source.cues[pin[0]].start === start)) return 'Pick a cue with an unpinned start.'
  const error = ms => ms ? Math.abs(ms) + (ms < 0 ? ' ms early' : ' ms late') : 'On time'
  const after = result ? ' → ' + error(result.cues[index].start - heard) : ''
  return `Cue #${index + 1} · Heard ${clock(heard)}\n${error(start - heard)}${after}`
}

// Redraw on edits or when a recording acquires a finite duration. Playback moves only the range thumb.
function draw() {
  const ctx = $('bars').getContext('2d'), width = ctx.canvas.width, ms = Math.round(player.duration * 1000)
  ctx.clearRect(0, 0, width, ctx.canvas.height)
  // Some recordings have no duration metadata. In that case use the subtitle span.
  const extent = list => (list || []).reduce((end, cue) => Math.max(end, cue.end), 1)
  scrub.max = ms > 0 && Number.isFinite(ms) ? ms : Math.max(extent(source?.cues), extent(result?.cues))
  showTime() // A range may have clamped its value to the previous maximum.
  const scale = width / scrub.max
  for (const [cues, y, ink] of [[source?.cues, 6, '#ffb189'], [result?.cues, 30, '#67e3cf']]) {
    ctx.fillStyle = ink
    for (const c of cues || []) ctx.fillRect(c.start * scale, y, (c.end - c.start) * scale, 12)
  }
  ctx.fillStyle = '#ffffff96'
  if (source === sample) for (const ms of [2000, 8000, 14000]) ctx.fillRect(ms * scale, 1, 3, 46)
  ctx.fillStyle = '#ffe066'
  for (const [, at] of edits.at(-1).filter(Boolean)) ctx.fillRect(Math.min(at * scale, width - 6), 25, 6, 22)
}

// Use native cues for full screen. Leave room for the playback controls.
function preview(cues = visibleCues() || []) {
  if (source === sample && cues[1]) $('proof').textContent = cues[1].start / 1000 + 's'
  track.mode = 'hidden'
  while (track.cues.length) track.removeCue(track.cues[track.cues.length - 1])
  const literal = text => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;')
  for (const { start, end, text } of cues)
    track.addCue(Object.assign(new VTTCue(start / 1000, end / 1000, literal(text)), { line: -4 }))
  track.mode = 'showing'
}
const message = (textContent, error) => Object.assign($('status'), { textContent, className: error ? 'error' : '' })

// Always calculate from the original file, including after replacing either pin.
function update(event) {
  const pins = edits.at(-1), ready = player.readyState > 0 && player.duration > 0 && !player.error
  // Duration and metadata can arrive in either order. Build the native track just once when playback becomes ready.
  if (event && !player.error && ready === !scrub.disabled) return draw()
  if (ready && scrub.disabled && source === sample) pauseAt(2000)
  scrub.disabled = $('back').disabled = $('ahead').disabled = !ready
  for (const id of ['near', 'jump', 'a', 'b', 'check']) $(id).disabled = !source || !ready
  $('steps').hidden = source !== sample || !ready
  $('undo').disabled = edits.length === 1
  $('reset').disabled = !pins.some(Boolean)
  result = null
  try {
    if (pins.some(Boolean)) result = calibrate(source.cues, pins)
    if (player.error) throw Error('Cannot play this video. Try another format.')
    const next = result?.cues.length === 1 ? 'Ready to export.' : `Set ${pins[0] ? 'B' : 'A'} for drift.`
    if (!result) message(!source ? 'Open an SRT file.' : !ready ? 'Open a video.' : 'Pin a cue when its sound starts.')
    else if (pins.every(Boolean)) message(`Time scale ${result.scale.toPrecision(6)}× · SRT uses new times.`)
    else message(`Shift ${result.shift > 0 ? '+' : ''}${result.shift} ms · ${next}`)
  } catch (error) { message(error.message, true) }
  Object.assign(original, { checked: false, disabled: !ready || !result })
  $('save').disabled = !result
  select(selected)
  const label = (key, pin) => pin ? key + ' · #' + (pin[0] + 1) + ' · ' + clock(pin[1]) : 'Set ' + key
  for (const [i, id] of ['a', 'b'].entries()) $(id).textContent = label(id.toUpperCase(), pins[i])
  draw()
  preview(ready ? visibleCues() : [])
}

// Switching away from the demo always drops its video. A user's own clip stays for new SRTs.
function load(srt, file) {
  edits = [[null, null]]
  reference = srt === sample ? [1, 8000] : null
  if (file || source === sample || srt === sample) {
    preview([]) // Detach active cues before changing timelines.
    URL.revokeObjectURL(player.src)
    $('film').textContent = file?.name || (srt === sample ? 'Beacon Bay.webm' : 'Open a video to start')
    if (file || srt === sample) player.src = file ? URL.createObjectURL(file) : 'beacon.webm'
    else player.removeAttribute('src')
    player.load()
  }
  if (file && source === srt) return update()
  source = srt
  const n = srt?.cues.length || 0, pages = Array.from({ length: Math.ceil(n / pageSize) }, (_, i) => i * pageSize)
  $('count').textContent = srt ? `${srt.name} · ${n}` : 'Open an SRT file'
  page.replaceChildren(...pages.map(i => new Option(`${i + 1}–${Math.min(i + pageSize, n)}`, i)))
  page.hidden = pages.length < 2
  selected = rows.scrollTop = 0
  update()
}
player.onloadedmetadata = player.onerror = player.ondurationchange = update
const showTime = player.ontimeupdate = player.onemptied = player.onseeked = player.onpause = () => {
  scrub.value = now()
  $('clock').textContent = clock(now())
}
scrub.oninput = () => pauseAt(scrub.value)
$('back').onclick = $('ahead').onclick = e => pauseAt(now() + Number(e.currentTarget.value) * (e.shiftKey ? 10 : 100))
$('jump').onclick = () => pauseAt(visibleCues()[selected].start)
$('near').onclick = () => {
  const cues = visibleCues(), at = now(), distance = cue => Math.abs(cue.start - at)
  select(cues.reduce((best, cue, i) => distance(cue) < distance(cues[best]) ? i : best, 0))
  rows.children[selected % pageSize].scrollIntoView({ block: 'nearest' })
}
page.onchange = () => { rows.scrollTop = 0; select(Number(page.value)) }
original.onchange = () => preview()
// Every edit stores only the two pins. Undo can even recover a reset, while selection and playback stay put.
$('undo').onclick = () => { edits.pop(); update() }
$('reset').onclick = () => { edits.push([null, null]); update() }
function pin(slot, index = selected, time) {
  pauseAt(time)
  const prior = edits.at(-1)[slot], ms = time ?? now()
  if (prior?.[0] === index && prior[1] === ms) return select(index)
  selected = index
  edits.push(edits.at(-1).with(slot, [index, ms]))
  update()
}
// Manual pins use the selection and playhead. The two demo buttons provide exact targets.
for (const [id, slot, cue, time] of [['a', 0], ['b', 1], ['first', 0, 0, 2000], ['last', 1, 2, 14000]])
  $(id).onclick = () => pin(slot, cue, time)
$('middle').onclick = () => { reference = [1, 8000]; select(1); pauseAt(8000) }
$('check').onclick = () => { pauseAt(); reference = [selected, now()]; select(selected) }

// A late file read must never overwrite a newer choice.
$('file').onchange = $('media').onchange = async ({ target }) => {
  const file = target.files[0]
  if (!file) return
  target.value = ''
  if (target === $('media')) return load(source === sample ? null : source, file)
  pending = file
  try {
    if (file.size > 4194304) throw Error('Choose an SRT up to 4 MiB.')
    const bytes = await file.arrayBuffer(), utf8 = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true })
    if (pending === file) load(readSrt(utf8.decode(bytes), file.name))
  } catch (e) {
    if (pending === file) message((e.name === 'TypeError' ? 'Use UTF-8.' : e.message) + ' Track unchanged.', true)
  }
}
$('save').onclick = () => {
  const download = source.name.replace(/(?:\.synced)?\.srt$/i, '') + '.synced.srt'
  const href = URL.createObjectURL(new Blob([serialize(source.lines, result.cues)], { type: 'application/x-subrip' }))
  Object.assign(document.createElement('a'), { download, href }).click()
  setTimeout(() => URL.revokeObjectURL(href), 30000)
}
// Change only the demo's input track. Keep the exact same video, pins and check.
$('cut').onchange = () => { source = sample = example($('cut').checked ? 1000 : 0); update() }
$('demo').onclick = () => { pending = null; $('cut').checked = false; load(sample = example(0)) }
$('demo').onclick()

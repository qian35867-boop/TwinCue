// Reload starts a fresh demo. Do not restore an old scroll position under an active pointer.
history.scrollRestoration = 'manual'
const $ = id => document.getElementById(id), player = $('player'), track = player.addTextTrack('subtitles', 'TwinCue')
const rows = $('rows'), page = $('page'), pageSize = 50, original = $('original'), scrub = $('scrub')
const clock = ms => stamp(ms).replace(',', '.'), now = () => Math.round(player.currentTime * 1000)

// One version of the subtitle track includes an extra second after the first bell.
const sounds = ['One low chime', 'Two rising notes', 'Three bright bells']
const makeDemo = (name, ...starts) => readSrt(starts.map((start, i) =>
  `${i + 1}\n${stamp(start)} --> ${stamp(start + 2100)}\n[${sounds[i]}]`).join('\n\n'), name)
const editions = [makeDemo('Beacon Bay.srt', 3000, 10000, 17000), makeDemo('Beacon Cut.srt', 3000, 11000, 18000)]

// Each edit starts with the original timestamps. The [cue index, heard ms] measurement never feeds calibration.
let source, result, selected, pinHistory, pendingSrt, measurement, predictedTime
const visibleCues = () => (original.checked ? source : result || source)?.cues

// With no target, pause on the exact current frame without starting another seek.
function pauseAt(ms, predicted = false) {
  player.pause()
  if (ms != null && player.duration > 0) player.currentTime = Math.max(0, Math.min(ms / 1000, player.duration))
  // A seek to a prediction is not an observation. Keep the previous check until the listener moves.
  if (ms != null) predictedTime = predicted ? now() : null
  showTime() // Reflect the seek immediately, then let media events confirm the actual position.
}

// Reuse up to 50 buttons. Track times, searching and export always use every cue.
function select(index) {
  selected = index
  showTime()
  $('reading').textContent = measurement ? checkTiming(measurement) : 'Pause at a sound and mark its cue.'

  const base = index - index % pageSize, batch = source?.cues.slice(base, base + pageSize) || []
  page.value = base
  if (rows.children.length !== batch.length) rows.replaceChildren(...batch.map(() => document.createElement('button')))
  for (const [j, cue] of batch.entries()) {
    const i = base + j, button = rows.children[j], time = document.createElement('small')
    time.textContent = clock(cue.start) + (result ? ' → ' + clock(result.cues[i].start) : ' – ' + clock(cue.end))
    button.setAttribute('aria-pressed', String(i === index))
    button.replaceChildren(pad(i + 1) + '\u2003' + cue.text, time)
    button.onclick = () => select(i)
  }
}

// Keep a sound out of the fit. A second subtitle with the same start as a pin is not independent either.
const sharesPin = index => pinHistory.at(-1).some(pin => pin && source.cues[pin[0]].start === source.cues[index].start)
function checkTiming([index, heard]) {
  const start = source.cues[index].start
  if (sharesPin(index)) return `Cue #${index + 1} shares a pin.\nMeasure a different cue.`
  const describe = ms => ms ? Math.abs(ms) + (ms < 0 ? ' ms early' : ' ms late') : 'On time'
  const after = result ? ' → ' + describe(result.cues[index].start - heard) : ''
  return `Cue #${index + 1} · Sound at ${clock(heard)}\n${describe(start - heard)}${after}`
}

// Redraw on edits or when a recording acquires a finite duration. Playback moves only the range thumb.
function drawTimeline() {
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

  // White marks are known demo events. Gold marks are user pins, including pins made on a different page.
  ctx.fillStyle = '#ffffff96'
  if (editions.includes(source)) for (const ms of [2000, 8000, 14000]) ctx.fillRect(ms * scale, 1, 3, 46)
  ctx.fillStyle = '#ffe066'
  for (const [, at] of pinHistory.at(-1).filter(Boolean)) ctx.fillRect(Math.min(at * scale, width - 6), 25, 6, 22)
}

// Use native cues for full screen. Leave room for the playback controls.
function previewTrack(cues = visibleCues() || []) {
  if (editions.includes(source) && cues[1]) $('proof').textContent = cues[1].start / 1000 + 's'
  track.mode = 'hidden'
  while (track.cues.length) track.removeCue(track.cues[track.cues.length - 1])

  // VTTCue interprets markup. Preview dialogue literally while leaving the export untouched.
  const literal = text => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;')
  for (const { start, end, text } of cues)
    track.addCue(Object.assign(new VTTCue(start / 1000, end / 1000, literal(text)), { line: -4 }))
  track.mode = 'showing'
}

const message = (textContent, error) => Object.assign($('status'), { textContent, className: error ? 'error' : '' })

// Always calculate from the original file, including after replacing either pin.
const update = player.onloadedmetadata = player.ondurationchange = player.onerror = event => {
  const pins = pinHistory.at(-1), ready = player.readyState > 0 && player.duration > 0 && !player.error
  // Duration and metadata can arrive in either order. Build the native track just once when playback becomes ready.
  if (event && !player.error && ready === !scrub.disabled) return drawTimeline()
  if (ready && scrub.disabled && editions.includes(source)) pauseAt(2000)

  // Invalidate the old export first. A bad time blocks export, but a bad video cannot spoil a valid SRT.
  result = null
  try {
    if (pins.some(Boolean)) result = calibrate(source.cues, pins)
    if (player.error) throw Error('Cannot play this video. Try another format.')
    const next = result?.cues.length === 1 ? 'Ready to export.' : `Set ${pins[0] ? 'B' : 'A'} for drift.`
    if (!result) message(!source ? 'Open an SRT file.' : !ready ? 'Open a video.' : 'Pin two sounds. Check a third.')
    else if (pins.every(Boolean)) message(`Time scale ${result.scale.toPrecision(6)}× · SRT uses new times.`)
    else message(`Shift ${result.shift > 0 ? '+' : ''}${result.shift} ms · ${next}`)
  } catch (error) { message(error.message, true) }

  // Enable each control from the same calculation that feeds the preview and download.
  scrub.disabled = $('back').disabled = $('ahead').disabled = !ready
  for (const id of ['near', 'jump', 'a', 'b']) $(id).disabled = !source || !ready
  $('count').textContent = source ? `${source.name} · ${source.cues.length}` : 'Open an SRT file'
  $('steps').hidden = !editions.includes(source) || !ready
  $('undo').disabled = pinHistory.length === 1
  $('reset').disabled = !pins.some(Boolean)
  Object.assign(original, { checked: false, disabled: !ready || !result })
  $('save').disabled = !result

  const pinLabel = (key, pin) => pin ? `${key} · #${pin[0] + 1} · ${clock(pin[1])}` : `Set ${key}`
  for (const [i, id] of ['a', 'b'].entries()) $(id).textContent = pinLabel(id.toUpperCase(), pins[i])
  select(selected)
  drawTimeline()
  previewTrack(ready ? visibleCues() : [])
}

// Switching away from the demo always drops its video. A user's own clip stays for new SRTs.
function load(srt, file, isDemo = editions.includes(srt)) {
  predictedTime = null
  pinHistory = [[null, null]]
  measurement = isDemo ? [1, 8000] : null
  if (file || editions.includes(source) || isDemo) {
    previewTrack([]) // Detach active cues before changing timelines.
    URL.revokeObjectURL(player.src)
    $('film').textContent = file?.name || (isDemo ? 'Beacon Bay.webm' : 'Open a video to start')
    if (file || isDemo) player.src = file ? URL.createObjectURL(file) : 'beacon.webm'
    else player.removeAttribute('src')
    player.load()
  }

  // Replacing only the video keeps the current page and selection.
  if (file && source === srt) return update()
  source = srt
  const n = srt?.cues.length || 0, pages = Array.from({ length: Math.ceil(n / pageSize) }, (_, i) => i * pageSize)
  page.replaceChildren(...pages.map(i => new Option(`${i + 1}–${Math.min(i + pageSize, n)}`, i)))
  page.hidden = pages.length < 2
  selected = rows.scrollTop = 0
  update()
}

// Playback can send many events between two clicks. None of them writes to the pin history.
const showTime = player.ontimeupdate = player.onemptied = player.onseeked = player.onpause = () => {
  scrub.value = now()
  $('clock').textContent = clock(now())
  $('check').disabled = !source || scrub.disabled || sharesPin(selected) || predictedTime === now()
  $('check').textContent = predictedTime === now() ? 'Play or seek first' : `Mark sound #${selected + 1}`
}
scrub.oninput = () => pauseAt(scrub.value)
$('back').onclick = $('ahead').onclick = e => pauseAt(now() + Number(e.currentTarget.value) * (e.shiftKey ? 10 : 100))
$('jump').onclick = () => pauseAt(visibleCues()[selected].start, true)
$('near').onclick = () => {
  const cues = visibleCues(), at = now(), distance = cue => Math.abs(cue.start - at)
  select(cues.reduce((best, cue, i) => distance(cue) < distance(cues[best]) ? i : best, 0))
  rows.children[selected % pageSize].scrollIntoView({ block: 'nearest' })
}
page.onchange = () => { rows.scrollTop = 0; select(Number(page.value)) }
original.onchange = () => previewTrack()

// Every edit stores only the two pins. Undo can even recover a reset, while selection and playback stay put.
$('undo').onclick = () => { pinHistory.pop(); update() }
$('reset').onclick = () => { pinHistory.push([null, null]); update() }
function pin(slot, index = selected, time) {
  pauseAt(time)
  // A shortcut supplies the exact sound time even while the previous seek is still in flight.
  const prior = pinHistory.at(-1)[slot], ms = time ?? now()
  if (prior?.[0] === index && prior[1] === ms) return select(index)
  selected = index
  pinHistory.push(pinHistory.at(-1).with(slot, [index, ms]))
  update()
}

// Manual pins use the selection and playhead. The two demo buttons provide exact targets.
for (const [id, slot, cue, time] of [['a', 0], ['b', 1], ['first', 0, 0, 2000], ['last', 1, 2, 14000]])
  $(id).onclick = () => pin(slot, cue, time)

// Listening is independent of calibration. Only the demo knows the actual sound time in advance.
$('middle').onclick = () => { measurement = [1, 8000]; select(1); pauseAt(8000) }
$('check').onclick = () => { pauseAt(); measurement = [selected, now()]; select(selected) }

// A late file read must never overwrite a newer choice.
$('file').onchange = $('media').onchange = async ({ target }) => {
  const file = target.files[0]
  if (!file) return
  target.value = ''
  if (target === $('media')) return load(editions.includes(source) ? null : source, file)
  pendingSrt = file
  try {
    if (file.size > 4 * 1024 * 1024) throw Error('Choose an SRT up to 4 MiB.')
    // Preserve a possible byte order mark as text, so the serializer will put it back.
    const bytes = await file.arrayBuffer(), utf8 = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true })
    if (pendingSrt === file) load(readSrt(utf8.decode(bytes), file.name))
  } catch (e) {
    if (pendingSrt === file) message((e.name === 'TypeError' ? 'Use UTF-8.' : e.message) + ' Track unchanged.', true)
  }
}

$('save').onclick = () => {
  const download = source.name.replace(/(?:\.synced)?\.srt$/i, '') + '.synced.srt'
  const href = URL.createObjectURL(new Blob([serialize(source.lines, result.cues)], { type: 'application/x-subrip' }))
  Object.assign(document.createElement('a'), { download, href }).click()
  setTimeout(() => URL.revokeObjectURL(href), 30000)
}

// Change only the demo's input track. Keep the exact same video, pins and check.
$('cut').onchange = () => { source = editions[Number($('cut').checked)]; update() }
$('demo').onclick = () => { pendingSrt = null; $('cut').checked = false; load(editions[0]) }
$('demo').onclick()

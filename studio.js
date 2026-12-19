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

// Each edit starts with the original timestamps. The [cue index, heard ms] checks never feed calibration.
let source, result, selected, session, pendingSrt
const startOf = i => source.cues[i].start, visibleCues = () => (original.checked ? source : result || source)?.cues

// With no target, pause on the exact current frame without starting another seek.
function pauseAt(ms, predicted = false) {
  player.pause()
  if (ms != null && player.duration > 0) player.currentTime = Math.max(0, Math.min(ms / 1000, player.duration))
  // A seek to a prediction is not an observation. Keep the previous check until the listener moves.
  if (ms != null) session.predicted = predicted
  showTime() // Reflect the seek immediately, then let media events confirm the actual position.
}

// Only Mark sound and the demo check pass a time. Keep the newest observation first, one per original start.
// Selection never edits pins. Only the visible page needs buttons, even when a search covers the whole file.
function select(index, heard, pins = session.history.at(-1)) {
  if (heard != null) session.marks = [[index, heard], ...session.marks.filter(([i]) => startOf(i) !== startOf(index))]
  // Suggest the next demo action without forcing an order or changing the manual controls.
  $('steps').className = !pins[0] ? 'A' : !pins[1] ? 'B' : index === 1 ? 'cut' : 'check'
  selected = index
  showTime()
  $('reading').textContent = checkTiming(session.marks.filter(([i]) => !sharesPin(i)))

  const base = index - index % pageSize, batch = source?.cues.slice(base, base + pageSize) || []
  page.value = base
  if (rows.children.length !== batch.length) rows.replaceChildren(...batch.map(() => document.createElement('button')))
  for (const [j, cue] of batch.entries()) {
    const i = base + j, button = rows.children[j], time = document.createElement('small')
    time.textContent = clock(cue.start) + (result ? ' → ' + clock(result.cues[i].start) : ' – ' + clock(cue.end))
    Object.assign(button, { ariaPressed: String(i === index), onclick: () => select(i) })
    button.replaceChildren(pad(i + 1) + '\u2003' + cue.text, time)
  }
}

// Equal starts share the same prediction, even when the corresponding cues are on different pages.
// A pin temporarily excludes that start from the report. Undoing the pin can bring the check back.
const sharesPin = i => session.history.at(-1).some(pin => pin && startOf(pin[0]) === startOf(i))
function checkTiming(samples, pins = session.history.at(-1), marks = session.marks) {
  // Missing pins give null. A bound of zero still permits a useful shift at the current speed.
  const bound = result && pins[0] && pins[1] && Math.max(0, ...samples.map(p => minimumMiss(source.cues, ...pins, p)))
  // Only the optional copy uses these errors. Export SRT still takes its timing from the pins alone.
  const errors = samples.map(([j, t]) => (result || source).cues[j].start - t)
  // Include zero for pins. Center both extremes, giving ties to the smaller move.
  const low = Math.min(0, ...errors), high = Math.max(0, ...errors), delta = -Math.trunc((low + high) / 2)
  const worst = Math.ceil((high - low) / 2), safe = c => c.start + delta >= 0 && c.end + delta < 360000000
  // Equality proves the lowest possible worst miss on the marks for a single speed and offset.
  const disabled = bound == null || !delta || !result.cues.every(safe), met = worst === bound ? ' (limit met)' : ''
  // A lower maximum can make several marks less accurate, including both pins. Show the trade-off before saving.
  const cost = 2 + errors.filter(e => Math.abs(e + delta) > Math.abs(e)).length, shift = delta > 0 ? '+' + delta : delta
  const textContent = `Export copy · All cues ${shift} ms · Max ${worst} ms${met} · ${cost}/${2 + errors.length} worse`
  Object.assign($('balance'), { disabled, hidden: disabled, value: delta, textContent })
  $('limit').textContent = bound ? `\nOne speed + offset · worst error ≥${bound} ms here` : ''

  if (!samples.length) return marks.length ? `Cue #${marks[0][0] + 1} shares a pin.` : 'Check an unpinned cue by ear.'
  // Compare magnitudes, but keep the sign. With equal misses the latest sound wins.
  const [i, heard] = samples[0], miss = Math.max(high, -low), k = errors.findIndex(ms => Math.abs(ms) === miss)
  const describe = ms => ms ? Math.abs(ms) + (ms < 0 ? ' ms early' : ' ms late') : 'On time'
  const summary = miss ? `Worst #${samples[k][0] + 1} · ${describe(errors[k])}` : 'On time so far'
  const after = result ? ' → ' + describe(errors[0]) : ''
  const head = samples.length < 2 ? '' : `${samples.length} ${result ? 'checks' : 'raw checks'} · ${summary}\n`
  return head + `Cue #${i + 1} check · Sound at ${clock(heard)}\n${describe(startOf(i) - heard)}${after}`
}

// Redraw on edits or when a recording acquires a finite duration. Playback moves only the range thumb.
function drawTimeline() {
  const ctx = $('bars').getContext('2d'), width = ctx.canvas.width, ms = Math.round(player.duration * 1000)
  ctx.clearRect(0, 0, width, ctx.canvas.height)
  // Some recordings have no duration metadata. In that case use the subtitle span.
  scrub.max = ms > 0 && isFinite(ms) ? ms : Math.max(1, ...[source, result].flatMap(f => f?.cues.map(c => c.end) || []))
  showTime() // A range may have clamped its value to the previous maximum.

  const scale = width / scrub.max, bar = (ink, x, y, w, h) => { ctx.fillStyle = ink; ctx.fillRect(x, y, w, h) }
  for (const [cues, y, ink] of [[source?.cues, 6, '#ffb189'], [result?.cues, 30, '#67e3cf']])
    for (const c of cues || []) bar(ink, c.start * scale, y, (c.end - c.start) * scale, 12)

  // White marks are known demo events. Gold marks are user pins, including pins made on a different page.
  if (session.isDemo) for (const t of [2000, 8000, 14000]) bar('#ffffff96', t * scale, 1, 3, 46)
  for (const [, t] of session.history.at(-1).filter(Boolean)) bar('#ffe066', Math.min(t * scale, width - 6), 25, 6, 22)
}

// Use native cues for full screen. Leave room for the playback controls.
function previewTrack(cues = visibleCues() || []) {
  if (session.isDemo && cues[1]) $('proof').textContent = cues[1].start / 1000 + 's'
  track.mode = 'showing'
  while (track.cues.length) track.removeCue(track.cues[track.cues.length - 1])

  // VTTCue interprets markup. Preview dialogue literally while leaving the export untouched.
  const plain = text => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;')
  for (const c of cues) track.addCue(Object.assign(new VTTCue(c.start / 1e3, c.end / 1e3, plain(c.text)), {line: -4}))
}

const message = (textContent, error) => Object.assign($('status'), { textContent, className: error ? 'error' : '' })

// Always calculate from the original file, including after replacing either pin.
const update = player.onloadedmetadata = player.ondurationchange = player.onerror = (event, index = selected) => {
  const pins = session.history.at(-1), ready = player.readyState > 0 && player.duration > 0 && !player.error
  // Duration and metadata can arrive in either order. Build the native track just once when playback becomes ready.
  if (event && !player.error && ready === !scrub.disabled) return drawTimeline()
  if (ready && scrub.disabled && session.isDemo) pauseAt(2000)

  // Invalidate the old export first. A bad time blocks export, but a bad video cannot spoil a valid SRT.
  result = null
  try {
    if (pins.some(Boolean)) result = calibrate(source.cues, pins)
    if (player.error) throw Error('Cannot play this video. Try another format.')
    const next = result?.cues.length === 1 ? 'Ready to export.' : `Set ${pins[0] ? 'B' : 'A'} for drift.`
    if (!result) message(!source ? 'Open an SRT file.' : !ready ? 'Open a video.' : 'Can two pins fix a third cue?')
    else if (pins.every(Boolean)) message(`Time scale ${result.scale.toPrecision(6)}× · Export SRT keeps both pins.`)
    else message(`Shift ${result.shift > 0 ? '+' : ''}${result.shift} ms · ${next}`)
  } catch (error) { message(error.message, true) }

  // Enable each control from the same calculation that feeds the preview and download.
  scrub.disabled = $('back').disabled = $('ahead').disabled = !ready
  for (const id of ['near', 'jump', 'a', 'b']) $(id).disabled = !source || !ready
  Object.assign($('next'), { disabled: !ready || !pins.some(Boolean), textContent: 'Find gap' })
  $('count').textContent = source ? `${source.name} · ${source.cues.length}` : 'Open an SRT file'
  $('steps').hidden = !session.isDemo || !ready
  $('undo').disabled = session.history.length === 1
  $('reset').disabled = !pins.some(Boolean)
  Object.assign(original, { checked: false, disabled: !ready || !result })
  $('save').disabled = !result

  const pinLabel = (key, pin) => pin ? `Replace ${key} #${pin[0] + 1} · ${clock(pin[1])}` : `Set ${key}`
  for (const [i, id] of ['a', 'b'].entries()) $(id).textContent = pinLabel(id.toUpperCase(), pins[i])
  select(index)
  drawTimeline()
  previewTrack(ready ? visibleCues() : [])
}

// Switching away from the demo always drops its video. A user's own clip stays for new SRTs.
function load(srt, file, isDemo = editions.includes(srt)) {
  $('manual').open = !isDemo
  session = { isDemo, history: [[null, null]], predicted: false, marks: isDemo ? [[1, 8000]] : [] }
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
  const pinned = source && sharesPin(selected), label = pinned ? 'Pinned' : 'Mark sound'
  $('check').disabled = !source || scrub.disabled || pinned || session.predicted
  $('check').textContent = session.predicted ? 'Play or nudge first' : `${label} #${selected + 1}`
}
player.onplaying = () => { if (!player.paused) session.predicted = false; showTime() }
scrub.oninput = () => pauseAt(scrub.value)
$('back').onclick = $('ahead').onclick = e => pauseAt(now() + Number(e.currentTarget.value) * (e.shiftKey ? 10 : 100))
$('jump').onclick = () => pauseAt(visibleCues()[selected].start, true)
// Both searches pick the first highest score and only select a line. Neither seeks the video or marks a sound.
// Find nearest minimizes preview distance. Find gap maximizes distance to the closest pin or check in the SRT.
// Search runs on a button press, never during playback. Inputs are capped at 12,000 starts.
$('near').onclick = $('next').onclick = ({ currentTarget: button }) => {
  const nearest = button === $('near'), cues = nearest ? visibleCues() : source.cues
  const known = nearest ? [] : [...session.history.at(-1).filter(Boolean), ...session.marks].map(([i]) => startOf(i))
  const gap = t => known.reduce((best, x) => Math.min(best, Math.abs(t - x)), Infinity)
  const at = now(), scores = cues.map(c => nearest ? -Math.abs(c.start - at) : gap(c.start))
  if (!nearest && !scores.some(Boolean)) return Object.assign(button, { disabled: true, textContent: 'All marked' })
  select(scores.indexOf(Math.max(...scores)))
  rows.children[selected % pageSize].scrollIntoView({ block: 'nearest' })
}
page.onchange = () => { rows.scrollTop = 0; select(Number(page.value)) }
original.onchange = () => previewTrack()

// Every edit stores only the two pins. Undo can even recover a reset, while selection and playback stay put.
$('undo').onclick = () => { session.history.pop(); update() }
$('reset').onclick = () => { session.history.push([null, null]); update() }
// Only demo shortcuts specify a cue and time. A fast second click never waits for a previous video seek.
for (const [id, slot, cue, time] of [['a', 0], ['b', 1], ['first', 0, 0, 2000], ['last', 1, 2, 14000]])
  $(id).onclick = () => {
    pauseAt(time)
    const index = cue ?? selected, prior = session.history.at(-1)[slot], ms = time ?? now()
    if (prior?.[0] === index && prior[1] === ms) return select(index)
    session.history.push(session.history.at(-1).with(slot, [index, ms]))
    update(null, index)
  }

// Listening is independent of calibration. Only the demo knows the actual sound time in advance.
$('middle').onclick = () => { pauseAt(8000); select(1, 8000) }
$('check').onclick = () => { pauseAt(); select(selected, now()) }

// A late file read must never overwrite a newer choice.
$('file').onchange = $('media').onchange = async ({ target }, file = target.files[0]) => {
  if (!file) return
  target.value = ''
  if (target === $('media')) return load(session.isDemo ? null : source, file)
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

$('save').onclick = $('balance').onclick = ({ currentTarget: button }) => {
  // The ordinary button has no value. The alternative shifts the rounded file without touching the live track.
  const text = serialize(source.lines, result.cues, Number(button.value)), mode = button.value ? 'balanced' : 'synced'
  const download = source.name.replace(/(?:\.(synced|balanced))?\.srt$/i, '') + '.' + mode + '.srt'
  const href = URL.createObjectURL(new Blob([text], { type: 'application/x-subrip' }))
  Object.assign(document.createElement('a'), { download, href }).click()
  setTimeout(() => URL.revokeObjectURL(href), 30000)
}

// Change only the demo's input track. Keep the exact same video, pins and check.
$('cut').onchange = () => { source = editions[Number($('cut').checked)]; update() }
$('demo').onclick = () => { pendingSrt = null; $('cut').checked = false; load(editions[0]) }
$('demo').onclick()

// Browser controller
//   Pin click       → update → calibrate → select → renderTiming
//   Exclude a check → select → renderTiming (no change to the calibration)
//   Playback        → showTime (no change to the measurements)
//   Export          → serialize the last valid calibration

// Page bindings and sample data
// Keep the viewport still during a reload. Stable hit targets matter for fast clicks.
history.scrollRestoration = 'manual'
const $ = id => document.getElementById(id), make = tag => document.createElement(tag), set = Object.assign
const video = $('player'), track = video.addTextTrack('subtitles', 'TwinCue'), raw = $('original')
const pageSize = 50, rows = $('rows'), page = $('page'), scrub = $('scrub'), ctx = $('bars').getContext('2d')
const clock = ms => stamp(ms).replace(',', '.'), signed = ms => ms > 0 ? '+' + ms : String(ms)

// The two pairs of subtitle editions share a recording. All four use the regular SRT parser.
const bells = [2000, 8000, 14000], sounds = ['One low chime', 'Two rising notes', 'Three bright bells']
const sample = (name, times, words = sounds, duration = 2100) => readSrt(times.map((t, i) =>
  `${i + 1}\n${stamp(t)} --> ${stamp(t + duration)}\n[${words[i]}]`).join('\n\n'), name + '.srt')
const trials = [['one-bad-mark', 15000], ['one-late-cue', 14000]].map(([name, last]) =>
  sample(name, [2000, 8000, 9420, last], ['Low bell', 'First note', 'Second note', 'Final bells'], 420))
const editions = [sample('Beacon Bay', [3000, 10000, 17000]), sample('Beacon Cut', [3000, 11000, 18000]), ...trials]

// Editor state
// source is the untouched file. result is derived from the current pair of pins.
// Settings for a single load live in edit. The demo and manual controls use the same state.
let source, result, selected, edit, pendingSrt

const now = () => Math.round(video.currentTime * 1000), startOf = i => source.cues[i].start
const pins = () => edit.history.at(-1), preview = () => raw.checked ? source : result || source
const sharesPin = i => pins().some(pin => pin && startOf(pin[0]) === startOf(i))

// Playback
// A pause without a seek leaves the prediction guard alone. Only an independent time unlocks Mark sound.
function pauseAt(ms, predicted = ms == null && edit.predicted) {
  video.pause(); edit.predicted = predicted
  if (ms != null && video.duration > 0) video.currentTime = Math.max(0, Math.min(ms / 1000, video.duration))
  showTime()
}

// On media events, just update the clock and the state of the measurement button.
const showTime = video.ontimeupdate = video.onemptied = video.onseeked = video.onpause = () => {
  // Sample once. The assignment returns the real time even when the range clips its thumb.
  $('clock').textContent = clock(scrub.value = now())
  const pinned = source && sharesPin(selected), label = pinned ? 'Pinned' : 'Mark sound'
  $('check').disabled = !source || scrub.disabled || pinned || edit.predicted
  $('check').textContent = edit.predicted ? 'Play or nudge first' : `${label} #${selected + 1}`
}

// Cue list and report
// Select the corresponding page, without changing playback or history.
// Only Mark sound and the guided check pass a new observation here. A load can also supply known sounds.
// Keep the newest measurement first. A second measurement at the same subtitle start replaces the old one.
function select(index, heard, reveal = false) {
  selected = index; showTime()

  const [a, b] = pins(), guiding = edit.guided && !scrub.disabled, afterPins = index === 1 ? 'cut' : 'check'
  if (heard != null) edit.marks = [[index, heard], ...edit.marks.filter(([i]) => startOf(i) !== startOf(index))]
  // Keep the observation when the listener wants to see the result without it.
  // A replacement above always starts included. Pins override checks at the same subtitle start.
  // Both checkboxes edit the very same observation when cue 3 is selected.
  // Use a fixed index for the shortcut so the previous selection cannot exclude the wrong sound.
  for (const [box, cue] of [[$('skip'), index], [$('third'), 2]]) {
    const mark = edit.marks.find(([i]) => i === cue)
    set(box, { checked: !!mark?.excluded, disabled: !mark || sharesPin(cue),
      onchange() { mark.excluded = box.checked; select(cue) } })
  }

  const kept = edit.marks.filter(m => !m.excluded), count = edit.marks.length - kept.length
  $('reading').textContent = (count ? count + ' excluded · ' : '') + renderTiming(kept)
  set($('next'), { disabled: scrub.disabled || !(a || b), textContent: 'Find gap' })

  // Suggest the next step, even if the user started with B.
  set($('steps'), { hidden: !guiding, className: !a ? 'A' : !b ? 'B' : afterPins })

  // Reuse button nodes so focus survives changes to the displayed times.
  const base = index - index % pageSize, batch = source?.cues.slice(base, base + pageSize) || []
  set(page, { value: base, hidden: page.children.length < 2 })
  if (rows.children.length !== batch.length) rows.replaceChildren(...batch.map(() => make('button')))

  for (const [j, cue] of batch.entries()) {
    const i = base + j, button = rows.children[j], time = make('small')
    time.textContent = clock(cue.start) + (result ? ' → ' : ' – ') + clock(result?.cues[i].start ?? cue.end)
    set(button, { ariaPressed: String(i === index), onclick: () => select(i) })
    button.replaceChildren(pad(i + 1) + '\u2003' + cue.text, guiding ? ` · Bell at ${bells[i] / 1000}s` : '', time)
  }
  if (reveal) rows.children[index % pageSize].scrollIntoView({ block: 'nearest' })
}

// The primary export always keeps the pins. An optional copy can trade pin accuracy for a smaller peak.
function renderTiming(kept, checks = kept.filter(([i]) => !sharesPin(i))) {
  const {errors, worstAt, lowerBound, witness, copy, oneOut} = analyzeTiming(source?.cues, result?.cues, pins(), checks)
  // Prefer the stronger claim if it survives losing any single mark, including a pin.
  // Otherwise show what survives if all observations are within 50 ms of the true sounds.
  const stress = oneOut ? `\nIf any 1 mark is left out, one speed misses ≥${oneOut} ms` :
    lowerBound > 50 ? `\nIf all marks are within ±50 ms, ≥${lowerBound - 50} ms remains` : ''
  // Compare alternates between the sound and the caption. Never record the predicted time as a mark.
  const label = witness ? `Compare #${witness[0] + 1} sound ↔ cue · Any speed misses ≥${lowerBound} ms` : ''
  set($('limit'), { hidden: !witness, disabled: !witness || scrub.disabled, textContent: label + stress, onclick() {
    // A browser can round the seek. Stay inside half a 10 ms nudge and never change the stored mark.
    const toCue = video.paused && selected === witness[0] && !edit.predicted && Math.abs(now() - witness[1]) < 5
    pauseAt(toCue ? preview().cues[selected].start : witness[1], toCue); select(witness[0], null, true)
  } })

  const textContent = copy ? `Export copy · Shift ${signed(copy.delta)} ms · Max ${copy.max} ms` +
    `${copy.max === lowerBound ? ' (limit met)' : ''} · ${copy.worsened}/${errors.length + 2} worse` : ''
  set($('balance'), { hidden: !copy, disabled: !copy, value: copy?.delta ?? '', textContent })

  // The experiment and the general editor share the same result, including user edits to the presets.
  const describe = ms => ms ? Math.abs(ms) + (ms < 0 ? ' ms early' : ' ms late') : 'On time'
  const worst = errors[worstAt], fallback = checks.length ? 'On time so far' : 'No active checks'
  const peak = $('peak').textContent = worst ? `Worst #${checks[worstAt][0] + 1} · ${describe(worst)}` : fallback
  if (!checks.length) return kept.length ? `Cue #${kept[0][0] + 1} shares a pin.` : 'Check an unpinned cue by ear.'

  // Keep the newest reading visible even after a larger miss elsewhere.
  const [cue, heard] = checks[0], after = result ? ' → ' + describe(errors[0]) : ''
  const head = checks.length < 2 ? '' : `${checks.length} ${result ? '' : 'raw '}checks · ${peak}\n`
  return head + `Cue #${cue + 1} check at ${clock(heard)}\n${describe(startOf(cue) - heard)}${after}`
}

// Timeline and native subtitles
// Redraw on edits or when a recording acquires a finite duration. Playback moves only the range thumb.
function drawTimeline(ms = Math.round(video.duration * 1000), width = ctx.canvas.width) {
  ctx.clearRect(0, 0, width, ctx.canvas.height)

  // Some recordings have no duration metadata. In that case use the subtitle span.
  scrub.max = ms > 0 && isFinite(ms) ? ms : Math.max(1, ...[source, result].flatMap(f => f?.cues.map(c => c.end) || []))
  showTime() // A range may have clamped its value to the previous maximum.

  const scale = width / scrub.max, bar = (fillStyle, ...rect) => set(ctx, { fillStyle }).fillRect(...rect)
  for (const [file, y, ink] of [[source, 6, '#ffb189'], [result, 30, '#67e3cf']])
    for (const c of file?.cues || []) bar(ink, c.start * scale, y, (c.end - c.start) * scale, 12)

  // White marks are known demo events. Gold marks are user pins, including pins made on a different page.
  if (edit.guided) for (const t of bells) bar('#ffffff96', t * scale, 1, 3, 46)
  for (const [, t] of pins().filter(Boolean)) bar('#ffe066', Math.min(t * scale, width - 6), 25, 6, 22)
}

// Use native cues for full screen. Leave room for the playback controls.
function previewTrack(cues = preview()?.cues || []) {
  if (edit.guided && cues[1]) $('proof').textContent = cues[1].start / 1000 + 's'
  // Browsers expose a null cue list when the viewer has turned captions off.
  // Keep the native track available, but avoid asking the player to lay out dozens of overlapping captions.
  // Hidden tracks still expose their cue list. This affects only the video overlay.
  track.mode = source?.crowded ? 'hidden' : 'showing'
  for (const cue of Array.from(track.cues).reverse()) track.removeCue(cue)

  // VTTCue interprets markup. Preview dialogue literally while leaving the export untouched.
  const plain = text => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;')
  for (const c of cues) track.addCue(set(new VTTCue(c.start / 1000, c.end / 1000, plain(c.text)), { line: -4 }))
}

// Recalculate after an edit or media change
const message = (textContent, error) => set($('status'), { textContent, className: error ? 'error' : '' })

// Always calculate from the original file, including after replacing either pin.
video.onloadedmetadata = video.ondurationchange = video.onerror = () => update(selected, true)
function update(index = selected, mediaChanged = false) {
  const [a, b] = pins(), ready = video.readyState > 0 && video.duration > 0 && !video.error

  // Duration and metadata can arrive in either order. Build the native track just once when playback becomes ready.
  if (mediaChanged && !video.error && ready === !scrub.disabled) return drawTimeline()
  if (ready && scrub.disabled && editions.includes(source)) pauseAt(edit.guided ? bells[0] : bells[1])

  // Invalidate the old export first. A bad time blocks export, but a bad video cannot spoil a valid SRT.
  result = null
  try {
    if (a || b) result = calibrate(source.cues, [a, b])
    if (video.error) throw Error('Cannot play this video. Try another format.')
    const next = result?.cues.length === 1 ? 'Ready to export.' : `Set ${a ? 'B' : 'A'} for drift.`
    if (!result) message(!source ? 'Open an SRT.' : ready ? 'Export with one pin. Two fix drift.' : 'Open a video.')
    else if (a && b) message(`Time scale ${result.scale.toPrecision(6)}× · Export SRT keeps both pins.`)
    else message(`Shift ${signed(result.shift)} ms · ${next}`)
  } catch (error) { message(error.message, true) }

  // Controls depend on the video, the cue list, or the edit. A failed video still permits an SRT download.
  const noCue = !ready || !source, locked = { scrub: !ready, back: !ready, ahead: !ready, save: !result,
    near: noCue, jump: noCue, a: noCue, b: noCue, undo: edit.history.length === 1, reset: !(a || b) }
  for (const [id, disabled] of Object.entries(locked)) $(id).disabled = disabled

  set(raw, { checked: false, disabled: !ready || !result })
  $('count').textContent = source ? `${source.crowded ? 'CC off · overlap' : source.name} · ${source.cues.length}` : ''

  const label = (key, pin) => pin ? `Replace ${key} #${pin[0] + 1} · ${clock(pin[1])}` : 'Set ' + key
  for (const [key, pin] of [['A', a], ['B', b]]) $(key.toLowerCase()).textContent = label(key, pin)

  // Refresh the list, timeline and native track together, once per edit.
  select(index); drawTimeline(); previewTrack(ready ? preview()?.cues : [])
}

// File lifecycle
// Switching away from a built-in example drops its video. A user's own clip stays for new SRTs.
// builtIn selects the bundled video. Only the two three-cue editions also use the numbered guide.
// Test object identity so even an exact copy imported by the user starts with no marks or pins.
function load(srt, file, builtIn = editions.includes(srt), four = trials.includes(srt)) {
  $('challenge').hidden = !four; $('manual').open = !builtIn || four
  edit = { guided: builtIn && !four, history: [[null, null]], predicted: false, marks: builtIn ? [[1, bells[1]]] : [] }
  // The exercise is pre-measured. It uses the manual controls and never supplies marks to a user's files.
  if (four) { edit.history.push([[0, 2000], [3, 14000]]); edit.marks.push([2, 8420]) }
  if (file || editions.includes(source) || builtIn) {
    // Detach the previous captions and media before changing timelines.
    previewTrack([]); URL.revokeObjectURL(video.src); video.removeAttribute('src')
    $('film').textContent = file?.name || (builtIn ? 'Beacon Bay.webm' : 'Open a video to start')
    if (file || builtIn) video.src = file ? URL.createObjectURL(file) : 'beacon.webm'
    video.load()
  }

  // Replacing only the video keeps the current page and selection.
  if (file && source === srt) return update()
  const n = srt?.cues.length || 0, range = i => new Option(`${i + 1}–${Math.min(i + pageSize, n)}`, i)
  page.replaceChildren(...Array.from({ length: Math.ceil(n / pageSize) }, (_, i) => range(i * pageSize)))
  // Install the new track at its starting row only after replacing the page choices.
  source = srt; rows.scrollTop = 0; update(four ? 1 : 0)
}

// Navigation and pin commands
video.onplaying = () => { if (!video.paused) edit.predicted = false; showTime() }
scrub.oninput = () => pauseAt(scrub.value); raw.onchange = () => previewTrack()
$('back').onclick = $('ahead').onclick = e => pauseAt(now() + e.currentTarget.value * (e.shiftKey ? 10 : 100))
$('jump').onclick = () => pauseAt(preview()?.cues[selected].start, true)

// Both searches take the first tie. Neither seeks the video or marks a sound.
// Find nearest minimizes preview distance. Find gap maximizes distance to the closest pin or check in the SRT.
// Reduce without allocating a list of distances per cue. Search runs only on request, for up to 12,000 cues.
$('near').onclick = $('next').onclick = ({ currentTarget: button }) => {
  const near = button === $('near'), cues = near ? preview().cues : source.cues
  const known = near ? [now()] : [...pins(), ...edit.marks].filter(m => m && !m.excluded).map(([i]) => startOf(i))
  const gaps = cues.map(c => known.reduce((d, t) => Math.min(d, Math.abs(c.start - t)), Infinity))
  if (!near && !gaps.some(Boolean)) return set(button, { disabled: true, textContent: 'All marked' })
  select(gaps.indexOf(near ? Math.min(...gaps) : Math.max(...gaps)), null, true)
}
page.onchange = () => { rows.scrollTop = 0; select(Number(page.value)) }

// Every edit stores only the two pins. Undo can even recover a reset, while selection and playback stay put.
$('undo').onclick = () => { edit.history.pop(); update() }
$('reset').onclick = () => { edit.history.push([null, null]); update() }

// Each action names a control, a pin slot (null means check) and an optional demo cue.
// Demo time comes from the bell even if the previous seek is still in flight.
const actions = [['a', 0], ['b', 1], ['check', null], ['first', 0, 0], ['last', 1, 2], ['middle', null, 1]]
for (const [id, slot, cue] of actions) $(id).onclick = () => {
  pauseAt(bells[cue])
  const index = cue ?? selected, ms = bells[cue] ?? now(), prior = pins()[slot]
  if (slot === null) return select(index, ms)

  if (prior?.[0] === index && prior[1] === ms) return select(index)
  edit.history.push(pins().with(slot, [index, ms])); update(index)
}

// File commands
// A late file read must never overwrite a newer choice.
$('file').onchange = $('media').onchange = async ({ target }, file = target.files[0]) => {
  // Forget the input selection so the same file can be opened again, even after a failed import.
  target.value = ''; if (!file) return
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

$('save').onclick = $('balance').onclick = ({ currentTarget: button }) => {
  // The ordinary button has no value. The alternative shifts the rounded file without touching the live track.
  const text = serialize(source.lines, result.cues, Number(button.value))
  const base = source.name.replace(/(?:\.(synced|balanced))?\.srt$/i, '')
  const href = URL.createObjectURL(new Blob([text], { type: 'application/x-subrip' }))
  set(make('a'), { href, download: base + (button.value ? '.balanced.srt' : '.synced.srt') }).click()
  setTimeout(() => URL.revokeObjectURL(href), 30000)
}

// Demo commands
// Each switch replaces just the SRT. The marks, pins, undo history and player stay put.
for (const [box, pair] of [[$('cut'), editions], [$('variant'), trials]])
  box.onchange = () => { source = pair[Number(box.checked)]; update() }
$('demo').onclick = () => { pendingSrt = null; $('cut').checked = $('variant').checked = false; load(editions[0]) }

// Only this fixed query can select an alternate example. User files and times never enter a URL.
location.search === '?four' ? load(trials[0]) : $('demo').onclick()

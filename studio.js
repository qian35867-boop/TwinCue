// Browser controller
//   Open files → load → update → calibrate → select → renderTiming
//   Record a check → select → renderTiming. The calibration stays untouched.
//   Seek or play → showTime. The stored observations stay untouched.
//   Export → serialize the calibrated cues. The input file stays untouched.

// Page bindings
// Keep the viewport still during a reload so an early second click hits the intended button.
history.scrollRestoration = 'manual'
const $ = id => document.getElementById(id), make = tag => document.createElement(tag)
const video = $('player'), raw = $('original'), track = video.addTextTrack('subtitles', 'TwinCue')
const rows = $('rows'), page = $('page'), scrub = $('scrub'), ctx = $('bars').getContext('2d')
const pageSize = 50, set = Object.assign
const clock = ms => stamp(ms).replace(',', '.'), signed = ms => ms > 0 ? '+' + ms : String(ms)

// Both sample pairs use the regular parser and the same recording.
// Times, including length, are integer milliseconds.
const bells = [2000, 8000, 14000], notes = ['One low chime', 'Two rising notes', 'Three bright bells']
/** @param {string} name @param {number[]} times */
const sample = (name, times, words = notes, length = 2100) => readSrt(times.map((t, i) =>
  `${i + 1}\n${stamp(t)} --> ${stamp(t + length)}\n[${words[i]}]`).join('\n\n'), name + '.srt')
// Only the last cue moves between the two test editions.
const trials = [['one-bad-mark', 15000], ['one-late-cue', 14000]].map(([name, last]) =>
  sample(name, [2000, 8000, 9420, last], ['Low bell', 'First note', 'Second note', 'Final bells'], 420))
const demos = [sample('Beacon Bay', [3000, 10000, 17000]), sample('Beacon Cut', [3000, 11000, 18000])]

// Editor state
// Every pin or check is [cue index, heard time in milliseconds]. The history holds pairs of pins.
// Resetting the pins keeps the independent checks. Loading another file resets the entire edit.
/**
 * @typedef {Mark & {excluded?: boolean}} Observation
 * @typedef {object} Edit
 * @property {Pins[]} history  The final pair is active. The empty first pair makes reset undoable.
 * @property {Observation[]} marks  One observation per distinct start, newest first.
 * @property {boolean} builtIn  True only for one of the four bundled editions.
 * @property {boolean} guided  Whether the sample has numbered controls.
 * @property {boolean} predicted  True after jumping to a calculated time.
 */
// The controller owns the browser state. Only update() can authorize a new export.
// A file read must still match pendingSrt when its promise settles.
let source, fit, selected, edit, pendingSrt, ready = false

// source retains the imported text and times. fit holds adjusted times. raw changes only the preview.
const now = () => Math.round(video.currentTime * 1000), startOf = i => source.cues[i].start
const pins = () => edit.history.at(-1), preview = () => raw.checked ? source : fit || source
const sharesPin = i => pins().some(pin => pin && startOf(pin[0]) === startOf(i))

// Playback
// A pause without a seek leaves the prediction guard alone. Only an independent time unlocks Mark sound.
/**
 * @param {number | string} [ms] An omitted time pauses in place without changing the prediction guard.
 * @param {boolean} [predicted] True when the destination came from a computed subtitle time.
 */
function pauseAt(ms, predicted = ms == null && edit.predicted, end = video.duration) {
  video.pause(); edit.predicted = predicted
  if (ms != null && end > 0) video.currentTime = Math.max(0, Math.min(ms / 1000, end))
  showTime()
}

// On media events, just update the clock and the state of the measurement button.
const showTime = video.ontimeupdate = video.onemptied = video.onseeked = video.onpause = () => {
  // A range can clamp its thumb. Display the actual time.
  $('clock').textContent = clock(scrub.value = now())
  const pinned = source && sharesPin(selected), label = pinned ? 'Pinned' : 'Mark sound'
  $('check').disabled = !source || !ready || pinned || edit.predicted
  $('check').textContent = edit.predicted ? 'Play or nudge first' : `${label} #${selected + 1}`
}

// Cue list and report
// Selecting a row is safe. Only Mark sound or a demo check supplies an observation.
// A new sound replaces any previous measurement at the same subtitle start, even on a different page.
// A checkbox is narrower. It only affects the exact caption on which that sound was measured.
/**
 * @param {number} index Zero-based cue index across all pages.
 * @param {number | null} [heard] An independent observation in ms. Selection alone never supplies one.
 * @param {boolean} [reveal] Scroll to a search result or a sound being reviewed.
 */
function select(index, heard, reveal = false) {
  selected = index; showTime()

  const [a, b] = pins(), guide = edit.guided && ready, after = index === 1 ? 'cut' : 'check'
  if (heard != null) edit.marks = [[index, heard], ...edit.marks.filter(([i]) => startOf(i) !== startOf(index))]

  // Both checkboxes edit the same observation when cue three is selected.
  // Rebind on selection so a replacement cannot leave a stale mark inside the click handler.
  const bind = (box, cue, mark = edit.marks.find(([i]) => i === cue)) => set(box, {
    checked: !!mark?.excluded, disabled: !mark || sharesPin(cue),
    onchange() { mark.excluded = box.checked; select(cue) } })
  bind($('skip'), index); bind($('third'), 2)

  const kept = edit.marks.filter(m => !m.excluded), count = edit.marks.length - kept.length
  $('reading').textContent = (count ? count + ' excluded · ' : '') + renderTiming(kept)
  set($('next'), { disabled: !ready || !(a || b), textContent: 'Find gap' })

  // Suggest the next step, even if the user started with B.
  set($('steps'), { hidden: !guide, className: !a ? 'A' : !b ? 'B' : after })

  // Reuse button nodes so focus survives changes to the displayed times.
  // j is the row within this page. Only the absolute index i goes into the history.
  const base = index - index % pageSize, list = source?.cues.slice(base, base + pageSize) || []
  set(page, { value: base, hidden: page.children.length < 2 })
  if (rows.children.length !== list.length) rows.replaceChildren(...list.map(() => make('button')))
  for (const [j, cue] of list.entries()) {
    const i = base + j, button = rows.children[j], time = make('small')
    time.textContent = clock(cue.start) + (fit ? ' → ' + clock(fit.cues[i].start) : ' – ' + clock(cue.end))
    set(button, { ariaPressed: String(i === selected), onclick: () => select(i) })
    button.replaceChildren(pad(i + 1) + '\u2003' + cue.text, guide ? ` · Bell at ${bells[i] / 1000}s` : '', time)
  }
  if (reveal) rows.children[index - base].scrollIntoView({ block: 'nearest' })
}

// The primary export always keeps the pins. An optional copy can trade pin accuracy for a smaller peak.
/**
 * @param {Observation[]} kept Non-excluded observations, including any that now share a pin.
 * @param {Observation[]} [checks] Only unpinned starts contribute independent evidence.
 * @returns {string} Latest reading for the live region. Also updates the two review controls.
 */
function renderTiming(kept, checks = kept.filter(([i]) => !sharesPin(i))) {
  const { errors, worstAt, witness, lowerBound, oneOut, copy } = analyzeTiming(source?.cues, fit?.cues, pins(), checks)
  // Prefer the stronger claim if it survives losing any single mark, including a pin.
  // Otherwise show what survives if all observations are within 50 ms of the true sounds.
  const stress = oneOut ? `\nIf any 1 mark is left out, one speed misses ≥${oneOut} ms` :
    lowerBound > 50 ? `\nIf all marks are within ±50 ms, ≥${lowerBound - 50} ms remains` : ''
  // Compare alternates between the sound and the caption. Never record the predicted time as a mark.
  const [row, sound] = witness || []
  const text = witness ? `Compare #${row + 1} sound ↔ cue · Any speed misses ≥${lowerBound} ms` : ''
  set($('limit'), { hidden: !witness, disabled: !witness || !ready, textContent: text + stress, onclick() {
    // A browser may round a seek. Stay within half a 10 ms nudge of the stored sound.
    const toCue = selected === row && video.paused && !edit.predicted && Math.abs(now() - sound) < 5
    pauseAt(toCue ? preview().cues[row].start : sound, toCue); select(row, null, true)
  } })

  const textContent = copy ? `Export copy · Shift ${signed(copy.delta)} ms · Max ${copy.max} ms` +
    `${copy.max === lowerBound ? ' (limit met)' : ''} · ${copy.worsened}/${errors.length + 2} worse` : ''
  set($('balance'), { hidden: !copy, disabled: !copy, value: copy?.delta ?? '', textContent })

  // The experiment and the general editor share the same fit, including user edits to the presets.
  const describe = ms => ms ? Math.abs(ms) + (ms < 0 ? ' ms early' : ' ms late') : 'On time'
  const worst = errors[worstAt], fallback = checks.length ? 'On time so far' : 'No active checks'
  const peak = $('peak').textContent = worst ? `Worst #${checks[worstAt][0] + 1} · ${describe(worst)}` : fallback
  if (!checks.length) return kept.length ? `Cue #${kept[0][0] + 1} shares a pin.` : 'Check an unpinned cue by ear.'

  // Keep the newest reading visible even after a larger miss elsewhere.
  const [cue, heard] = checks[0], after = fit ? ' → ' + describe(errors[0]) : ''
  const head = checks.length < 2 ? '' : `${checks.length} ${fit ? '' : 'raw '}checks · ${peak}\n`
  return head + `Cue #${cue + 1} check at ${clock(heard)}\n${describe(startOf(cue) - heard)}${after}`
}

// Timeline and native subtitles
// Redraw on edits or when a recording acquires a finite duration. Playback moves only the range thumb.
function drawTimeline(ms = Math.round(video.duration * 1000), width = ctx.canvas.width) {
  ctx.clearRect(0, 0, width, ctx.canvas.height)

  // Some recordings have no duration metadata. In that case use the subtitle span.
  scrub.max = ms > 0 && isFinite(ms) ? ms : Math.max(1, ...[source, fit].flatMap(f => f?.cues.map(c => c.end) || []))
  showTime() // A range may have clamped its value to the previous maximum.

  const scale = width / scrub.max, bar = (fillStyle, ...r) => set(ctx, { fillStyle }).fillRect(...r)
  for (const [file, y, ink] of [[source, 6, '#ffb189'], [fit, 30, '#67e3cf']])
    for (const c of file?.cues || []) bar(ink, c.start * scale, y, (c.end - c.start) * scale, 12)

  // White marks are known demo events. Gold marks are user pins, including pins made on a different page.
  if (edit.guided) for (const t of bells) bar('#ffffff96', t * scale, 1, 3, 46)
  for (const [, t] of pins().filter(Boolean)) bar('#ffe066', Math.min(t * scale, width - 6), 25, 6, 22)
}

// Use native cues for full screen. Leave room for the playback controls.
function previewTrack(cues = preview()?.cues || []) {
  if (cues[1] && edit.guided) $('proof').textContent = cues[1].start / 1000 + 's'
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
const message = (text, error) => set($('status'), { textContent: text, className: error ? 'error' : '' })

// Always calculate from the original file, including after replacing either pin.
video.onloadedmetadata = video.ondurationchange = video.onerror = () => update(selected, true)
// Capture the last readiness state before measuring it again. A restored form control cannot trigger a seek.
function update(index = selected, mediaChanged = false, [a, b] = pins(), wasReady = ready) {
  ready = video.readyState > 0 && video.duration > 0 && !video.error

  // Metadata events may repeat. Only the transition to ready positions the demo and builds captions.
  if (mediaChanged && !video.error && ready === wasReady) return drawTimeline()
  if (ready && !wasReady && edit.builtIn) pauseAt(edit.guided ? bells[0] : bells[1])

  // Invalidate the previous export. Video failures leave a valid subtitle download available.
  fit = null; raw.checked = false
  try {
    if (a || b) fit = calibrate(source.cues, [a, b])
    if (video.error) throw Error('Cannot play this video. Try another format.')
    const next = fit?.cues.length === 1 ? 'Ready to export.' : `Set ${a ? 'B' : 'A'} for drift.`
    if (!fit) message(!source ? 'Open an SRT.' : ready ? 'Export with one pin. Two fix drift.' : 'Open a video.')
    else if (a && b) message(`Time scale ${fit.scale.toPrecision(6)}× · Export SRT keeps both pins.`)
    else message(`Shift ${signed(fit.shift)} ms · ${next}`)
  } catch (error) { message(error.message, true) }

  // Controls depend on the video, the cue list, or the edit. A failed video still permits an SRT download.
  const off = !ready || !source, locked = { near: off, jump: off, a: off, b: off, original: !fit || !ready,
    scrub: !ready, back: !ready, ahead: !ready, save: !fit, undo: edit.history.length === 1, reset: !(a || b) }
  for (const [id, disabled] of Object.entries(locked)) $(id).disabled = disabled

  const label = (id, pin) => pin ? `Replace ${id} #${pin[0] + 1} · ${clock(pin[1])}` : 'Set ' + id
  for (const [key, pin] of [['A', a], ['B', b]]) $(key.toLowerCase()).textContent = label(key, pin)
  $('count').textContent = source ? `${source.crowded ? 'CC off · overlap' : source.name} · ${source.cues.length}` : ''

  // Refresh the list, timeline and native track together, once per edit.
  select(index); drawTimeline(); previewTrack(ready ? preview()?.cues : [])
}

// File lifecycle
// Identify a sample by object identity. Even a byte-identical upload starts with no pins or checks.
// Opening a new SRT keeps the user's video. Leaving a sample detaches the bundled clip.
function load(srt, file, guided = demos.includes(srt), four = trials.includes(srt), builtIn = guided || four) {
  $('challenge').hidden = !four; $('manual').open = !guided

  // Detach captions before releasing the old video. The previous edit still identifies its owner.
  if (file || builtIn || edit?.builtIn) {
    previewTrack([]); URL.revokeObjectURL(video.src); video.removeAttribute('src')
    $('film').textContent = file?.name || (builtIn ? 'Beacon Bay.webm' : 'Open a video to start')
    if (file || builtIn) video.src = file ? URL.createObjectURL(file) : 'beacon.webm'
    video.load()
  }

  // The four-mark exercise opens with two independent sounds and one undoable calibration.
  edit = { builtIn, guided, predicted: false, history: [[null, null]], marks: builtIn ? [[1, bells[1]]] : [] }
  if (four) { edit.history.push([[0, 2000], [3, 14000]]); edit.marks.push([2, 8420]) }
  // Replacing only the video keeps the current page and selection.
  if (file && source === srt) return update()
  page.replaceChildren()
  for (let i = 0, n = srt?.cues.length || 0; i < n; i += pageSize)
    page.add(new Option(`${i + 1}–${Math.min(i + pageSize, n)}`, i))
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

// Each action names a control, a pin slot (null for an independent check) and an optional sample cue.
// Demo time comes from the bell even if the previous seek is still in flight.
const actions = [['a', 0], ['b', 1], ['check', null], ['first', 0, 0], ['last', 1, 2], ['middle', null, 1]]
for (const [id, slot, cue] of actions) $(id).onclick = () => {
  pauseAt(bells[cue])
  const index = cue ?? selected, ms = bells[cue] ?? now(), prior = pins()[slot]
  if (slot === null) return select(index, ms)
  // Repeating the same pin only selects it. Never add an empty undo step.
  if (prior?.[0] === index && prior[1] === ms) return select(index)
  edit.history.push(pins().with(slot, [index, ms])); update(index)
}

// File commands
// A late file read must never overwrite a newer choice.
$('file').onchange = $('media').onchange = async ({ target }, file = target.files[0]) => {
  // Clearing the input lets the same file be chosen again after a failed import.
  target.value = ''; if (!file) return
  if (target === $('media')) return load(edit.builtIn ? null : source, file)
  pendingSrt = file
  try {
    if (file.size > 4 * 1024 * 1024) throw Error('Choose an SRT up to 4 MiB.')
    // Keep the initial byte order mark as text so the serializer writes it back.
    const bytes = await file.arrayBuffer(), utf8 = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true })
    if (pendingSrt === file) load(readSrt(utf8.decode(bytes), file.name))
  } catch (e) {
    if (pendingSrt === file) message((e.name === 'TypeError' ? 'Use UTF-8.' : e.message) + ' Track unchanged.', true)
  }
}

$('save').onclick = $('balance').onclick = ({ currentTarget: { value } }) => {
  // Only the optional copy has a nonempty shift value. The normal button yields Number('') = 0.
  const file = new Blob([serialize(source.lines, fit.cues, Number(value))], { type: 'application/x-subrip' })
  const href = URL.createObjectURL(file), base = source.name.replace(/(?:\.(synced|balanced))?\.srt$/i, '')
  set(make('a'), { href, download: base + (value ? '.balanced.srt' : '.synced.srt') }).click()
  setTimeout(() => URL.revokeObjectURL(href), 30000)
}

// Demo commands
// Each switch replaces just the SRT. The marks, pins, undo history and player stay put.
for (const [box, pair] of [[$('cut'), demos], [$('variant'), trials]])
  box.onchange = () => { source = pair[Number(box.checked)]; update() }
$('demo').onclick = () => { pendingSrt = null; $('cut').checked = $('variant').checked = false; load(demos[0]) }

// Only this fixed query can select an alternate example. User files and times never enter a URL.
load(location.search === '?four' ? trials[0] : demos[0])

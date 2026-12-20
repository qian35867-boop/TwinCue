// Browser controller
// index.html loads sync.js first. These are the only model bindings used by this script.
/* global readSrt, pad, stamp, calibrate, analyzeTiming, serialize */
//   Open files → load → update → calibrate → select → renderTiming
//   Record a check → select → renderTiming. The calibration stays untouched.
//   Seek or play → showTime. The stored observations stay untouched.
//   Export → serialize the calibrated cues. The input file stays untouched.

// Page bindings
const $ = id => document.getElementById(id), make = tag => document.createElement(tag), set = Object.assign
const video = $('player'), raw = $('original'), track = video.addTextTrack('subtitles', 'TwinCue')
const rows = $('rows'), page = $('page'), pageSize = 50, scrub = $('scrub'), ctx = $('bars').getContext('2d')
const clock = ms => stamp(ms).replace(',', '.'), signed = ms => ms > 0 ? '+' + ms : String(ms)

// The samples use the regular parser and the same recording.
// Times, including length, are integer milliseconds.
const bells = [2000, 8000, 14000], notes = ['One low chime', 'Two rising notes', 'Three bright bells']
/** @param {string} name @param {number[]} times */
const sample = (name, times, words = notes, length = 2100) => readSrt(times.map((t, i) =>
  `${i + 1}\n${stamp(t)} --> ${stamp(t + length)}\n[${words[i]}]`).join('\n\n'), name + '.srt')
// Both experiments hold the same four sounds fixed. Switch SRT changes only the last cue.
// In the pin test the third cue already matches its sound. Pin B can still pull it off time.
const pinTest = location.search === '?pin', words = ['Low bell', 'First note', 'Second note', 'Final bells']
const [thirdStart, files] = pinTest ? [8420, ['late-end', 'aligned']] : [9420, ['one-bad-mark', 'one-late-cue']]
const trials = files.map((name, i) => sample(name, [2000, 8000, thirdStart, i ? 14000 : 15000], words, 420))
const demos = [sample('Beacon Bay', [3000, 10000, 17000]), sample('Beacon Cut', [3000, 11000, 18000])]

// Editor state
// Every pin or check is [cue index, heard time in milliseconds]. The history holds pairs of pins.
// Resetting the pins keeps the independent checks. Loading another file resets the entire edit.
/**
 * @typedef {Mark & {skip?: boolean}} Observation
 * @typedef {object} Edit
 * @property {Pins[]} history  The final pair is active. The empty first pair makes reset undoable.
 * @property {Observation[]} marks  One observation per distinct start. New checks go first.
 * @property {boolean} builtIn  True only for one of the four bundled editions.
 * @property {boolean} guided  Whether the sample has numbered controls.
 * @property {number | null} target  A predicted destination in ms, including zero. Null allows a new sound.
 */
// The controller owns the browser state. Only update() can authorize a new export.
// File identity guards asynchronous reads. A new video, SRT or demo retires any unfinished choice.
let source, fit, selected, edit, last, ready = false

// source retains the imported text and times. fit holds adjusted times. raw changes only the preview.
const now = () => Math.round(video.currentTime * 1000), startOf = i => source.cues[i].start
const pins = () => edit.history.at(-1), preview = () => raw.checked ? source : fit || source
// All captions starting at a pinned time share that pin, but only the checked row owns its observation.
// An invalid edit can put both A and B at that start. Keep both names until a pin is replaced or undone.
const slots = (i, pair = pins()) => ['A', 'B'].filter((_, k) => pair[k] && startOf(pair[k][0]) === startOf(i))

// Playback
// A pause without a seek leaves the prediction guard alone. Only an independent time unlocks a manual pin or check.
/**
 * @param {number | string} [ms] An omitted time pauses in place without changing the prediction guard.
 * @param {boolean} [predicted] True for a computed cue, false for a stored sound.
 *   Leave this out for manual seeks. A nudge can stop at the same millisecond at either end.
 * @param {number} [prior] Player time before pausing, used to tell a real nudge from a clamped one.
 */
function pauseAt(ms, predicted, prior = now()) {
  video.pause(); if (ms != null && video.duration) video.currentTime = Math.max(0, Math.min(ms / 1000, video.duration))
  // Store where the player actually landed, including a seek clamped to either end.
  edit.target = predicted ? now() : predicted === false || now() !== prior ? null : edit.target; showTime()
}

// Native video controls bypass pauseAt. Allow 50 ms of landing jitter around a programmatic seek.
// Explicit manual nudges above are intentional even when they move by just 10 ms.
const showTime = video.onplaying = video.ontimeupdate = video.onemptied = video.onseeked = video.onpause = e => {
  if (!video.paused || (e?.type === 'seeked' && Math.abs(now() - edit.target) > 50)) edit.target = null
  // A range can clamp its thumb. Display the actual time.
  $('clock').textContent = clock(scrub.value = now())
  // Guard all three manual measurements together. The numbered demo controls supply known bell times.
  // Empty slots short-circuit inside slots(), even when there is no subtitle file yet.
  const pinned = slots(selected).length > 0, lock = edit.target != null, verb = pinned ? 'Pinned' : 'Mark sound'
  for (const id of ['a', 'b', 'check']) $(id).disabled = !source || !ready || lock || (id === 'check' && pinned)
  $('check').textContent = !source ? 'Open SRT' : lock && !pinned ? 'Play or nudge first' : `${verb} #${selected + 1}`
}

// Cue list and report
// A signed shift is an action. A check describes a result, so name the direction in words everywhere.
const offset = (ms, off) => off ? 'Excluded' : ms ? Math.abs(ms) + (ms < 0 ? ' ms early' : ' ms late') : 'On time'

// Selecting a row is safe. Only Mark sound or a demo check supplies an observation.
// A new sound replaces any previous measurement at the same subtitle start, even on a different page.
// Deleting is narrower. Remove only a measurement made on this exact row, never a sibling with the same start.
// Exclude check toggles that same observation without losing it.
/**
 * @param {number} index Zero-based cue index across all pages.
 * @param {Mark[] | null} [add] One check records a sound. An empty list removes it. Omit for plain navigation.
 * @param {'edit' | 'reveal'} [action] Invalidate a gap search on edits. Scroll only on navigation requests.
 */
function select(index, add, action) {
  selected = index; showTime()

  if (add) edit.marks = add.concat(edit.marks.filter(([i]) => add.length ? startOf(i) !== startOf(index) : i !== index))

  const base = index - (index % pageSize), list = source?.cues.slice(base, base + pageSize) || [], [a, b] = pins()
  const kept = edit.marks.filter(m => !m.skip), count = edit.marks.length - kept.length, demo = edit.guided && ready
  // Both checkboxes edit the same observation when cue three is selected.
  // Rebind on selection. Check that a mark exists before querying the hidden third row on shorter files.
  const byRow = new Map(edit.marks.map(m => [m[0], m])), hint = i => (demo ? ` · Bell at ${bells[i] / 1000}s` : '')
  for (const [box, m] of [[$('skip'), byRow.get(index)], [$('third'), byRow.get(2)]]) set(box, { checked: !!m?.skip,
    disabled: !m || slots(m[0]).length > 0, onchange() { m.skip = box.checked; select(m[0], null, 'edit') } })
  set($('del-check'), { disabled: $('skip').disabled, onclick() { select(index, []) } })

  // A downloaded SRT has no pins or listening notes. Protect manual work even after requesting an export.
  // Only attach the handler while there is something to lose. The browser decides whether to show a dialog.
  globalThis.onbeforeunload = !edit.builtIn && (a || b || edit.marks.length) ? e => e.preventDefault() : null
  $('reading').textContent = (count ? count + ' excluded · ' : '') + renderTiming(kept)
  // Keep All marked visible when moving between rows or listening to a stored check.
  if (action === 'edit' || add) set($('next'), { disabled: !ready || !(a || b), textContent: 'Find gap' })

  // Suggest the next step, even if the user started with B.
  set($('steps'), { hidden: !demo, className: !a ? 'A' : !b ? 'B' : index === 1 ? 'cut' : 'check' })

  // A pin hides an earlier check without deleting it. Undo restores its exact state.
  // Without a fit, t is the original start. Show original changes the preview only.
  const tag = (i, t, pin, m = byRow.get(i)) => pin ? ' · Pin ' + pin : m ? ' · ' + offset(t - m[1], m.skip) : ''

  // Reuse button nodes so focus survives changes to the displayed times.
  // j is the row within this page. Only the absolute index i goes into the history.
  set(page, { value: base, hidden: page.children.length < 2 })
  if (rows.children.length !== list.length) rows.replaceChildren(...list.map(() => make('button')))
  for (const [j, { start, end, text }] of list.entries()) {
    const i = base + j, t = fit?.cues[i].start, time = make('small'), label = pad(i + 1) + '\u2003' + text + hint(i)
    time.textContent = clock(start) + (fit ? ' → ' : ' – ') + clock(t ?? end) + tag(i, t ?? start, slots(i).join(' & '))
    set(rows.children[j], { ariaPressed: String(i === index), onclick: () => select(i) }).replaceChildren(label, time)
  }
  if (action === 'reveal') rows.children[index - base].scrollIntoView({ block: 'nearest' })
}

// The primary export always keeps the pins. An optional copy can trade pin accuracy for a smaller peak.
/**
 * @param {Observation[]} kept Non-excluded observations, including any that now share a pin.
 * @param {Observation[]} [checks] Only unpinned starts contribute independent evidence.
 * @param {Cue[]} [cues] Original cues, absent before a file is selected.
 * @returns {string} Latest reading for the live region. Also updates the review and export controls.
 */
function renderTiming(kept, checks = kept.filter(([i]) => !slots(i).length), cues = source?.cues) {
  const { errors, worstAt, witness, lowerBound, oneOut, recheck, copy } = analyzeTiming(cues, fit?.cues, pins(), checks)
  // Prefer the stronger claim if it survives losing any single mark, including a pin.
  // Otherwise show what survives if all observations are within 50 ms of the true sounds.
  const stress = oneOut ? `\nIf any 1 mark is left out, one speed misses ≥${oneOut} ms` :
    lowerBound > 50 ? `\nIf all marks are within ±50 ms, ≥${lowerBound - 50} ms remains` : ''
  // Compare visits the strongest piece of evidence. Recheck may point at a different row, including a pin.
  // Compare alternates between the sound and the caption. Never record the predicted time as a mark.
  // The report keeps the original mark objects. Two matching audio times can identify different captions.
  const [row, sound] = witness || [], mark = recheck?.mark, pin = [' (Pin A)', ' (Pin B)'][pins().indexOf(mark)] || ''
  set($('limit'), { hidden: !witness, disabled: !witness || !ready, onclick(event, cue = preview().cues[row].start) {
    // Tolerate half a nudge. Show original can put the cue on the known sound. Only lock a distinct prediction.
    const time = selected === row && video.paused && edit.target == null && Math.abs(now() - sound) < 5 ? cue : sound
    pauseAt(time, time !== sound); select(row, null, 'reveal')
  }, textContent: witness ? `Compare #${row + 1} sound ↔ cue · Any speed misses ≥${lowerBound} ms${stress}` : '' })

  // Pass no measured time to select. Replaying a mark must never replace it.
  set($('listen'), { hidden: !recheck, disabled: !recheck || !ready,
    textContent: mark ? `Recheck #${mark[0] + 1}${pin} · Without it ${oneOut} ms · Others ≥${recheck.floor} ms` : '',
    onclick() { pauseAt(mark[1], false); select(mark[0], null, 'reveal') } })

  const textContent = copy ? `Export copy · Shift ${signed(copy.delta)} ms · Max ${copy.max} ms` +
    `${copy.max === lowerBound ? ' (limit met)' : ''} · ${copy.worsened}/${errors.length + 2} worse` : ''
  set($('balance'), { hidden: !copy, disabled: !copy, value: copy?.delta ?? '', textContent })

  // The experiment and the general editor share the same fit, including user edits to the presets.
  const worst = errors[worstAt], fallback = checks.length ? 'On time so far' : 'No active checks'
  const peak = $('peak').textContent = worst ? `Worst #${checks[worstAt][0] + 1} · ${offset(worst)}` : fallback
  if (!checks.length) return kept.length ? `Cue #${kept[0][0] + 1} shares a pin.` : 'Check an unpinned cue by ear.'

  // Keep the newest reading visible even after a larger miss elsewhere.
  const [i, t] = checks[0], head = checks.length < 2 ? '' : `${checks.length} ${fit ? '' : 'raw '}checks · ${peak}\n`
  return head + `Cue #${i + 1} check at ${clock(t)}\n${offset(startOf(i) - t)}${fit ? ' → ' + offset(errors[0]) : ''}`
}

// Timeline and native subtitles
// Redraw on edits or when a recording acquires a finite duration. Playback moves only the range thumb.
function drawTimeline(ms = Math.round(video.duration * 1000), width = ctx.canvas.width, files = [source, fit]) {
  ctx.clearRect(0, 0, width, ctx.canvas.height)

  // Some recordings have no duration metadata. In that case use the subtitle span.
  // A full track and its correction can have 24,000 ends. Never pass that many arguments to Math.max.
  scrub.max = ms > 0 && isFinite(ms) ? ms : files.flatMap(f => f?.cues || []).reduce((t, c) => Math.max(t, c.end), 1)

  const scale = width / scrub.max, bar = (fillStyle, ...r) => set(ctx, { fillStyle }).fillRect(...r)
  // Draw fractional widths. A one-pixel minimum could falsely merge short, separate captions in a long movie.
  for (const [file, y, ink] of [[source, 6, '#ffb189'], [fit, 30, '#67e3cf']])
    for (const c of file?.cues || []) bar(ink, c.start * scale, y, (c.end - c.start) * scale, 12)

  // White marks are known demo events. Gold marks are user pins, including pins made on a different page.
  if (edit.guided) for (const t of bells) bar('#ffffff96', t * scale, 1, 3, 46)
  for (const pin of pins()) if (pin) bar('#ffe066', Math.min(pin[1] * scale, width - 6), 25, 6, 22)
}

// Use native cues for full screen. Leave room for the playback controls.
function previewTrack(cues = source?.crowded ? [] : preview()?.cues || []) {
  if (cues[1] && edit.guided) $('proof').textContent = cues[1].start / 1000 + 's'
  // Browsers expose a null cue list when the viewer has turned captions off.
  // Hidden tracks still expose their cue list for cleanup. A crowded SRT needs no native cues at all.
  // Its full list, preview times, timeline and downloads still come from the same model.
  track.mode = source?.crowded ? 'hidden' : 'showing'
  for (const cue of Array.from(track.cues).reverse()) track.removeCue(cue)

  // VTTCue interprets markup. Preview dialogue literally while leaving the export untouched.
  const plain = text => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;')
  for (const c of cues) track.addCue(set(new VTTCue(c.start / 1000, c.end / 1000, plain(c.text)), { line: -4 }))
}

// Recalculate after an edit or media change
const show = (text, error) => set($('status'), { textContent: text, className: error ? 'error' : '' })

// Always calculate from the original file, including after replacing either pin.
video.onloadedmetadata = video.ondurationchange = video.onerror = () => update(selected, true)
// Capture the last readiness state before measuring it again. A restored form control cannot trigger a seek.
function update(index = selected, mediaChanged = false) {
  // File and pin changes always invalidate the old export, even if a previous player already failed.
  const [a, b] = pins(), playable = !!video.readyState && video.duration > 0 && !video.error, off = !playable || !source

  // Metadata events may repeat. Only the transition to ready positions the demo and builds captions.
  if (mediaChanged && !video.error && playable === ready) { drawTimeline(); return showTime() }
  if (playable && !ready && edit.builtIn) pauseAt(edit.guided ? bells[0] : bells[1], false)

  // Invalidate the previous export. Video failures leave a valid subtitle download available.
  ready = playable; fit = null; raw.checked = false
  try { if (a || b) fit = calibrate(source.cues, [a, b])
    if (video.error) throw Error('Cannot play this video. Try another format.')
    if (!fit) show(!source ? 'Open an SRT.' : ready ? 'Export with one pin. Two fix drift.' : 'Open a video.')
    else show(a && b ? `Time scale ${fit.scale.toPrecision(6)}× · Export SRT keeps both pins.` :
      `Shift ${signed(fit.shift)} ms · ${fit.cues[1] ? `Set ${a ? 'B' : 'A'} for drift.` : 'Ready to export.'}`)
  } catch (error) { show(error.message, true) }

  // Controls depend on the video, the cue list, or the edit. A failed video still permits an SRT download.
  for (const [id, disabled] of Object.entries({ scrub: !ready, back: !ready, ahead: !ready, original: !fit || !ready,
    near: off, jump: off, save: !fit, undo: edit.history.length === 1, reset: !(a || b) })) $(id).disabled = disabled

  const label = (id, pin) => pin ? `Replace ${id} #${pin[0] + 1} · ${clock(pin[1])}` : 'Set ' + id
  for (const [key, pin] of [['A', a], ['B', b]]) $(key.toLowerCase()).textContent = label(key, pin)
  $('count').textContent = source ? `${source.crowded ? 'CC off · overlap' : source.name} · ${source.cues.length}` : ''

  // Refresh the list, timeline and native track together, once per edit.
  // Set the new range before select() synchronizes the playhead. Updating the range can clamp its thumb.
  drawTimeline(); select(index, null, 'edit'); previewTrack(ready ? undefined : [])
}

// File lifecycle
// Identify a sample by object identity. Even a byte-identical upload starts with no pins or checks.
// Opening a new SRT keeps the user's video. Leaving a sample detaches the bundled clip.
function load(srt, file, guided = demos.includes(srt), four = trials.includes(srt), builtIn = guided || four) {
  if (globalThis.onbeforeunload && !confirm('Discard pins and checks?')) return false
  $('challenge').hidden = !four; $('manual').open = !guided

  // Detach captions before releasing the old video. The previous edit still identifies its owner.
  if (file || builtIn || edit?.builtIn) {
    previewTrack([]); URL.revokeObjectURL(video.src); video.removeAttribute('src')
    $('film').textContent = file?.name || (builtIn ? 'Beacon Bay.webm' : 'Open a video to start')
    set(video, file || builtIn ? { src: file ? URL.createObjectURL(file) : 'beacon.webm' } : {}).load() }

  // Preset checks have no entry history. Show cue 2 first because the player opens on its sound.
  // Every later measurement goes to the front, including a replacement at a preset start.
  edit = { builtIn, guided, target: null, history: [[null, null]], marks: guided ? [[1, bells[1]]] : [] }
  if (four) { edit.marks = [[1, 8000], [2, 8420]]; edit.history.push([[0, 2000], [3, 14000]]) }
  // Create one option per page and install them with one DOM update.
  const n = srt?.cues.length || 0, range = i => new Option(`${i + 1}–${Math.min(i + pageSize, n)}`, i)
  page.replaceChildren(...Array.from({ length: Math.ceil(n / pageSize) }, (_, i) => range(i * pageSize)))
  // Replacing the video keeps the selected subtitle and its scroll position. A new track starts at the top.
  source = srt; rows.scrollTop = file ? rows.scrollTop : 0; update(file && srt ? selected : four ? 1 : 0); return true
}

// Navigation and pin commands
scrub.oninput = () => pauseAt(scrub.value); raw.onchange = () => previewTrack()
$('back').onclick = $('ahead').onclick = e => pauseAt(now() + e.currentTarget.value * (e.shiftKey ? 10 : 100))
$('jump').onclick = () => pauseAt(preview()?.cues[selected].start, true)

// Both searches take the first tie. Neither seeks the video or marks a sound.
// Find nearest minimizes preview distance. Find gap maximizes distance to the closest pin or check in the SRT.
// Reduce without allocating a list of distances per cue. Search runs only on request, for up to 12,000 cues.
$('near').onclick = $('next').onclick = ({ currentTarget: button }) => {
  const near = button === $('near'), cues = (near ? preview() : source).cues
  const known = near ? [now()] : [...pins(), ...edit.marks].filter(m => m && !m.skip).map(([i]) => startOf(i))
  const gaps = cues.map(c => known.reduce((d, t) => Math.min(d, Math.abs(c.start - t)), Infinity))
  if (!near && !gaps.some(Boolean)) return set(button, { disabled: true, textContent: 'All marked' })
  select(gaps.indexOf(gaps.reduce((a, b) => near ? Math.min(a, b) : Math.max(a, b))), null, 'reveal')
}
page.onchange = () => { rows.scrollTop = 0; select(Number(page.value)) }

// Every edit stores only the two pins. Undo can even recover a reset, while selection and playback stay put.
$('undo').onclick = () => { edit.history.pop(); update() }
$('reset').onclick = () => { edit.history.push([null, null]); update() }

// Each action names a control, a pin slot (null for an independent check) and an optional sample cue.
// Demo time comes from the bell even if the previous seek is still in flight.
const actions = [['a', 0], ['b', 1], ['check', null], ['first', 0, 0], ['last', 1, 2], ['middle', null, 1]]
// Shift applies only to the manual Mark sound button. It never deletes a pin or a numbered demo cue.
for (const [id, slot, cue] of actions) $(id).onclick = e => {
  const erase = id === 'check' && e.shiftKey; pauseAt(bells[cue], cue == null ? undefined : false)
  const i = cue ?? selected, ms = bells[cue] ?? now(), prior = pins()[slot], isCheck = slot === null
  // Neither a check nor an unchanged pin needs an undo step. Only pin edits enter the history.
  if (isCheck || (prior?.[0] === i && prior[1] === ms)) return select(i, erase ? [] : isCheck ? [[i, ms]] : null)
  edit.history.push(pins().with(slot, [i, ms])); update(i)
}

// File commands
// A late file read must never overwrite a newer choice.
$('file').onchange = $('media').onchange = async ({ target }, file = target.files[0]) => {
  // Clearing the input lets the same file be chosen again after a failed import.
  if (file) { last = file; target.value = '' } else return
  if (target === $('media')) return load(edit.builtIn ? null : source, file)
  try { if (file.size > 4 * 1024 * 1024) throw Error('Choose an SRT up to 4 MiB.')
    // Preserve the byte order mark as text. Only the video branch supplies a second argument to load().
    const bytes = await file.arrayBuffer(), utf8 = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true })
    if (last === file) load(readSrt(utf8.decode(bytes), file.name))
  } catch (e) { if (file === last) show(`${e.name === 'TypeError' ? 'Use UTF-8.' : e.message} Track unchanged.`, true) }
}

$('save').onclick = $('balance').onclick = ({ currentTarget: { value } }) => {
  // Only the optional copy has a nonempty shift value. The normal button yields Number('') = 0.
  const file = new Blob([serialize(source.lines, fit.cues, Number(value))], { type: 'application/x-subrip' })
  const href = URL.createObjectURL(file), base = source.name.replace(/(?:\.(synced|balanced))?\.(srt|txt)$/i, '')
  set(make('a'), { href, download: base + (value ? '.balanced.srt' : '.synced.srt') }).click()
  setTimeout(() => URL.revokeObjectURL(href), 30000)
}

// Demo commands
// Each switch replaces just the SRT. The marks, pins, undo history and player stay put.
for (const [box, pair] of [[$('cut'), demos], [$('variant'), trials]])
  set(box, { checked: false, onchange() { source = pair[Number(box.checked)]; update() } })
$('demo').onclick = () => { last = null; if (load(demos[0])) $('cut').checked = $('variant').checked = false }

// Only ?pin and ?four select an alternate example. User files and times never enter a URL.
// Keep the viewport still during a reload so an early second click hits the intended button.
history.scrollRestoration = 'manual'; load(pinTest || location.search === '?four' ? trials[0] : demos[0])

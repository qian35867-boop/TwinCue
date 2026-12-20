// TwinCue editor
//
// load starts a session. update calibrates after pin or media changes.
// review builds the choices after an edit. preview switches tracks without seeking.
// select only redraws the current page. The video clock can tick without doing any of this.
//
// A mark is [cue index, sound in ms]. A pin owns its whole start time, even when two rows start together.
// The last history entry holds the two pins. A check shadowed by a pin comes back when the pin moves.
// source is immutable, fit always honors the pins, active is the track currently being heard.
const $ = id => document.getElementById(id), make = tag => document.createElement(tag), set = Object.assign
const video = $('player'), track = video.addTextTrack('subtitles', 'TwinCue'), rows = $('rows'), page = $('page')
const clock = ms => stamp(ms).replace(',', '.'), signed = ms => ms > 0 ? '+' + ms : String(ms)
let source, fit, active, selected, edit, last, ready = false
const now = () => Math.round(video.currentTime * 1000), startOf = i => source.cues[i].start
const pins = () => edit.history.at(-1), markAt = i => edit.marks.find(m => m[0] === i)
const slots = i => ['A', 'B'].filter((_, k) => pins()[k] && startOf(pins()[k][0]) === startOf(i))

// A jump lands on a prediction. Keep recording locked until the user moves or plays.
// A nudge clamped at either end moves nothing. Allow 50 ms of browser seek jitter.
function pauseAt(ms, mode, from = now()) {
  video.pause()
  if (ms != null && video.duration) video.currentTime = Math.max(0, Math.min(ms / 1000, video.duration))
  if (mode !== 'nudge' || now() !== from) edit.target = mode === 'cue' ? now() : null
  showTime()
}
const showTime = video.onplaying = video.ontimeupdate = video.onemptied = video.onseeked = video.onpause = e => {
  if (!video.paused || (e?.type === 'seeked' && Math.abs(now() - edit.target) > 50)) edit.target = null
  $('clock').textContent = clock(now())
  const lock = edit.target != null, pinned = slots(selected).length > 0, verb = pinned ? 'Pinned' : 'Mark sound'
  for (const id of ['a', 'b', 'check']) $(id).disabled = !source || !ready || lock || id === 'check' && pinned
  $('check').textContent = !source ? 'Open SRT' : lock ? 'Play or nudge first' : `${verb} #${selected + 1}`
}

const offset = (ms, off) => off ? 'Excluded' : ms ? Math.abs(ms) + (ms < 0 ? ' ms early' : ' ms late') : 'On time'
// Replay starts one second before the observation, independent of the preview.
// The checkbox belongs to the stored check even if a pin temporarily covers it.
function select(index, reveal) {
  selected = index
  showTime()
  const base = index - (index % 50), list = source?.cues.slice(base, base + 50) || [], m = markAt(index)
  const sound = pins().find(p => p?.[0] === index)?.[1] ?? m?.[1]
  const replay = sound == null ? '' : `Replay #${index + 1} · ${clock(sound)} · ${offset(active[index].start - sound)}`
  bind($('replay'), replay, () => set(video, { currentTime: Math.max(0, sound / 1000 - 1) })
    .play().catch(() => show('Press Play to listen.')), !ready)
  $('skip').checked = !!m?.skip
  $('skip').disabled = $('del-check').disabled = !m || slots(index).length > 0
  set(page, { value: base, hidden: page.children.length < 2 })
  if (rows.children.length !== list.length) rows.replaceChildren(...list.map(() => make('button')))
  list.forEach((cue, j) => drawRow(rows.children[j], cue, base + j))
  if (reveal) rows.children[index - base].scrollIntoView({ block: 'nearest' })
}

// The pin label identifies the reference. A second label shows any error introduced by this choice.
function drawRow(row, { start, end, text }, i) {
  const t = active[i].start, pin = slots(i).join(' & '), m = pins().find(p => p && startOf(p[0]) === start) || markAt(i)
  const tag = (pin ? ' · Pin ' + pin : '') + (m && (!pin || t !== m[1]) ? ' · ' + offset(t - m[1], m.skip) : '')
  const time = set(make('small'), { textContent: clock(start) + (fit ? ' → ' + clock(t) : ' – ' + clock(end)) + tag })
  set(row, { ariaPressed: i === selected, onclick: () => select(i) }).replaceChildren(`${pad(i + 1)} ${text}`, time)
}

// Empty text hides an action. A video error disables playback actions but leaves downloads available.
const bind = (el, text, onclick, off) => set(el, { hidden: !text, disabled: off || !text, textContent: text, onclick })

// The blue summary always describes the pins. The buttons and rows expose each alternative's cost.
// Each preview and its download close over the same array, including the shifted start and end times.
function review(index) {
  window.onbeforeunload = !edit.sample && (pins().some(Boolean) || edit.marks.length) ? e => e.preventDefault() : null
  const checks = edit.marks.filter(m => !m.skip && !slots(m[0]).length)
  const report = analyzeTiming(source?.cues, fit?.cues, pins(), checks)
  const { errors, worstAt, lowerBound: bound, oneOut, recheck, copy, refit } = report
  const worst = errors[worstAt], note = oneOut ? ` · Drop any one mark ≥${oneOut} ms` : ''
  const mark = recheck?.mark, pin = [' (Pin A)', ' (Pin B)'][pins().indexOf(mark)] || ''
  bind($('listen'), mark ? `Recheck #${mark[0] + 1}${pin} · Without it ${oneOut} ms · Others ≥${recheck.floor} ms` : '',
    () => { pauseAt(mark[1]); select(mark[0], true) }, !ready)
  const shifted = copy && fit.cues.map(c => ({ ...c, start: c.start + copy.delta, end: c.end + copy.delta }))
  bind($('balance'), copy ? `Export Shift ${signed(copy.delta)} ms · ${copy.worsened}/${errors.length + 2} worse` : '',
    () => exportSrt(shifted, 'balanced'))
  bind($('refit'), refit ? `Export best fit · ±${bound} ms · May move pins` : '', () => exportSrt(refit, 'refit'))
  const peak = worst ? `Worst #${checks[worstAt][0] + 1} · ${offset(worst)}` : checks.length ? 'On time' : ''
  $('reading').textContent = bound ? `Pins · ${peak}\nAny fit misses ≥${bound} ms${note}` : peak || 'Mark another sound'
  const choices = [['Original', source?.cues], ['Pinned', fit?.cues, Math.abs(worst || 0)],
    ['Shift', shifted, copy?.max], ['Best fit', refit, bound]]
  $('mix').replaceChildren(...choices.filter(([, cues]) => cues).map(([name, cues, ms]) =>
    set(make('button'), { cues, textContent: ms ? `${name} · ${ms} ms` : name, onclick: () => preview(cues) })))
  preview(fit?.cues || source?.cues, index)
}

// Switching replaces just the captions. Downloads and navigation use these same times.
// Reuse one native track. A WeakMap lets each set of prepared cues go when its proposal expires.
const cache = new WeakMap(), plain = text => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;')
function preview(cues, index = selected) {
  active = cues
  for (const b of $('mix').children) b.ariaPressed = String(b.cues === cues)
  if (index != null) select(index)
  track.mode = source?.crowded ? 'hidden' : 'showing'
  for (const cue of Array.from(track.cues).reverse()) track.removeCue(cue)
  if (!ready || source?.crowded || !cues) return
  const cue = c => set(new VTTCue(c.start / 1000, c.end / 1000, plain(c.text)), { line: -4 })
  if (!cache.has(cues)) cache.set(cues, cues.map(cue))
  for (const entry of cache.get(cues)) track.addCue(entry)
}

const show = (text, error) => set($('status'), { textContent: text, className: error ? 'error' : '' })

// Only rebuild after a readiness transition. Repeated duration events must not change a live choice.
video.onloadedmetadata = video.ondurationchange = video.onerror = () => update(selected, true)
function update(index = selected, media = false) {
  const [a, b] = pins(), playable = !!video.readyState && video.duration > 0 && !video.error, off = !source || !playable
  if (media && !video.error && playable === ready) return showTime()
  if (playable && !ready && edit.sample) pauseAt(edit.four ? 8000 : 2000)
  ready = playable
  fit = null
  try {
    if (a || b) fit = calibrate(source.cues, [a, b])
    if (video.error) throw Error('Cannot play this video. Try another format.')
    if (!fit) show(!source ? 'Open an SRT.' : ready ? 'Export with one pin. Two fix drift.' : 'Open a video.')
    else show(a && b ? `Pins · Time scale ${fit.scale.toPrecision(6)}×` : `Shift ${signed(fit.shift)} ms`)
  } catch (error) { show(error.message, true) }
  for (const [id, disabled] of Object.entries({ back: !ready, ahead: !ready, near: off, jump: off,
    save: !fit, undo: edit.history.length === 1, reset: !(a || b) })) $(id).disabled = disabled
  for (const [key, pin] of [['A', a], ['B', b]])
    $(key.toLowerCase()).textContent = pin ? `Replace ${key} #${pin[0] + 1} · ${clock(pin[1])}` : 'Set ' + key
  $('count').textContent = source ? `${source.crowded ? 'CC off · overlap' : source.name} · ${source.cues.length}` : ''
  $('steps').hidden = !ready || !edit.sample || edit.four
  review(index)
}

// A new video keeps a real SRT and its selection. A new SRT keeps a real video.
// Sample media, checks and undo history never carry over to the user's files.
function load(srt, file) {
  if (window.onbeforeunload && !confirm('Discard pins and checks?')) return
  const four = trials.includes(srt), sample = four || demos.includes(srt)
  $('challenge').hidden = !four
  for (const [box, pair] of [[$('cut'), demos], [$('variant'), trials]])
    set(box, { checked: false, onchange() { source = pair[Number(box.checked)]; update() } })
  if (file || sample || edit?.sample) {
    preview([], null)
    URL.revokeObjectURL(video.src)
    video.removeAttribute('src')
    if (file || sample) video.src = file ? URL.createObjectURL(file) : 'beacon.webm'
    video.load()
  }
  edit = { sample, four, history: four ? [[null, null], [[0, 2000], [3, 14000]]] : [[null, null]],
    marks: four ? [[1, 8000], [2, 8420]] : sample ? [[1, 8000]] : [] }
  const n = srt?.cues.length || 0, range = i => new Option(`${i + 1}–${Math.min(i + 50, n)}`, i)
  page.replaceChildren(...Array.from({ length: Math.ceil(n / 50) }, (_, i) => range(i * 50)))
  source = srt
  if (!file) rows.scrollTop = 0
  update(file && srt ? selected : four ? 1 : 0)
}

// Navigation and editing
$('back').onclick = $('ahead').onclick = e => pauseAt(now() + e.currentTarget.value * (e.shiftKey ? 10 : 100), 'nudge')
$('jump').onclick = () => pauseAt(active[selected].start, 'cue')
const nearest = t => active.reduce((row, c, i) => Math.abs(c.start - t) < Math.abs(active[row].start - t) ? i : row, 0)
$('near').onclick = () => select(nearest(now()), true)
page.onchange = () => select(Number(page.value), true)
$('undo').onclick = () => { edit.history.pop(); update() }
$('reset').onclick = () => { edit.history.push([null, null]); update() }
$('skip').onchange = () => { markAt(selected).skip = $('skip').checked; review(selected) }

// Marking replaces any observation at the same start. Deleting targets only the chosen row.
$('del-check').onclick = () => record(selected)
function record(index, ms) {
  edit.marks = edit.marks.filter(([i]) => ms == null ? i !== index : startOf(i) !== startOf(index))
  if (ms != null) edit.marks.unshift([index, ms])
  review(index)
}

// Each action supplies a pin slot (null for a check) and an optional demo bell index.
const actions = [['a', 0], ['b', 1], ['check', null], ['first', 0, 0], ['last', 1, 2], ['middle', null, 1]]
// Shift applies only to the manual Mark sound button. It never deletes a pin or a numbered demo cue.
for (const [id, slot, cue] of actions) $(id).onclick = e => {
  pauseAt(bells[cue])
  const i = cue ?? selected, ms = bells[cue] ?? now(), prior = pins()[slot]
  if (slot === null) return record(i, id === 'check' && e.shiftKey ? null : ms)
  if (prior?.[0] === i && prior[1] === ms) return select(i)
  edit.history.push(pins().map((pin, k) => (k === slot ? [i, ms] : pin)))
  update(i)
}

// File commands
// A late file read must never overwrite a newer choice.
$('file').onchange = $('media').onchange = async function ({ target: { files: [file] } }) {
  // Clearing the input lets the same file be chosen again after a failed import.
  if (file) { last = file; this.value = '' } else return
  if (this === $('media')) return load(edit.sample ? null : source, file)
  try { if (file.size > 4 * 1024 * 1024) throw Error('Choose an SRT up to 4 MiB.')
    // Preserve the byte order mark as text. Only the video branch supplies a second argument to load().
    const text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(await file.arrayBuffer())
    if (last === file) load(readSrt(text, file.name))
  } catch (e) { if (file === last) show(`${e.name === 'TypeError' ? 'Use UTF-8.' : e.message} Track unchanged.`, true) }
}

// Name each result explicitly. Reopening and exporting a copy should never stack filename suffixes.
function exportSrt(cues, tag) {
  const href = URL.createObjectURL(new Blob([serialize(source.lines, cues)], { type: 'application/x-subrip' }))
  const base = source.name.replace(/(?:\.(?:synced|balanced|refit))*\.(?:srt|txt)$/i, '')
  set(make('a'), { href, download: `${base}.${tag}.srt` }).click()
  setTimeout(() => URL.revokeObjectURL(href), 30000)
}
$('save').onclick = () => exportSrt(fit.cues, 'synced')

$('demo').onclick = () => { last = null; load(demos[0]) }

// Only ?pin and ?four select an alternate example. User files and times never enter a URL.
// Keep the viewport still during a reload so an early second click hits the intended button.
history.scrollRestoration = 'manual'
load(pinTest || location.search === '?four' ? trials[0] : demos[0])

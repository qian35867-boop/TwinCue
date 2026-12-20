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

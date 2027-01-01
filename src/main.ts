import '@fontsource/atkinson-hyperlegible/400.css';
import '@fontsource/atkinson-hyperlegible/700.css';
import './styles.css';
import * as alphaTab from '@coderline/alphatab';
import { micErrorMessage, openMic, type Mic } from './audio/mic';
import { judge } from './audio/judge';
import { NoteTracker, type Pluck } from './audio/noteTracker';
import { detectPitch, freqToMidi, noteName, noteNameWithOctave, rms } from './audio/pitch';
import { DEMO_DUET_TEX, DEMO_TEX } from './demo';
import { STANDARD_TUNING } from './fingering';
import { fretboardSvg } from './fretboard';
import { Session } from './session';
import { buildSong, parseScore, playableTracks, type Song } from './song';
import { TabView } from './tabView';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

let song: Song;
let session: Session;
let mic: Mic | null = null;
/** Notes heard on the last pluck, which may still be sounding. */
let ringing: number[] = [];
/** Bumped whenever the microphone is released, so a slow permission prompt cannot reopen it. */
let micGeneration = 0;

const tabView = new TabView($('tab'));

// ---- Screens ----

type Screen = 'song' | 'tune' | 'practice' | 'results';

function show(screen: Screen) {
  stopMic();
  for (const id of ['song', 'tune', 'practice', 'results']) $(id).hidden = id !== screen;
  document.querySelectorAll<HTMLButtonElement>('nav button').forEach((b) => {
    if (b.dataset.screen === screen) b.setAttribute('aria-current', 'page');
    else b.removeAttribute('aria-current');
  });
  if (screen === 'practice') {
    tabView.refresh();
    renderCue();
  }
  if (screen === 'results') renderResults();
}

document.querySelectorAll<HTMLButtonElement>('nav button').forEach((button) => {
  button.addEventListener('click', () => show(button.dataset.screen as Screen));
});

function stopMic() {
  micGeneration++;
  mic?.stop();
  mic = null;
  $('start').textContent = 'Start';
  $('tune-start').textContent = 'Start tuner';
  $('level').style.width = '0';
}

async function startMic(onFrame: (frame: Float32Array, time: number) => void) {
  stopMic();
  const generation = micGeneration;
  const opened = await openMic(onFrame);
  if (generation !== micGeneration) {
    opened.stop();
    return null;
  }
  mic = opened;
  return opened;
}

// ---- Song ----

let fileBytes: Uint8Array | null = null;

function useSong(next: Song) {
  song = next;
  ringing = [];
  session = new Session(song.steps.map((s) => s.notes.map((n) => n.midi)));
  tabView.load(song, session);
  say('');
}

const demoSong = (tex = DEMO_TEX) =>
  buildSong(alphaTab.importer.ScoreLoader.loadAlphaTex(tex, new alphaTab.Settings()), 0);

function loadFile() {
  if (!fileBytes) return;
  const status = $('song-status');
  try {
    // Parse again each time: building a song edits the score.
    const score = parseScore(fileBytes);
    const select = $<HTMLSelectElement>('track');
    useSong(buildSong(score, Number(select.value), $<HTMLInputElement>('octave').checked));
    status.textContent = [`Ready: ${song.steps.length} notes or chords.`, ...song.warnings].join('\n');
  } catch (error) {
    status.textContent = error instanceof Error ? error.message : 'That file could not be read.';
  }
}

$<HTMLInputElement>('file').addEventListener('change', async (event) => {
  const file = (event.target as HTMLInputElement).files?.[0];
  if (!file) return;
  try {
    const bytes = new Uint8Array(await file.arrayBuffer());
    const score = parseScore(bytes);
    const tracks = playableTracks(score);
    if (tracks.length === 0) throw new Error('no pitched tracks');
    fileBytes = bytes;
    const select = $<HTMLSelectElement>('track');
    select.replaceChildren(
      ...tracks.map((i) => new Option(score.tracks[i].name || `Track ${i + 1}`, String(i))),
    );
    $('track-row').hidden = tracks.length < 2;
    $('octave-row').hidden = score.tracks[tracks[0]].staves.some((s) => s.isStringed);
    $<HTMLInputElement>('octave').checked = false;
    $('file-options').hidden = false;
    loadFile();
  } catch (error) {
    console.error(error);
    $('song-status').textContent =
      'That file could not be read. Choose a Guitar Pro or MusicXML file with a melody in it.';
  }
});
$('track').addEventListener('change', loadFile);
$('octave').addEventListener('change', loadFile);

function useDemo(tex: string) {
  fileBytes = null;
  $('file-options').hidden = true;
  $<HTMLInputElement>('file').value = '';
  useSong(demoSong(tex));
  show('practice');
}
$('use-demo').addEventListener('click', () => useDemo(DEMO_TEX));
$('use-duet').addEventListener('click', () => useDemo(DEMO_DUET_TEX));

// ---- Practice ----

function say(text: string, kind: '' | 'wrong' | 'correct' = '') {
  const heard = $('heard');
  heard.textContent = text;
  heard.className = `heard ${kind}`;
}

const where = (n: { string: number; fret: number }) =>
  `String ${n.string}, ${n.fret === 0 ? 'open' : `fret ${n.fret}`}`;

/** Low to high, the order a learner reads a chord. */
const names = (notes: { midi: number }[]) =>
  [...notes].sort((a, b) => a.midi - b.midi).map((n) => noteName(n.midi)).join(' + ');
const places = (notes: { string: number; fret: number }[]) => notes.map(where).join(' and ');

function renderCue() {
  const step = song.steps[session.index];
  const next = song.steps[session.index + 1];
  $('cue-note').textContent = step ? names(step.notes) : '✓';
  $('cue-note').classList.toggle('chord', (step?.notes.length ?? 0) > 1);
  $('cue-position').textContent = step ? places(step.notes) : 'Song finished';
  $('cue-next').textContent = next
    ? `Next: ${names(next.notes)}, ${places(next.notes).toLowerCase()}`
    : step ? 'This is the last one.' : '';
  $('fretboard').innerHTML = step ? fretboardSvg(step.notes) : '';
  $<HTMLButtonElement>('back').disabled = session.index === 0;
  $<HTMLButtonElement>('skip').disabled = session.done;
  tabView.update();
}

const threshold = () => {
  // Slider 0..100 maps from loud-only (0.08) to very sensitive (0.002).
  const value = Number($<HTMLInputElement>('sensitivity').value);
  return 0.08 * (0.002 / 0.08) ** (value / 100);
};

function heard(pluck: Pluck) {
  if (session.done) return;
  const expected = session.expected[session.index];
  const verdict = judge(pluck, expected, ringing);
  if (verdict.result === 'unclear') {
    say('Could not make that out. Pluck again.');
    return;
  }
  ringing = expected.filter((midi) => !verdict.missing.includes(midi));
  session.attempt(verdict.result === 'correct');
  if (verdict.result === 'correct') {
    say('Correct', 'correct');
    renderCue();
    if (session.done) show('results');
    return;
  }
  if (expected.length > 1) {
    const missing = verdict.missing.map(noteNameWithOctave).join(' and ');
    say(`Did not hear ${missing}. Pluck the notes together.`, 'wrong');
  } else if (verdict.heard !== null) {
    const off = verdict.heard - expected[0];
    const hint =
      Math.abs(off) < 1 ? `${off > 0 ? 'A bit sharp' : 'A bit flat'}. Check your tuning.`
      : `Play ${noteNameWithOctave(expected[0])}.`;
    say(`Heard ${noteNameWithOctave(verdict.heard)}. ${hint}`, 'wrong');
  } else {
    say(`That was not ${noteNameWithOctave(expected[0])}. Try again.`, 'wrong');
  }
  tabView.flashWrong();
}

$('start').addEventListener('click', async () => {
  if (mic) {
    stopMic();
    say('Paused.');
    return;
  }
  if (session.done) restart();
  let tracker: NoteTracker | null = null;
  try {
    const opened = await startMic((frame, time) => {
      if (!tracker) return;
      tracker.threshold = threshold();
      $('level').style.width = `${Math.min(100, Math.sqrt(rms(frame.subarray(-1024))) * 200)}%`;
      const pluck = tracker.process(frame, time);
      if (pluck) heard(pluck);
    });
    if (!opened) return;
    tracker = new NoteTracker(opened.sampleRate);
    $('start').textContent = 'Pause';
    say('Listening. Play what is marked blue.');
  } catch (error) {
    say(micErrorMessage(error), 'wrong');
  }
});

function restart() {
  ringing = [];
  session = new Session(session.expected);
  tabView.setSession(session);
  say(mic ? 'Listening. Play what is marked blue.' : '');
  renderCue();
}

$('back').addEventListener('click', () => { ringing = []; session.back(); say(''); renderCue(); });
$('skip').addEventListener('click', () => {
  ringing = [];
  session.skip();
  say('');
  renderCue();
  if (session.done) show('results');
});
$('restart').addEventListener('click', restart);
$('finish').addEventListener('click', () => show('results'));
$('again').addEventListener('click', () => { restart(); show('practice'); });

// ---- Results ----

function renderResults() {
  const report = $('report');
  const accuracy = session.accuracy();
  if (accuracy === null) {
    report.innerHTML = '<p>Nothing to report yet. Go to Practise, press Start and play.</p>';
    return;
  }
  const spots = new Map<string, { label: string; times: number; bars: Set<number> }>();
  const bars = new Set<number>();
  for (const i of session.missed()) {
    const step = song.steps[i];
    const label = `${names(step.notes)} (${places(step.notes).toLowerCase()})`;
    const spot = spots.get(label) ?? { label, times: 0, bars: new Set<number>() };
    spot.times += Math.max(1, session.wrong[i]);
    spot.bars.add(step.bar);
    bars.add(step.bar);
    spots.set(label, spot);
  }
  const rows = [...spots.values()]
    .sort((a, b) => b.times - a.times)
    .map((s) => `<tr><td>${s.label}</td><td>${s.times}</td><td>${[...s.bars].join(', ')}</td></tr>`);
  const count = (o: string) => session.outcome.filter((x) => x === o).length;
  report.innerHTML = `
    <p class="score">${Math.round(accuracy * 100)}%</p>
    <p>right first time. ${count('clean') + count('retried')} of ${song.steps.length} notes played,
       ${count('skipped')} skipped.</p>
    ${
      rows.length
        ? `<h2>Notes you missed most</h2>
           <table><thead><tr><th>Note</th><th>Misses</th><th>Bars</th></tr></thead><tbody>${rows.join('')}</tbody></table>
           <p>Bars to repeat: ${[...bars].sort((a, b) => a - b).join(', ')}</p>`
        : '<p>No missed notes.</p>'
    }`;
}

// ---- Tuner ----

const tunerStrings = STANDARD_TUNING.map((midi, i) => ({ midi, number: i + 1 })).reverse();
$('strings').replaceChildren(
  ...tunerStrings.map(({ midi, number }) => {
    const li = document.createElement('li');
    li.id = `string-${number}`;
    li.innerHTML = `<strong>${noteName(midi)}</strong>String ${number}`;
    return li;
  }),
);

$('tune-start').addEventListener('click', async () => {
  if (mic) return stopMic();
  document.querySelectorAll('#strings li').forEach((li) => li.classList.remove('ok', 'active'));
  let sampleRate = 0;
  let lastRead = 0;
  let recent: number[] = [];
  let inTuneSince: number | null = null;
  try {
    const opened = await startMic((frame, time) => {
      if (!sampleRate || time - lastRead < 80) return;
      lastRead = time;
      const recentAudio = frame.subarray(frame.length - 4096);
      const freq = rms(recentAudio) > 0.004 ? detectPitch(recentAudio, sampleRate) : null;
      if (freq === null) {
        recent = [];
        inTuneSince = null;
        return;
      }
      recent = [...recent, freqToMidi(freq)].slice(-5);
      const midi = [...recent].sort((a, b) => a - b)[recent.length >> 1];
      const target = tunerStrings.reduce((a, b) =>
        Math.abs(b.midi - midi) < Math.abs(a.midi - midi) ? b : a,
      );
      const cents = Math.round((midi - target.midi) * 100);
      const good = Math.abs(cents) <= 5;
      inTuneSince = good ? (inTuneSince ?? time) : null;

      $('tune-note').textContent = noteName(midi);
      $('needle').style.left = `${50 + Math.max(-50, Math.min(50, cents))}%`;
      $('tune-advice').textContent = good
        ? `String ${target.number} is in tune`
        : `String ${target.number}: ${cents < 0 ? 'too low, tighten' : 'too high, loosen'}`;
      document.querySelectorAll('#strings li').forEach((li) => li.classList.remove('active'));
      const item = $(`string-${target.number}`);
      item.classList.add('active');
      if (inTuneSince !== null && time - inTuneSince > 400) item.classList.add('ok');
      else if (!good) item.classList.remove('ok');
    });
    if (!opened) return;
    sampleRate = opened.sampleRate;
    $('tune-start').textContent = 'Stop tuner';
    $('tune-status').textContent = 'Listening. Pluck one string at a time.';
  } catch (error) {
    $('tune-status').textContent = micErrorMessage(error);
  }
});

useSong(demoSong());
show('song');

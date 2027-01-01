// Plays the demo melody into the real app through Chrome's fake microphone.
// Start the dev server first (npm run dev), then: npm run e2e [screenshot-folder]
import { writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { mix } from '../tests/synth.ts';

const URL = process.env.APP_URL ?? 'http://localhost:5173';
const out = process.argv[2] ?? mkdtempSync(join(tmpdir(), 'plucklight-'));
const SR = 48000;
const melody = [64, 64, 65, 67, 67, 65, 64, 62, 60, 60, 62, 64, 64, 62, 62,
  64, 64, 65, 67, 67, 65, 64, 62, 60, 60, 62, 64, 62, 60, 60];
const played = [...melody.slice(0, 2), 62, ...melody.slice(2)]; // one wrong note
const gap = 0.55;
const seconds = 2 + played.length * gap + 2;
// The bass demo: pairs plucked together, with the first bass note left out once.
const duet = [[64, 48], 64, 65, 67, [67, 47], 65, 64, 62, [60, 45], 60, 62, 64, [64, 50], 62, [62, 47]];
const playedDuet = [64, ...duet];
// Which string each pitch is played on, so a new pluck stops the old note.
const stringOf = (m) => (m >= 64 ? 1 : m >= 59 ? 2 : m >= 50 ? 4 : 5);
const freq = (m) => 440 * 2 ** ((m - 69) / 12);
const record = (list, name) => writeWav(join(out, name), mix(
  list.flatMap((step, i) => [step].flat().map((m, n) => ({ at: 2 + i * gap + n * 0.012, freq: freq(m), amp: 0.35, string: stringOf(m) }))),
  2 + list.length * gap + 2,
  SR,
));

function writeWav(path, signal) {
  const wav = Buffer.alloc(44 + signal.length * 2);
  wav.write('RIFF', 0);
  wav.writeUInt32LE(36 + signal.length * 2, 4);
  wav.write('WAVEfmt ', 8);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(SR, 24);
  wav.writeUInt32LE(SR * 2, 28);
  wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34);
  wav.write('data', 36);
  wav.writeUInt32LE(signal.length * 2, 40);
  signal.forEach((v, i) => wav.writeInt16LE(Math.round(Math.max(-1, Math.min(1, v)) * 32767), 44 + i * 2));
  writeFileSync(path, wav);
  return path;
}

const launch = (wavPath) => chromium.launch({
  channel: 'chrome',
  args: [
    '--use-fake-ui-for-media-stream',
    '--use-fake-device-for-media-stream',
    `--use-file-for-fake-audio-capture=${wavPath}%noloop`,
  ],
});
const browser = await launch(record(played, 'melody.wav'));
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
const errors = [];
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
page.on('pageerror', (e) => errors.push(e.message));

await page.goto(URL);
await page.screenshot({ path: join(out, 'song.png') });
await page.click('#use-demo');
await page.waitForSelector('.marker.now', { timeout: 15000 });
console.log('markers', await page.locator('.marker').count());
await page.screenshot({ path: join(out, 'practice.png') });
await page.click('#start');

const log = [];
let shot = false;
const deadline = Date.now() + (seconds + 5) * 1000;
while (Date.now() < deadline) {
  const text = await page.textContent('#heard');
  if (text && text !== log.at(-1)) log.push(text);
  if (!shot && (await page.locator('.marker.correct').count()) >= 6) {
    await page.screenshot({ path: join(out, 'playing.png') });
    shot = true;
  }
  if (await page.isVisible('#results')) break;
  await page.waitForTimeout(40);
}
console.log('messages', [...new Set(log)]);
console.log('results', (await page.innerText('#results')).replace(/\n+/g, ' | '));
console.log('finished', await page.isVisible('#results'));
await page.screenshot({ path: join(out, 'results.png') });

// A MusicXML upload with no tab information.
const xml = `<?xml version="1.0"?><score-partwise version="3.1"><part-list><score-part id="P1"><part-name>Melody</part-name></score-part></part-list><part id="P1"><measure number="1"><attributes><divisions>1</divisions><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>G</sign><line>2</line></clef></attributes>${['C', 'D', 'E', 'G']
  .map((s) => `<note><pitch><step>${s}</step><octave>4</octave></pitch><duration>1</duration><type>quarter</type></note>`)
  .join('')}</measure></part></score-partwise>`;
await page.click('nav [data-screen=song]');
await page.setInputFiles('#file', { name: 'test.musicxml', mimeType: 'text/xml', buffer: Buffer.from(xml) });
await page.waitForFunction(() => document.querySelector('#song-status').textContent);
console.log('upload', await page.textContent('#song-status'));
await page.click('nav [data-screen=practice]');
await page.waitForTimeout(1500);
console.log('upload markers', await page.locator('.marker').count());
await page.screenshot({ path: join(out, 'upload.png') });

await page.setViewportSize({ width: 390, height: 844 });
await page.waitForTimeout(1500);
await page.screenshot({ path: join(out, 'phone.png'), fullPage: true });
await page.click('nav [data-screen=tune]');
await page.click('#tune-start');
await page.waitForTimeout(3200);
console.log('tuner', await page.textContent('#tune-note'), await page.textContent('#tune-advice'));

const second = await launch(record(playedDuet, 'duet.wav'));
const duetPage = await second.newPage({ viewport: { width: 1280, height: 900 } });
duetPage.on('pageerror', (e) => errors.push(e.message));
await duetPage.goto(URL);
await duetPage.click('#use-duet');
await duetPage.waitForSelector('.marker.now');
await duetPage.screenshot({ path: join(out, 'duet.png') });
await duetPage.click('#start');
const duetLog = [];
const duetDeadline = Date.now() + (playedDuet.length * gap + 8) * 1000;
while (Date.now() < duetDeadline && !(await duetPage.isVisible('#results'))) {
  const text = await duetPage.textContent('#heard');
  if (text && text !== duetLog.at(-1)) duetLog.push(text);
  await duetPage.waitForTimeout(40);
}
console.log('duet messages', [...new Set(duetLog)]);
console.log('duet results', (await duetPage.innerText('#results')).replace(/\n+/g, ' | '));
await second.close();

console.log('errors', errors);
console.log('screenshots', out);
await browser.close();

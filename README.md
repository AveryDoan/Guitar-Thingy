# Plucklight

Practise reading guitar tab. It listens through the microphone and waits until you play the right note.

## How listening works

Each time you pluck, the app compares the spectrum before and after, and checks that every
expected note appears in what was added. On a Mac, set the microphone mode (menu bar, while the
mic is in use) to Standard rather than Voice Isolation.

## Run it

```sh
npm install
npm run dev
```

Open the address it prints (usually http://localhost:5173). The microphone only works on
localhost or over https.

## Check it

- `npm test`: pitch detection, pluck detection, file reading and wait mode.
- `npm run e2e`: with `npm run dev` running, plays a synthetic melody into the app in Google Chrome.
- `npm run build`: type-check and production build.

## What version 1 does not do

- Notes an octave, an octave and a fifth, or two octaves above another note played with them
  cannot be verified: the lower note's overtones contain the same frequencies.
- Repeats are not followed; each bar is practised once.
- No saved library, bar looping, speed control, fingering letters or PDF/photo reading.
- Nothing is saved: reloading the page clears the song and results.

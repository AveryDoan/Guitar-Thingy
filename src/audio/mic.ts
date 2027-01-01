import { FRAME_SIZE } from './noteTracker';

const POLL_MS = 20;

export interface Mic {
  sampleRate: number;
  stop(): void;
}

/** Opens the microphone and hands audio frames to `onFrame`. Nothing is stored or sent. */
export async function openMic(
  onFrame: (frame: Float32Array, timeMs: number) => void,
): Promise<Mic> {
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new Error('This page cannot use the microphone. Open it on localhost or over https.');
  }
  const stream = await navigator.mediaDevices.getUserMedia({
    // Voice processing treats a guitar as noise, so every kind of it is turned off.
    audio: {
      echoCancellation: false,
      noiseSuppression: false,
      autoGainControl: false,
      voiceIsolation: false,
      channelCount: 1,
    } as MediaTrackConstraints,
  });
  const context = new AudioContext();
  await context.resume();
  const analyser = context.createAnalyser();
  analyser.fftSize = FRAME_SIZE;
  // Cut rumble and mains hum below the low E string (82 Hz).
  const highPass = () =>
    new BiquadFilterNode(context, { type: 'highpass', frequency: 65, Q: Math.SQRT1_2 });
  context.createMediaStreamSource(stream).connect(highPass()).connect(highPass()).connect(analyser);
  const frame = new Float32Array(FRAME_SIZE);
  const timer = setInterval(() => {
    analyser.getFloatTimeDomainData(frame);
    onFrame(frame, context.currentTime * 1000);
  }, POLL_MS);

  return {
    sampleRate: context.sampleRate,
    stop() {
      clearInterval(timer);
      stream.getTracks().forEach((track) => track.stop());
      void context.close();
    },
  };
}

export function micErrorMessage(error: unknown): string {
  const name = error instanceof DOMException ? error.name : '';
  if (name === 'NotAllowedError') {
    return 'Microphone access is blocked. Allow it in your browser’s site settings, then press Start again.';
  }
  if (name === 'NotFoundError') return 'No microphone found. Plug one in, then press Start again.';
  return error instanceof Error ? error.message : 'The microphone could not be opened.';
}

import { TimerAmbientType } from '../types';

let audioCtx: AudioContext | null = null;
let ambientSource: AudioBufferSourceNode | null = null;
let ambientGain: GainNode | null = null;
let rainLfo: OscillatorNode | null = null;
let currentAmbientType: TimerAmbientType = 'off';

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;
  if (!audioCtx) {
    audioCtx = new Ctx();
  }
  if (audioCtx.state === 'suspended') {
    void audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

/**
 * Plays a warm, resonant harmonic chime when a Pomodoro focus or break interval finishes.
 */
export function playCompletionChime(phaseCompleted: 'focus' | 'break' = 'focus'): void {
  const ctx = getAudioContext();
  if (!ctx) return;

  const now = ctx.currentTime;
  const notes = phaseCompleted === 'focus' ? [523.25, 659.25, 783.99, 1046.5] : [440, 554.37, 659.25];

  notes.forEach((freq, idx) => {
    const start = now + idx * 0.13;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, start);

    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(0.14, start + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + 1.45);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(start);
    osc.stop(start + 1.5);
  });
}

function stopAmbientNodes() {
  if (rainLfo) {
    try {
      rainLfo.stop();
      rainLfo.disconnect();
    } catch {
      // Ignore cleanup errors
    }
    rainLfo = null;
  }
  if (ambientSource) {
    try {
      ambientSource.stop();
      ambientSource.disconnect();
    } catch {
      // Ignore cleanup errors
    }
    ambientSource = null;
  }
  if (ambientGain) {
    try {
      ambientGain.disconnect();
    } catch {
      // Ignore cleanup errors
    }
    ambientGain = null;
  }
}

function createNoiseBuffer(ctx: AudioContext, type: Exclude<TimerAmbientType, 'off'>): AudioBuffer {
  const seconds = 4;
  const sampleRate = ctx.sampleRate;
  const length = sampleRate * seconds;
  const buffer = ctx.createBuffer(1, length, sampleRate);
  const data = buffer.getChannelData(0);

  if (type === 'brown') {
    let lastOut = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      lastOut = (lastOut + 0.02 * white) / 1.02;
      data[i] = Math.max(-1, Math.min(1, lastOut * 3.2));
    }
    // Crossfade end into start for seamless loop
    const fadeSamples = Math.min(2048, Math.floor(length / 8));
    for (let i = 0; i < fadeSamples; i++) {
      const t = i / fadeSamples;
      data[i] = data[i] * t + data[length - fadeSamples + i] * (1 - t);
    }
    return buffer;
  }

  // Pink noise (Paul Kellet's refined filter) for both 'pink' and 'rain' base
  let b0 = 0;
  let b1 = 0;
  let b2 = 0;
  let b3 = 0;
  let b4 = 0;
  let b5 = 0;
  let b6 = 0;
  for (let i = 0; i < length; i++) {
    const white = Math.random() * 2 - 1;
    b0 = 0.99886 * b0 + white * 0.0555179;
    b1 = 0.99332 * b1 + white * 0.0750759;
    b2 = 0.969 * b2 + white * 0.153852;
    b3 = 0.8665 * b3 + white * 0.3104856;
    b4 = 0.55 * b4 + white * 0.5329522;
    b5 = -0.7616 * b5 - white * 0.016898;
    const pink = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.11;
    b6 = white * 0.115926;

    if (type === 'rain') {
      // Layer subtle stochastic raindrop transients over warm pink wash
      const drop = Math.random() < 0.0022 ? (Math.random() * 2 - 1) * 0.45 : 0;
      data[i] = Math.max(-1, Math.min(1, pink * 0.85 + drop));
    } else {
      data[i] = Math.max(-1, Math.min(1, pink));
    }
  }
  const fadeSamples = Math.min(2048, Math.floor(length / 8));
  for (let i = 0; i < fadeSamples; i++) {
    const t = i / fadeSamples;
    data[i] = data[i] * t + data[length - fadeSamples + i] * (1 - t);
  }
  return buffer;
}

export function setAmbientSound(type: TimerAmbientType, volume = 0.35): void {
  const safeVol = Math.max(0.01, Math.min(1, volume));
  if (type === 'off') {
    currentAmbientType = 'off';
    stopAmbientNodes();
    return;
  }

  const ctx = getAudioContext();
  if (!ctx) return;

  if (type === currentAmbientType && ambientGain && ambientSource) {
    ambientGain.gain.setTargetAtTime(safeVol * 0.38, ctx.currentTime, 0.08);
    return;
  }

  stopAmbientNodes();
  currentAmbientType = type;

  const source = ctx.createBufferSource();
  source.buffer = createNoiseBuffer(ctx, type);
  source.loop = true;

  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.001, ctx.currentTime);
  gain.gain.exponentialRampToValueAtTime(safeVol * 0.38, ctx.currentTime + 0.35);

  if (type === 'rain') {
    const lowpass = ctx.createBiquadFilter();
    lowpass.type = 'lowpass';
    lowpass.frequency.setValueAtTime(1950, ctx.currentTime);

    const highpass = ctx.createBiquadFilter();
    highpass.type = 'highpass';
    highpass.frequency.setValueAtTime(220, ctx.currentTime);

    // Slow gentle swell like rainfall wind
    const lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    lfo.frequency.setValueAtTime(0.14, ctx.currentTime);
    lfoGain.gain.setValueAtTime(320, ctx.currentTime);
    lfo.connect(lfoGain);
    lfoGain.connect(lowpass.frequency);
    lfo.start();
    rainLfo = lfo;

    source.connect(highpass);
    highpass.connect(lowpass);
    lowpass.connect(gain);
  } else if (type === 'brown') {
    const lowpass = ctx.createBiquadFilter();
    lowpass.type = 'lowpass';
    lowpass.frequency.setValueAtTime(520, ctx.currentTime);
    source.connect(lowpass);
    lowpass.connect(gain);
  } else {
    const lowpass = ctx.createBiquadFilter();
    lowpass.type = 'lowpass';
    lowpass.frequency.setValueAtTime(2800, ctx.currentTime);
    source.connect(lowpass);
    lowpass.connect(gain);
  }

  gain.connect(ctx.destination);
  source.start();

  ambientSource = source;
  ambientGain = gain;
}

export function stopAllTimerAudio(): void {
  currentAmbientType = 'off';
  stopAmbientNodes();
}

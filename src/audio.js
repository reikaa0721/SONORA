import { quiet } from './visuals.js';

export const media = new Audio();
media.preload = 'metadata';

let context;
let analyser;
let gain;
let frequencies;
let sourceUrl;

export function startAudio() {
  if (!context) {
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    if (!AudioContext) throw new Error('Web Audio is unavailable');
    context = new AudioContext();
    analyser = context.createAnalyser();
    analyser.fftSize = 8192;
    analyser.minDecibels = -85;
    analyser.maxDecibels = -16;
    analyser.smoothingTimeConstant = .74;
    gain = context.createGain();
    context.createMediaElementSource(media).connect(analyser).connect(gain).connect(context.destination);
    frequencies = new Uint8Array(analyser.frequencyBinCount);
  }
  return context.resume();
}

export function loudness(value) {
  if (gain) gain.gain.setTargetAtTime(value, context.currentTime, .025);
}

export function setSource(blob, loop) {
  if (sourceUrl) URL.revokeObjectURL(sourceUrl);
  sourceUrl = URL.createObjectURL(blob);
  media.loop = loop;
  media.src = sourceUrl;
}

export function readSpectrum() {
  if (!analyser || media.paused || media.ended || media.readyState < 2 || context.state !== 'running') return quiet;

  analyser.getByteFrequencyData(frequencies);
  const spacing = context.sampleRate / analyser.fftSize;
  const bins = new Float32Array(64);
  const logRange = Math.log(minNyquist() / 20);
  const edges = [0, 0, 0];
  const counts = [0, 0, 0];
  for (let i = 0; i < bins.length; i++) {
    const low = 20 * Math.exp(logRange * i / bins.length);
    const high = 20 * Math.exp(logRange * (i + 1) / bins.length);
    const from = Math.round(low / spacing);
    const to = Math.min(frequencies.length, Math.max(from + 1, Math.round(high / spacing)));
    let peak = 0;
    for (let j = from; j < to; j++) peak = Math.max(peak, frequencies[j]);
    bins[i] = peak / 255;
    const band = low < 180 ? 0 : low < 2000 ? 1 : 2;
    edges[band] += bins[i];
    counts[band]++;
  }
  return { bass: edges[0] / counts[0], mid: edges[1] / counts[1], high: edges[2] / counts[2], bins };
}

function minNyquist() {
  return Math.min(20000, context.sampleRate / 2);
}

export const PEAK_COUNT = 192;
export function peaksFor(channels) {
  const peaks = new Float32Array(PEAK_COUNT);
  const size = channels[0].length;
  for (let i = 0; i < PEAK_COUNT; i++) {
    const start = Math.floor(i * size / PEAK_COUNT);
    const end = Math.floor((i + 1) * size / PEAK_COUNT);
    const stride = Math.max(1, Math.floor((end - start) / 500));
    for (const channel of channels) {
      for (let j = start; j < end; j += stride) peaks[i] = Math.max(peaks[i], Math.abs(channel[j]));
    }
  }
  return peaks;
}

export async function decodePeaks(blob) {
  // Playback streams through the media element even when peak extraction is skipped.
  if (!context || blob.size > 32_000_000) return null;
  const decoded = await context.decodeAudioData(await blob.arrayBuffer());
  return peaksFor(Array.from({ length: decoded.numberOfChannels }, (_, i) => decoded.getChannelData(i)));
}

let demo;

export function demoTrack() {
  if (demo) return demo;
  const rate = 24000;
  const beat = .5;
  const length = 32 * rate;
  const samples = new Float32Array(length);
  const buffer = new ArrayBuffer(44 + length * 2);
  const view = new DataView(buffer);
  const labels = { 0: 'RIFF', 8: 'WAVE', 12: 'fmt ', 36: 'data' };
  for (const [offset, label] of Object.entries(labels)) {
    for (let i = 0; i < label.length; i++) view.setUint8(Number(offset) + i, label.charCodeAt(i));
  }
  view.setUint32(4, buffer.byteLength - 8, true);
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, rate, true);
  view.setUint32(28, rate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  view.setUint32(40, length * 2, true);

  const chords = [[45, 57, 60, 64], [41, 57, 60, 65], [36, 55, 60, 64], [43, 55, 59, 62]];
  const pitch = (note) => 440 * 2 ** ((note - 69) / 12);
  const notes = chords.map((chord) => chord.map(pitch));
  const hz = (frequency, time) => Math.sin(2 * Math.PI * frequency * time);
  let seed = 169;
  let previousNoise = 0;
  for (let i = 0; i < length; i++) {
    const time = i / rate;
    const section = time % 8;
    const step = Math.floor(time / beat);
    const b = time % beat;
    const subbeat = time % (beat / 2);
    const chord = notes[Math.floor(time / 8)];
    const kick = hz(45, b) * Math.exp(-b * 24) + .19 * hz(119, b) * Math.exp(-b * 92);
    const bassFrequency = chord[0] / (step % 4 === 3 ? 1 : 2);
    const bass = (hz(bassFrequency, b) + .22 * hz(bassFrequency * 2, b)) * Math.exp(-b * 4) * Math.min(1, b * 150);
    const arp = chord[1 + (Math.floor(time / (beat / 2)) % 3)] * (step % 8 > 4 ? 2 : 1);
    const bell = Math.sin(2 * Math.PI * arp * subbeat + .8 * hz(arp * 2.01, subbeat) * Math.exp(-subbeat * 18))
      * Math.exp(-subbeat * 10) * Math.min(1, subbeat * 120);
    const pad = (hz(chord[1], section) + hz(chord[2] * 1.002, section) + hz(chord[3] * .998, section))
      * Math.min(1, section * 1.5, (8 - section) * 1.6);
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const noise = seed / 2147483648 - 1;
    const hat = (noise - previousNoise) * Math.exp(-subbeat * (step % 2 ? 44 : 72));
    previousNoise = noise;
    const groove = .7 + .3 * Math.sin(time * Math.PI / 8) ** 2;
    const fade = Math.min(1, time * 125, (32 - time) * 14);
    const sample = (.32 * groove * kick + .24 * bass + .13 * bell + .055 * pad + .072 * hat) * fade;
    samples[i] = sample;
    view.setInt16(44 + i * 2, Math.round(sample * 32767), true);
  }
  demo = { blob: new Blob([buffer], { type: 'audio/wav' }), peaks: peaksFor([samples]) };
  return demo;
}

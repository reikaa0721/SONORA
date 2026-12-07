import './style.css';
import { drawScene, quiet, scenes } from './visuals.js';
import { decodePeaks, demoTrack, loudness, media, readSpectrum, setSource, startAudio } from './audio.js';

const byId = (id) => document.getElementById(id);
const stage = byId('stage');
const canvas = byId('universe');
const art = canvas.getContext('2d', { alpha: false });
const spectrum = byId('spectrum');
const spectrumContext = spectrum.getContext('2d');
const wave = byId('waveform');
const waveContext = wave.getContext('2d');
const trackName = byId('track-name');
const trackInfo = byId('track-info');
const playButton = byId('play-button');
const seek = byId('seek');
const volume = byId('volume');
const fileInput = byId('file');
const status = byId('status');
const demoButton = byId('demo');
const muteButton = byId('mute-button');
const feed = document.querySelector('.feed');
const cards = [...document.querySelectorAll('.scene-card')];
const reduced = matchMedia('(prefers-reduced-motion: reduce)');

let scene = 0;
let playing = false;
let waiting = false;
let track;
let peaks;
let muted = false;
let drag;
let dragDepth = 0;
let redraw = true;
let lastFrame = -Infinity;
const orbit = { x: 0, y: 0 };

function useIcon(button, name) {
  button.querySelector('use').setAttribute('href', '#' + name);
}

function announce(message = '') {
  status.textContent = message;
  status.hidden = !message;
}

function fit(canvas, ctx, maxRatio) {
  const { width, height } = canvas.getBoundingClientRect();
  const ratio = Math.min(maxRatio, devicePixelRatio || 1);
  canvas.width = Math.max(1, Math.round(width * ratio));
  canvas.height = Math.max(1, Math.round(height * ratio));
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  return { width, height };
}

function selectScene(index) {
  scene = index;
  orbit.x = 0;
  orbit.y = 0;
  cards.forEach((card, position) => card.setAttribute('aria-pressed', String(position === index)));
  byId('scene-index').textContent = `FORM 0${index + 1} / 03`;
  byId('scene-name').textContent = scenes[index].name;
  redraw = true;
}

cards.forEach((card, index) => {
  card.addEventListener('click', () => selectScene(index));
  const thumb = card.querySelector('canvas');
  drawScene(thumb.getContext('2d'), thumb.width, thumb.height, index, 1.35, quiet, { x: 0, y: 0 }, true);
});

function updateTransport() {
  const finite = Number.isFinite(media.duration) && media.duration > 0;
  playing = !media.paused && !media.ended && !media.error;
  feed.classList.toggle('live', playing && !waiting);
  byId('feed-label').textContent = playing ? (waiting ? 'BUFFERING' : 'LIVE INPUT') : 'STANDBY';
  useIcon(playButton, playing ? 'pause' : 'play');
  playButton.setAttribute('aria-label', playing ? 'Pause' : track ? 'Play' : 'Play demo');
  seek.disabled = !finite || !!media.error;
  demoButton.childNodes[0].textContent = track?.demo && playing ? 'PAUSE DEMO ' : 'PLAY DEMO ';
  updateTimeline();
}

function timeText(seconds) {
  if (!Number.isFinite(seconds)) return '0:00';
  const minutes = Math.floor(seconds / 60);
  return `${minutes}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;
}

let waveSize = fit(wave, waveContext, 2);

function updateTimeline() {
  const progress = media.duration > 0 && Number.isFinite(media.duration) ? media.currentTime / media.duration : 0;
  seek.value = String(Math.round(progress * 1000));
  seek.setAttribute('aria-valuetext', `${timeText(media.currentTime)} of ${timeText(media.duration)}`);
  byId('elapsed').textContent = timeText(media.currentTime);
  byId('duration').textContent = timeText(media.duration);
  drawWave(progress);
}

function drawWave(progress) {
  const { width, height } = waveSize;
  const step = width < 200 ? 3 : 4;
  const bars = Math.max(1, Math.floor(width / step));
  waveContext.clearRect(0, 0, width, height);
  const scale = peaks ? Math.max(.1, ...peaks) : 1;
  for (let i = 0; i < bars; i++) {
    const fraction = i / bars;
    const value = peaks ? peaks[Math.floor(fraction * peaks.length)] / scale : 0;
    const amplitude = 2 + Math.min(1, value) * (height - 4);
    waveContext.fillStyle = progress > fraction ? '#d54425' : '#a29d90';
    waveContext.fillRect(i * step, (height - amplitude) / 2, step - 1.4, amplitude);
  }
}

function drawSpectrum(bins) {
  const ctx = spectrumContext;
  ctx.clearRect(0, 0, spectrum.width, spectrum.height);
  const size = spectrum.width / bins.length;
  const color = scenes[scene].hue;
  for (let i = 0; i < bins.length; i++) {
    const h = 3 + bins[i] * (spectrum.height - 4);
    ctx.fillStyle = `hsla(${color + 8 + i * .3}, 100%, 64%, ${.41 + .59 * bins[i]})`;
    ctx.fillRect(i * size, spectrum.height - h, size * .68, h);
  }
}

function applyVolume() {
  loudness(muted ? 0 : Number(volume.value) / 100);
  volume.style.accentColor = muted ? '#77746a' : '';
  const silent = muted || Number(volume.value) === 0;
  useIcon(muteButton, silent ? 'mute' : 'volume-icon');
  muteButton.setAttribute('aria-label', silent ? 'Unmute' : 'Mute');
}

async function playTrack() {
  const requested = track;
  if (!requested) return;
  announce();
  try {
    const resumed = startAudio();
    applyVolume();
    await Promise.all([resumed, media.play()]);
  } catch (error) {
    if (requested !== track || error.name === 'AbortError') return;
    announce(media.error ? 'This audio could not be decoded. Try a different file.' : 'Playback could not start. Press Play to retry.');
  }
}

function loadTrack(blob, name, isDemo, demoPeaks) {
  media.pause();
  track = { name, demo: isDemo };
  const requested = track;
  peaks = demoPeaks || null;
  waiting = true;
  setSource(blob, isDemo);
  trackName.textContent = track.name;
  trackName.title = track.name;
  const extension = blob.name?.split('.').pop().slice(0, 8).toUpperCase();
  trackInfo.textContent = isDemo ? 'SONORA ORIGINAL · LOOP' : extension && blob.name.includes('.') ? `LOCAL FILE · ${extension}` : 'LOCAL FILE';
  updateTransport();
  void playTrack();
  if (!isDemo) {
    decodePeaks(blob).then((result) => {
      if (track !== requested) return;
      peaks = result;
      updateTimeline();
    }).catch(() => {
      // Some formats support streaming playback but not whole-file decoding.
    });
  }
}

function loadFile(file) {
  if (!file) return;
  if (!file.size) {
    announce('This file is empty. Choose another audio file.');
    return;
  }
  if (!file.type.startsWith('audio/') && !/\.(wav|wave|mp3|m4a|aac|ogg|opus|flac|aiff?|webm|caf|mp4|wma|m4b)$/i.test(file.name)) {
    announce('Choose an audio file such as MP3, WAV, FLAC, or M4A.');
    return;
  }
  loadTrack(file, file.name.replace(/\.[^.]+$/, '') || file.name, false);
}

function toggleDemo() {
  if (track?.demo) {
    if (playing) media.pause();
    else void playTrack();
    return;
  }
  const { blob, peaks: demoPeaks } = demoTrack();
  loadTrack(blob, 'Perihelion', true, demoPeaks);
}

function togglePlay() {
  if (!track) toggleDemo();
  else if (playing) media.pause();
  else void playTrack();
}

for (const event of ['loadedmetadata', 'durationchange', 'play', 'pause', 'ended', 'emptied']) {
  media.addEventListener(event, updateTransport);
}
media.addEventListener('timeupdate', updateTimeline);
media.addEventListener('waiting', () => {
  waiting = true;
  updateTransport();
});
media.addEventListener('playing', () => {
  waiting = false;
  updateTransport();
});
media.addEventListener('error', () => {
  announce('This audio could not be decoded. Try a different file.');
  updateTransport();
});

byId('import').addEventListener('click', () => fileInput.click());
fileInput.addEventListener('change', () => {
  loadFile(fileInput.files[0]);
  fileInput.value = '';
});
playButton.addEventListener('click', togglePlay);
demoButton.addEventListener('click', toggleDemo);
seek.addEventListener('input', () => {
  if (seek.disabled) return;
  media.currentTime = Number(seek.value) / 1000 * media.duration;
  updateTimeline();
});
volume.addEventListener('input', () => {
  muted = false;
  applyVolume();
});
muteButton.addEventListener('click', () => {
  if (Number(volume.value) === 0) volume.value = '60';
  else muted = !muted;
  applyVolume();
});

function hasFiles(event) {
  return event.dataTransfer?.types.includes('Files');
}
for (const event of ['dragover', 'drop']) {
  window.addEventListener(event, (e) => {
    if (hasFiles(e)) e.preventDefault();
  });
}
stage.addEventListener('dragenter', (event) => {
  if (!hasFiles(event)) return;
  event.preventDefault();
  dragDepth++;
  stage.classList.add('dropping');
});
stage.addEventListener('dragover', (event) => {
  if (!hasFiles(event)) return;
  event.preventDefault();
  event.dataTransfer.dropEffect = 'copy';
});
stage.addEventListener('dragleave', () => {
  dragDepth = Math.max(0, dragDepth - 1);
  if (!dragDepth) stage.classList.remove('dropping');
});
stage.addEventListener('drop', (event) => {
  if (!hasFiles(event)) return;
  event.preventDefault();
  dragDepth = 0;
  stage.classList.remove('dropping');
  loadFile(event.dataTransfer.files[0]);
});

canvas.addEventListener('pointerdown', (event) => {
  if (!event.isPrimary || event.button !== 0) return;
  drag = event;
  canvas.setPointerCapture(event.pointerId);
});
canvas.addEventListener('pointermove', (event) => {
  if (!drag || drag.pointerId !== event.pointerId) return;
  orbit.x += (event.clientX - drag.clientX) * .008;
  orbit.y = Math.min(.9, Math.max(-.9, orbit.y + (event.clientY - drag.clientY) * .008));
  drag = event;
  redraw = true;
});
canvas.addEventListener('lostpointercapture', () => { drag = null; });

const fullscreenButton = byId('fullscreen');
function fullscreenActive() {
  return document.fullscreenElement === stage || stage.classList.contains('theater');
}
function syncFullscreen() {
  const expanded = fullscreenActive();
  fullscreenButton.setAttribute('aria-label', expanded ? 'Exit fullscreen' : 'Enter fullscreen');
  useIcon(fullscreenButton, expanded ? 'contract' : 'expand');
}
function setTheater(active) {
  stage.classList.toggle('theater', active);
  document.body.classList.toggle('theater-open', active);
  syncFullscreen();
}
async function toggleFullscreen() {
  if (document.fullscreenElement === stage) await document.exitFullscreen();
  else if (fullscreenActive()) setTheater(false);
  else {
    try {
      await stage.requestFullscreen();
    } catch {
      setTheater(true);
    }
  }
}
document.addEventListener('fullscreenchange', syncFullscreen);
fullscreenButton.addEventListener('click', toggleFullscreen);

const about = byId('about-dialog');
byId('about').addEventListener('click', () => about.showModal());
byId('close-about').addEventListener('click', () => about.close());
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && stage.classList.contains('theater')) setTheater(false);
  if (event.repeat || event.ctrlKey || event.metaKey || event.altKey || about.open) return;
  if (event.target.closest?.('input,textarea,select,[contenteditable]')) return;
  if (event.code === 'Space' && !event.target.closest?.('button,a')) {
    event.preventDefault();
    togglePlay();
  }
  if (['1', '2', '3'].includes(event.key)) selectScene(Number(event.key) - 1);
  if (event.key.toLowerCase() === 'f') void toggleFullscreen();
});

let viewSize = fit(canvas, art, 1.6);
new ResizeObserver(() => {
  viewSize = fit(canvas, art, 1.6);
  redraw = true;
}).observe(stage);
new ResizeObserver(() => {
  waveSize = fit(wave, waveContext, 2);
  updateTimeline();
}).observe(wave);

function frame(now) {
  requestAnimationFrame(frame);
  if (document.hidden || (!redraw && now - lastFrame < 29)) return;
  lastFrame = now;
  const input = readSpectrum();
  if (!reduced.matches || redraw) {
    const time = reduced.matches ? 1.35 : now / 1000;
    drawScene(art, viewSize.width, viewSize.height, scene, time, reduced.matches ? quiet : input, orbit);
  }
  drawSpectrum(input.bins);
  redraw = false;
}
reduced.addEventListener('change', () => { redraw = true; });
updateTransport();
requestAnimationFrame(frame);

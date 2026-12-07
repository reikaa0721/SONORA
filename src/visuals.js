const TAU = 2 * Math.PI;
const { sin, cos, max, min, hypot, sqrt } = Math;

export const scenes = [
  { name: 'Solar Flux', hue: 15, shadow: '#090509', core: '#37140f', tilt: .89, roll: -.31 },
  { name: 'Ion Bloom', hue: 179, shadow: '#03080d', core: '#092824', tilt: .39, roll: -.28 },
  { name: 'Afterwave', hue: 274, shadow: '#080610', core: '#211237', tilt: .06, roll: 0 },
];

export const quiet = { bass: 0, mid: 0, high: 0, bins: new Float32Array(64) };

function random(seed) {
  return ((sin(seed * 127.1 + 39.7) * 43758.5453) % 1 + 1) % 1;
}

const stars = Array.from({ length: 480 }, (_, i) => ({
  x: random(i * 7), y: random(i * 7 + 1), a: random(i * 7 + 2), r: random(i * 7 + 3),
}));

function background(ctx, width, height, style, time, response, thumbnail) {
  const aura = ctx.createRadialGradient(width * .5, height * .47, 0, width * .5, height * .47, max(width * .62, height * .62));
  aura.addColorStop(0, style.core);
  aura.addColorStop(.48, '#150e15');
  aura.addColorStop(1, style.shadow);
  ctx.fillStyle = aura;
  ctx.fillRect(0, 0, width, height);

  if (!thumbnail) {
    ctx.lineWidth = .6;
    ctx.strokeStyle = `hsla(${style.hue}, 53%, 64%, .11)`;
    const step = max(29, width / 24);
    ctx.beginPath();
    for (let x = width / 2 % step; x < width; x += step) {
      ctx.moveTo(x, 0);
      ctx.lineTo(x, height);
    }
    for (let y = height / 2 % step; y < height; y += step) {
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
    }
    ctx.stroke();
    ctx.strokeStyle = `hsla(${style.hue}, 63%, 66%, .17)`;
    ctx.setLineDash([2, 5]);
    for (const radius of [.28, .43]) {
      ctx.beginPath();
      ctx.ellipse(width * .5, height * .48, min(width, height * 1.5) * radius, height * radius, -.26, 0, TAU);
      ctx.stroke();
    }
    ctx.setLineDash([]);
  }

  for (let i = 0; i < (thumbnail ? 80 : stars.length); i++) {
    const { x, y, a, r } = stars[i];
    const opacity = (.06 + a ** 4 * .58) * (.75 + .25 * sin(i + time * .7));
    const size = (thumbnail ? 1 : 1.45) * (.32 + r ** 6 * (1 + response.high));
    ctx.fillStyle = `hsla(${style.hue + r * 30}, 94%, 78%, ${opacity})`;
    ctx.fillRect(x * width, y * height, size, size);
  }
}

function projector(width, height, style, scene, orbit, thumb) {
  const tilt = style.tilt + orbit.y;
  const roll = style.roll + orbit.x * .25;
  const horizontalScale = thumb ? .207 : .175;
  const scale = scene === 2
    ? min(width * .225, height * .49)
    : min(width * horizontalScale, height * (scene === 0 ? .247 : .275));
  const yaw = orbit.x;
  const cx = width / 2;
  const cy = height * (thumb ? .5 : .47);
  const ct = cos(tilt), st = sin(tilt), cr = cos(roll), sr = sin(roll), cyaw = cos(yaw), syaw = sin(yaw);
  return (x, y, z) => {
    const x1 = x * cyaw + z * syaw;
    const z1 = z * cyaw - x * syaw;
    const y2 = y * ct - z1 * st;
    const depth = y * st + z1 * ct;
    const perspective = 6.2 / (6.2 - depth);
    const factor = perspective * scale;
    return [cx + (x1 * cr - y2 * sr) * factor, cy + (x1 * sr + y2 * cr) * factor, depth];
  };
}

function trace(ctx, points) {
  ctx.beginPath();
  ctx.moveTo(points[0][0], points[0][1]);
  for (let i = 1; i < points.length; i++) ctx.lineTo(points[i][0], points[i][1]);
}

function filament(ctx, points, style, hueShift, opacity, width, bloom = false) {
  trace(ctx, points);
  if (bloom) {
    ctx.lineWidth = width * 6;
    ctx.strokeStyle = `hsla(${style.hue + hueShift}, 100%, 51%, ${opacity * .12})`;
    ctx.stroke();
    ctx.lineWidth = width * 2.5;
    ctx.strokeStyle = `hsla(${style.hue + hueShift}, 100%, 54%, ${opacity * .25})`;
    ctx.stroke();
  }
  ctx.lineWidth = width;
  ctx.strokeStyle = `hsla(${style.hue + hueShift}, 100%, ${bloom ? 77 : 64}%, ${opacity})`;
  ctx.stroke();
}

function orbitForm(ctx, project, style, time, response, thumb) {
  const count = thumb ? 34 : 66;
  const steps = thumb ? 100 : 180;
  const spin = time * .21;
  for (let i = 0; i < count; i++) {
    const phase = i * TAU / count;
    const points = [];
    for (let j = 0; j <= steps; j++) {
      const u = j * TAU / steps;
      const v = phase + 1.4 * sin(3 * u + spin) + .45 * sin(5 * u - spin);
      const spectral = response.bins[Math.floor(j / (steps + 1) * 47)];
      const core = 1.53 + .12 * sin(3 * u + spin) + .12 * sin(5 * u - spin * 2)
        + response.bass * .14 + spectral * .18;
      const thickness = .47 + .14 * sin(2 * u - spin + .6) + .11 * sin(6 * u + spin * 1.9)
        + response.mid * .19;
      const r = core + thickness * cos(v) + .055 * sin(15 * u + phase * 3 - time)
        + spectral * .12 * sin(9 * u + phase);
      const z = thickness * sin(v) * (1 + .16 * sin(3 * u)) + .21 * sin(3 * u + spin)
        + .1 * sin(6 * u - spin + 2 * phase) + response.high * .15 * sin(17 * u + phase);
      points.push(project(r * cos(u), r * sin(u), z));
    }
    const bright = i % 8 === 0 || i === count - 1;
    const shift = 10 + 8 * sin(phase) + 4 * cos(phase * 3);
    filament(ctx, points, style, shift, bright ? .74 : .19 + .24 * sin(phase / 2), bright ? 1.13 : .59, bright);
  }

  for (let i = 0; i < (thumb ? 40 : 360); i++) {
    const u = random(i * 3) * TAU + spin * (.32 + random(i));
    const radius = 1.83 + random(i * 3 + 1) ** 1.8 * (.66 + response.high * .65);
    const z = .28 * sin(u * 4 + spin) + (random(i * 3 + 2) - .5) * 1.08;
    const [x, y, depth] = project(radius * cos(u), radius * sin(u), z);
    const light = random(i + 1000);
    ctx.fillStyle = `hsla(${24 + 37 * light},100%,75%,${(.2 + .55 * light) * (depth > 0 ? 1 : .45)})`;
    const r = .5 + light ** 5 * 1.7;
    ctx.fillRect(x, y, r, r);
  }
}

function bloomForm(ctx, project, style, time, response, thumb) {
  const count = thumb ? 30 : 64;
  const steps = thumb ? 58 : 130;
  const spin = time * .26;
  for (let i = 0; i < count; i++) {
    const phase = TAU * i / count;
    const points = [];
    for (let j = 0; j <= steps; j++) {
      const phi = .038 + (Math.PI - .076) * j / steps;
      const spectral = response.bins[Math.floor(j / (steps + 1) * 62)];
      const theta = phase + spin + .54 * cos(4 * phi - spin) + .21 * sin(7 * phi + phase * 4);
      const radial = 1.34 + .225 * cos(6 * theta + spin) * sin(5 * phi)
        + .11 * sin(13 * phi - spin * 2 + phase * 8) + response.bass * .17 + spectral * .25;
      const bulge = 1 + .26 * sin(5 * phi + phase * 3) * sin(phi);
      const r = radial * sin(phi) * bulge;
      points.push(project(r * cos(theta), radial * cos(phi), r * sin(theta)));
    }
    const bright = i % 7 === 0;
    filament(ctx, points, style, i % 3 === 0 ? 34 : -15, bright ? .72 : .25, bright ? 1.12 : .6, bright);

    if (bright) {
      for (let j = 4; j < steps; j += 7) {
        const [x, y, depth] = points[j];
        if (depth < -.2) continue;
        ctx.fillStyle = '#b2fff5bd';
        ctx.fillRect(x, y, 1.6 + response.high, 1.6 + response.high);
      }
    }
  }
  for (let i = 0; i < 3; i++) {
    const points = [];
    for (let j = 0; j <= steps; j++) {
      const a = TAU * j / steps;
      const y = .35 * sin(a + i * 2);
      const r = 1.84 + .12 * i + .035 * sin(a * 7 + spin);
      points.push(project(r * cos(a), y, r * sin(a)));
    }
    filament(ctx, points, style, 13, .28, .65);
  }
}

function terrainForm(ctx, project, style, time, response, thumb) {
  const count = thumb ? 29 : 54;
  const steps = thumb ? 57 : 105;
  const drift = time * .37;
  function point(i, j) {
    const x = (j / steps - .5) * 5.35;
    const z = 2.85 - 6.2 * i / count;
    const spectral = response.bins[Math.floor(j / (steps + 1) * 58)];
    const ridge = .56 + .22 * cos(z * .7 + drift);
    const bank = .28 + 1.18 * Math.exp(-((Math.abs(x) - 1.3) ** 2) * 2.9);
    const relief = bank * (ridge * sin(x * 2.8 + z * .9 - drift) + .27 * cos(x * 4.8 - z * 1.4 + drift));
    const y = .28 + z * .17 - relief - spectral * .95 * cos(z * 1.8 - drift) - response.bass * .27 * sin(z * 2);
    return project(x, y, z);
  }
  for (let i = count; i >= 0; i--) {
    const points = Array.from({ length: steps + 1 }, (_, j) => point(i, j));
    const bright = i % 6 === 0;
    filament(ctx, points, style, i % 2 === 0 ? 20 : -20, bright ? .7 : .32, bright ? 1.2 : .61, bright);
  }
  for (let j = 0; j <= steps; j += 4) {
    const points = Array.from({ length: count + 1 }, (_, i) => point(i, j));
    filament(ctx, points, style, 7, .17, .67);
  }
}

const forms = [orbitForm, bloomForm, terrainForm];

export function drawScene(ctx, width, height, scene, time, response = quiet, orbit = { x: 0, y: 0 }, thumb = false) {
  const style = scenes[scene];
  background(ctx, width, height, style, time, response, thumb);
  const project = projector(width, height, style, scene, orbit, thumb);
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  forms[scene](ctx, project, style, time, response, thumb);
  ctx.restore();
}

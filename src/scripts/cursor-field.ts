/**
 * Interactive background: **Caustic Lens** — an Obsidian Optical Lab simulation.
 *
 * A tilted sheet of near-parallel light rays flows continuously with a coherent
 * silk-like travelling wave while three invisible ambient lenses drift on slow
 * Lissajous orbits. Where lenses bend and bunch the rays, additive ('lighter')
 * compositing creates genuine optical caustics — bright folds of light with
 * subtle chromatic dispersion (accent / cyan / violet) only at fold peaks.
 *
 * Interactions:
 * - Move: cursor acts as a critically-damped optical lens (Einstein ring in
 *   `gravity`, sharp void in `repel`, crystalline star-fold in `constellation`).
 * - Hold: charges the lens up to 3s²; releasing springs back underdamped and
 *   fires a charge-scaled radial potential wave through the rays.
 * - Drag while holding: drops decaying ghost lenses that linger along your path.
 * - Click / `field:ripple`: sends a real radial wave through the optical field.
 * - Scroll: adds gentle parallax, velocity tilt, and wave boost.
 * - Theme / Mode switch: crossfades RGB over 400ms and tweens lens strength
 *   over 600ms (collapsing the Einstein ring smoothly through zero into a void).
 *
 * Performance & accessibility:
 * - Frame-rate independent (`dt` capped at 50ms).
 * - Pre-allocated Float32Arrays (zero per-frame allocations).
 * - Pauses when the tab is hidden (`visibilitychange`).
 * - Respects `effects.ts` (reduced motion, fine pointer, top-bar opt-out).
 */

import { whileEffectsEnabled } from './effects';

export type FieldMode = 'repel' | 'gravity' | 'constellation';

export const FIELD_MODE_EVENT = 'field:mode';
export const FIELD_RIPPLE_EVENT = 'field:ripple';
export const THEME_CHANGE_EVENT = 'theme:change';

// --- Pure optical lens math (exported for unit testing) ---

export interface LensSpec {
  x: number;
  y: number;
  /** Strength k. Caustics fold when k > s*s; k < 0 diverges (repel void). */
  k: number;
  /** Softening radius s (px). */
  s: number;
  /** Optional velocity-stretch along (vx, vy) for moving cursor mass. */
  vx?: number;
  vy?: number;
}

/**
 * Applies a Plummer-softened optical lens to point (x, y).
 * Radial mapping: r' = r - k * r / (r^2 + s^2). Caustic fold occurs when k > s^2.
 */
export function applyLens(
  x: number,
  y: number,
  lens: LensSpec,
): { x: number; y: number; dx: number; dy: number } {
  const rx = x - lens.x;
  const ry = y - lens.y;
  let s = lens.s;
  if (lens.vx || lens.vy) {
    const speed = Math.hypot(lens.vx ?? 0, lens.vy ?? 0);
    if (speed > 1) {
      const ux = (lens.vx ?? 0) / speed;
      const uy = (lens.vy ?? 0) / speed;
      const align = Math.abs(rx * ux + ry * uy) / (Math.hypot(rx, ry) || 1);
      s *= 1 + Math.min(0.65, speed * 0.0005) * align;
    }
  }
  const q = lens.k / (rx * rx + ry * ry + s * s);
  const dx = -rx * q;
  const dy = -ry * q;
  return { x: x + dx, y: y + dy, dx, dy };
}

/**
 * Radial wave displacement through the potential field (not a stroked circle).
 */
export function waveDisplacement(r: number, age: number, amplitude: number): number {
  const c = 760; // px/s
  const lambda = 64;
  const w = 84;
  const delta = r - c * age;
  if (Math.abs(delta) > w * 2.8) return 0;
  const env = Math.exp(-((delta / w) * (delta / w)));
  const decay = Math.exp(-age / 0.95);
  return amplitude * decay * env * Math.sin((2 * Math.PI * delta) / lambda);
}

// --- Legacy grid math exports (kept for compatibility with existing unit tests) ---

const SPACING = 28;
const RADIUS = 150;
const PUSH = 1.6;
const GRAVITY_PULL = 1.45;
const SWIRL = 0.55;
const SPRING = 0.08;
const DAMPING = 0.82;
const GLOW_DECAY = 0.955;
const RIPPLE_SPEED = 9;
const RIPPLE_WIDTH = 26;
const RIPPLE_MAX = 520;
const REST = 0.02;
const EDGE_REACH = 120;
const EDGE_BAND = SPACING;
const EDGE_SPREAD = 320;

export interface Rect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export interface Field {
  count: number;
  cols: number;
  rows: number;
  originX: number;
  originY: number;
  hx: Float32Array;
  hy: Float32Array;
  ox: Float32Array;
  oy: Float32Array;
  vx: Float32Array;
  vy: Float32Array;
  glow: Float32Array;
  ripples: { x: number; y: number; r: number }[];
}

export function createField(width: number, height: number, top = 0): Field {
  const cols = Math.ceil(width / SPACING) + 1;
  const rows = Math.ceil((height - top) / SPACING) + 1;
  const count = cols * rows;
  const originX = (width - (cols - 1) * SPACING) / 2;
  const originY = top + SPACING / 2;
  const field: Field = {
    count,
    cols,
    rows,
    originX,
    originY,
    hx: new Float32Array(count),
    hy: new Float32Array(count),
    ox: new Float32Array(count),
    oy: new Float32Array(count),
    vx: new Float32Array(count),
    vy: new Float32Array(count),
    glow: new Float32Array(count),
    ripples: [],
  };
  for (let i = 0; i < count; i++) {
    field.hx[i] = originX + (i % cols) * SPACING;
    field.hy[i] = originY + Math.floor(i / cols) * SPACING;
  }
  return field;
}

function distanceToRect(x: number, y: number, rect: Rect): number {
  const dx = Math.max(rect.left - x, 0, x - rect.right);
  const dy = Math.max(rect.top - y, 0, y - rect.bottom);
  return Math.hypot(dx, dy);
}

export function lightEdges(field: Field, rects: Rect[], pointer: { x: number; y: number }): void {
  const { hx, hy, glow, cols, rows, originX, originY } = field;
  const clamp = (value: number, max: number) => Math.max(0, Math.min(max, value));

  for (const rect of rects) {
    const reach = distanceToRect(pointer.x, pointer.y, rect);
    if (reach > EDGE_REACH) continue;
    const proximity = 1 - reach / EDGE_REACH;
    const c0 = clamp(Math.floor((rect.left - EDGE_BAND - originX) / SPACING), cols - 1);
    const c1 = clamp(Math.ceil((rect.right + EDGE_BAND - originX) / SPACING), cols - 1);
    const r0 = clamp(Math.floor((rect.top - EDGE_BAND - originY) / SPACING), rows - 1);
    const r1 = clamp(Math.ceil((rect.bottom + EDGE_BAND - originY) / SPACING), rows - 1);

    for (let row = r0; row <= r1; row++) {
      for (let col = c0; col <= c1; col++) {
        const i = row * cols + col;
        const outside = distanceToRect(hx[i], hy[i], rect);
        if (outside === 0 || outside > EDGE_BAND) continue;
        const along = 1 - Math.hypot(hx[i] - pointer.x, hy[i] - pointer.y) / EDGE_SPREAD;
        if (along <= 0) continue;
        const strength = proximity * along * (1 - outside / EDGE_BAND) * 0.9;
        if (strength > glow[i]) glow[i] = strength;
      }
    }
  }
}

export function step(
  field: Field,
  pointer: { x: number; y: number } | null,
  moved = true,
  mode: FieldMode = 'repel',
): boolean {
  const { hx, hy, ox, oy, vx, vy, glow, ripples } = field;
  let active = ripples.length > 0;

  for (const ripple of ripples) ripple.r += RIPPLE_SPEED;
  field.ripples = ripples.filter((ripple) => ripple.r < RIPPLE_MAX);

  for (let i = 0; i < field.count; i++) {
    const x = hx[i] + ox[i];
    const y = hy[i] + oy[i];
    if (pointer) {
      const dx = x - pointer.x;
      const dy = y - pointer.y;
      if (Math.abs(dx) < RADIUS && Math.abs(dy) < RADIUS) {
        const distance = Math.hypot(dx, dy) || 1;
        if (distance < RADIUS) {
          const strength = 1 - distance / RADIUS;
          const nx = dx / distance;
          const ny = dy / distance;
          if (mode === 'gravity') {
            const pull = strength * strength * GRAVITY_PULL;
            vx[i] -= nx * pull + ny * pull * SWIRL;
            vy[i] -= ny * pull - nx * pull * SWIRL;
          } else {
            const force = strength * strength * (mode === 'constellation' ? PUSH * 0.65 : PUSH);
            vx[i] += nx * force;
            vy[i] += ny * force;
          }
          if (moved && strength > glow[i]) glow[i] = strength;
        }
      }
    }
    for (const ripple of ripples) {
      const dx = hx[i] - ripple.x;
      const dy = hy[i] - ripple.y;
      const distance = Math.hypot(dx, dy) || 1;
      const band = 1 - Math.abs(distance - ripple.r) / RIPPLE_WIDTH;
      if (band > 0) {
        const strength = band * (1 - ripple.r / RIPPLE_MAX);
        vx[i] += (dx / distance) * strength * 2.2;
        vy[i] += (dy / distance) * strength * 2.2;
        if (strength > glow[i]) glow[i] = strength;
      }
    }
    vx[i] = (vx[i] - ox[i] * SPRING) * DAMPING;
    vy[i] = (vy[i] - oy[i] * SPRING) * DAMPING;
    ox[i] += vx[i];
    oy[i] += vy[i];
    glow[i] *= GLOW_DECAY;

    const displaced = Math.abs(ox[i]) > REST || Math.abs(oy[i]) > REST;
    if (glow[i] > REST || Math.abs(vx[i]) > REST || Math.abs(vy[i]) > REST) active = true;
    else if (!displaced) ox[i] = oy[i] = vx[i] = vy[i] = glow[i] = 0;
    else if (!pointer) active = true;
  }
  return active;
}

// --- Caustic Lens Renderer ---

type RGB = [number, number, number];
const CYAN: RGB = [86, 194, 255];
const VIOLET: RGB = [183, 148, 255];
const SPRITE_SIZE = 32;
const BUCKETS = 6;
const MAX_SPRITES = 260;

interface GhostLens {
  x: number;
  y: number;
  k: number;
  s: number;
  age: number;
}

interface PotentialWave {
  x: number;
  y: number;
  age: number;
  amp: number;
}

function readAccentRgb(): RGB {
  const raw = getComputedStyle(document.documentElement).getPropertyValue('--accent-rgb').trim();
  const parts = raw.split(/\s+/).map(Number);
  if (parts.length === 3 && parts.every((n) => Number.isFinite(n))) {
    return [parts[0], parts[1], parts[2]];
  }
  return [245, 165, 36];
}

function makeGlowSprite(rgb: RGB): HTMLCanvasElement | null {
  const off = document.createElement('canvas');
  off.width = SPRITE_SIZE;
  off.height = SPRITE_SIZE;
  const ctx = off.getContext('2d');
  if (!ctx || typeof ctx.createRadialGradient !== 'function') return null;
  const half = SPRITE_SIZE / 2;
  const grad = ctx.createRadialGradient(half, half, 0, half, half, half);
  grad.addColorStop(0, `rgb(${rgb[0]} ${rgb[1]} ${rgb[2]} / 0.85)`);
  grad.addColorStop(0.35, `rgb(${rgb[0]} ${rgb[1]} ${rgb[2]} / 0.28)`);
  grad.addColorStop(1, `rgb(${rgb[0]} ${rgb[1]} ${rgb[2]} / 0)`);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, SPRITE_SIZE, SPRITE_SIZE);
  return off;
}

function modeTargetKFactor(mode: FieldMode): number {
  if (mode === 'gravity') return 1.65;
  if (mode === 'repel') return -1.25;
  return 0.95; // constellation
}

function easeInOut(t: number): number {
  return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
}

export function startCursorField(edgeSelector = '.panel'): () => void {
  const canvas = document.createElement('canvas');
  canvas.className = 'cursor-field';
  canvas.setAttribute('aria-hidden', 'true');
  const context = canvas.getContext('2d', { alpha: true });
  if (!context) return () => {};

  const canSpline = typeof context.bezierCurveTo === 'function' && typeof context.beginPath === 'function';
  const canSprite = typeof context.drawImage === 'function';

  // Theme RGB with 400ms smooth crossfade
  let currentRgb: RGB = readAccentRgb();
  let fromRgb: RGB = [...currentRgb];
  let targetRgb: RGB = [...currentRgb];
  let rgbTween = 1;

  let spriteAccent = makeGlowSprite(currentRgb);
  const spriteCyan = makeGlowSprite(CYAN);
  const spriteViolet = makeGlowSprite(VIOLET);

  let mode: FieldMode = (document.documentElement.dataset.fieldMode as FieldMode) || 'gravity';
  let kFactor = modeTargetKFactor(mode);
  let kFrom = kFactor;
  let kTarget = kFactor;
  let kTween = 1;

  // Underdamped spring for release wobble
  let kBounce = 0;
  let kBounceVel = 0;

  let width = window.innerWidth;
  let height = window.innerHeight;
  let rayCount = 68;
  let sampleCount = 52;
  let raySpacing = 18;
  let sampleStep = 26;

  // Pre-allocated flat buffers for zero-GC rendering
  let px = new Float32Array(0);
  let py = new Float32Array(0);
  let defX = new Float32Array(0);
  let defY = new Float32Array(0);

  // Critically damped cursor lens spring (omega = 14)
  let hasPointer = false;
  let targetX = width * 0.5;
  let targetY = height * 0.5;
  let lensX = targetX;
  let lensY = targetY;
  let lensVx = 0;
  let lensVy = 0;
  let lensPresence = 0; // fades 0..1 when pointer enters/leaves

  // Hold-to-charge & drag-to-drop ghost lenses
  let holding = false;
  let holdTime = 0;
  let lastGhostX = 0;
  let lastGhostY = 0;
  let ghosts: GhostLens[] = [];
  let waves: PotentialWave[] = [];

  // Scroll parallax & tilt
  let scrollY = window.scrollY;
  let lastScrollY = scrollY;
  let scrollVel = 0;
  let scrollTilt = 0;
  let scrollTiltVel = 0;

  // Cached visible .panel rects for readability dimming pass
  let panelRects: Rect[] = [];
  const refreshPanels = () => {
    const els = document.querySelectorAll(edgeSelector);
    const rects: Rect[] = [];
    for (const el of els) {
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < height) {
        rects.push({ left: r.left, top: r.top, right: r.right, bottom: r.bottom });
      }
    }
    panelRects = rects;
  };

  // Adaptive quality monitor
  let frameTimeAvg = 8;
  let qualityScale = 1;
  let qualitySamples = 0;

  const allocateGeometry = () => {
    const lowSpec = width < 768 || (navigator.hardwareConcurrency || 8) <= 4;
    const baseRays = lowSpec ? 46 : 72;
    rayCount = Math.max(32, Math.round(baseRays * qualityScale));
    const diag = Math.hypot(width, height) + 180;
    raySpacing = diag / (rayCount - 1);
    sampleStep = lowSpec ? 30 : 24;
    sampleCount = Math.ceil(diag / sampleStep) + 2;
    const total = rayCount * sampleCount;
    px = new Float32Array(total);
    py = new Float32Array(total);
    defX = new Float32Array(total);
    defY = new Float32Array(total);
  };

  const resize = () => {
    const ratio = Math.min(devicePixelRatio || 1, 2);
    width = window.innerWidth;
    height = window.innerHeight;
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    allocateGeometry();
    refreshPanels();
  };

  let time = 0;
  let lastNow = performance.now();
  let frame = 0;

  const renderFrame = (now: number) => {
    const rawDt = now - lastNow;
    lastNow = now;
    const dt = Math.min(Math.max(rawDt, 0), 50) / 1000;
    time += dt;

    // Adaptive quality check over first 60 frames
    if (rawDt > 0 && rawDt < 100 && qualitySamples < 60) {
      frameTimeAvg = frameTimeAvg * 0.92 + rawDt * 0.08;
      qualitySamples++;
      if (qualitySamples === 60 && frameTimeAvg > 13 && qualityScale > 0.75) {
        qualityScale = 0.75;
        allocateGeometry();
      }
    }

    // 1. Crossfade theme RGB over 400ms
    if (rgbTween < 1) {
      rgbTween = Math.min(1, rgbTween + dt / 0.4);
      const e = easeInOut(rgbTween);
      currentRgb = [
        Math.round(fromRgb[0] + (targetRgb[0] - fromRgb[0]) * e),
        Math.round(fromRgb[1] + (targetRgb[1] - fromRgb[1]) * e),
        Math.round(fromRgb[2] + (targetRgb[2] - fromRgb[2]) * e),
      ];
      if (rgbTween === 1 || Math.floor(rgbTween * 6) !== Math.floor((rgbTween - dt / 0.4) * 6)) {
        spriteAccent = makeGlowSprite(currentRgb);
      }
    }

    // 2. Tween mode k over 600ms
    if (kTween < 1) {
      kTween = Math.min(1, kTween + dt / 0.6);
      kFactor = kFrom + (kTarget - kFrom) * easeInOut(kTween);
    }

    // 3. Underdamped release wobble (zeta = 0.35, omega = 12)
    if (Math.abs(kBounce) > 0.001 || Math.abs(kBounceVel) > 0.001) {
      const omega = 12;
      const zeta = 0.35;
      const acc = -omega * omega * kBounce - 2 * zeta * omega * kBounceVel;
      kBounceVel += acc * dt;
      kBounce += kBounceVel * dt;
    } else {
      kBounce = 0;
      kBounceVel = 0;
    }

    // 4. Critically damped cursor spring (omega = 14)
    lensPresence += ((hasPointer ? 1 : 0) - lensPresence) * Math.min(1, dt * 6);
    if (hasPointer) {
      const omega = 14;
      const ax = omega * omega * (targetX - lensX) - 2 * omega * lensVx;
      const ay = omega * omega * (targetY - lensY) - 2 * omega * lensVy;
      lensVx += ax * dt;
      lensVy += ay * dt;
      lensX += lensVx * dt;
      lensY += lensVy * dt;
    }

    // Hold charge (0 -> 1 over 1.2s)
    if (holding) {
      holdTime = Math.min(1.2, holdTime + dt);
    } else {
      holdTime = Math.max(0, holdTime - dt * 3);
    }
    const charge = holdTime / 1.2;

    // Scroll spring tilt (clamped +-6 deg)
    const targetTilt = Math.max(-0.105, Math.min(0.105, scrollVel * 0.0004));
    const tOmega = 10;
    scrollTiltVel += (tOmega * tOmega * (targetTilt - scrollTilt) - 2 * tOmega * scrollTiltVel) * dt;
    scrollTilt += scrollTiltVel * dt;
    scrollVel *= Math.exp(-dt * 8);

    // 5. Build active lenses: 3 autonomous Lissajous ambient lenses + cursor + ghosts
    const cx = width * 0.5;
    const cy = height * 0.5;
    const lenses: LensSpec[] = [
      {
        x: cx + Math.sin(time * 0.11) * width * 0.34,
        y: cy + Math.cos(time * 0.08 + 0.7) * height * 0.3,
        s: 230,
        k: 0.62 * 230 * 230,
      },
      {
        x: cx + Math.cos(time * 0.075 + 2.1) * width * 0.36,
        y: cy + Math.sin(time * 0.13 + 1.4) * height * 0.32,
        s: 270,
        k: 0.58 * 270 * 270,
      },
      {
        x: cx + Math.sin(time * 0.065 + 4.0) * width * 0.28,
        y: cy + Math.sin(time * 0.095 + 2.8) * height * 0.28,
        s: 310,
        k: 0.48 * 310 * 310,
      },
    ];

    if (lensPresence > 0.01) {
      const baseS = 94 - charge * 32;
      const sign = kFactor >= 0 ? 1 : -1;
      const effectiveFactor = kFactor + sign * charge * 1.45 + kBounce;
      lenses.push({
        x: lensX,
        y: lensY,
        s: baseS,
        k: effectiveFactor * baseS * baseS * lensPresence,
        vx: lensVx,
        vy: lensVy,
      });
    }

    // Decay ghost lenses
    for (const g of ghosts) g.age += dt;
    ghosts = ghosts.filter((g) => g.age < 2.6);
    for (const g of ghosts) {
      lenses.push({
        x: g.x,
        y: g.y,
        s: g.s,
        k: g.k * Math.exp(-g.age / 1.4),
      });
    }

    // Advance radial potential waves
    for (const w of waves) w.age += dt;
    waves = waves.filter((w) => w.age < 2.4);

    // 6. Compute displaced sheet coordinates
    const theta = (-12 * Math.PI) / 180 + ((4 * Math.PI) / 180) * Math.sin(0.08 * time) + scrollTilt;
    const cosT = Math.cos(theta);
    const sinT = Math.sin(theta);
    const nx = -sinT;
    const ny = cosT;
    const halfSpan = ((rayCount - 1) * raySpacing) * 0.5;
    const halfLen = ((sampleCount - 1) * sampleStep) * 0.5;
    const waveAmp = 3.2 + Math.min(4.5, Math.abs(scrollVel) * 0.006);
    const parallaxOffset = ((scrollY * 0.15) % raySpacing + raySpacing) % raySpacing;

    for (let i = 0; i < rayCount; i++) {
      const b = i * raySpacing - halfSpan - parallaxOffset;
      const rowOff = i * sampleCount;
      for (let j = 0; j < sampleCount; j++) {
        const u = j * sampleStep - halfLen;
        // Coherent travelling silk wave along sheet normal
        const wOff = waveAmp * Math.sin(0.011 * u - 0.75 * time + 0.16 * i);
        let x = cx + u * cosT + (b + wOff) * nx;
        let y = cy + u * sinT + (b + wOff) * ny;

        let totalDx = 0;
        let totalDy = 0;

        // Sum all optical lenses
        for (let l = 0; l < lenses.length; l++) {
          const lens = lenses[l];
          const rx = x - lens.x;
          const ry = y - lens.y;
          let s = lens.s;
          if (lens.vx || lens.vy) {
            const speed = Math.hypot(lens.vx ?? 0, lens.vy ?? 0);
            if (speed > 10) {
              const dist = Math.hypot(rx, ry) || 1;
              const align = Math.abs((rx * (lens.vx ?? 0) + ry * (lens.vy ?? 0)) / (dist * speed));
              s *= 1 + Math.min(0.55, speed * 0.00045) * align;
            }
          }
          const q = lens.k / (rx * rx + ry * ry + s * s);
          const ldx = -rx * q;
          const ldy = -ry * q;
          x += ldx;
          y += ldy;
          totalDx += ldx;
          totalDy += ldy;
        }

        // Radial potential waves
        for (let w = 0; w < waves.length; w++) {
          const wave = waves[w];
          const wx = x - wave.x;
          const wy = y - wave.y;
          const r = Math.hypot(wx, wy) || 1;
          const disp = waveDisplacement(r, wave.age, wave.amp);
          if (disp !== 0) {
            const wdx = (wx / r) * disp;
            const wdy = (wy / r) * disp;
            x += wdx;
            y += wdy;
            totalDx += wdx;
            totalDy += wdy;
          }
        }

        const idx = rowOff + j;
        px[idx] = x;
        py[idx] = y;
        defX[idx] = totalDx;
        defY[idx] = totalDy;
      }
    }

    // 7. Render with additive ('lighter') compositing so ray bunching creates real optical caustics
    context.clearRect(0, 0, width, height);
    context.globalCompositeOperation = 'lighter';

    const [ar, ag, ab] = currentRgb;

    if (canSpline) {
      // Draw rays batched into BUCKETS color/alpha layers for crispness & speed
      const baseAlpha = mode === 'constellation' ? 0.038 : 0.068;
      for (let bucket = 0; bucket < BUCKETS; bucket++) {
        const tB = bucket / (BUCKETS - 1);
        // Subtle gradient across sheet from cool slate-accent to warm accent
        const r = Math.round(ar * (0.68 + 0.32 * tB) + CYAN[0] * (0.32 * (1 - tB)));
        const g = Math.round(ag * (0.68 + 0.32 * tB) + CYAN[1] * (0.32 * (1 - tB)));
        const b = Math.round(ab * (0.68 + 0.32 * tB) + CYAN[2] * (0.32 * (1 - tB)));

        context.beginPath();
        for (let i = bucket; i < rayCount; i += BUCKETS) {
          const rowOff = i * sampleCount;
          context.moveTo(px[rowOff], py[rowOff]);
          // Catmull-Rom converted to cubic Bézier segments
          for (let j = 0; j < sampleCount - 1; j++) {
            const i0 = rowOff + Math.max(0, j - 1);
            const i1 = rowOff + j;
            const i2 = rowOff + j + 1;
            const i3 = rowOff + Math.min(sampleCount - 1, j + 2);
            const cp1x = px[i1] + (px[i2] - px[i0]) / 6;
            const cp1y = py[i1] + (py[i2] - py[i0]) / 6;
            const cp2x = px[i2] - (px[i3] - px[i1]) / 6;
            const cp2y = py[i2] - (py[i3] - py[i1]) / 6;
            context.bezierCurveTo(cp1x, cp1y, cp2x, cp2y, px[i2], py[i2]);
          }
        }
        context.strokeStyle = `rgb(${r} ${g} ${b} / ${baseAlpha})`;
        context.lineWidth = mode === 'constellation' ? 0.75 : 1.05;
        context.stroke();
      }
    }

    // 8. Caustic peaks: measure ray compression rho = S / |P(i+1,j) - P(i,j)|
    // Stamp chromatic-dispersed glow sprites ONLY where light genuinely folds (rho > 1.75)
    let spriteBudget = MAX_SPRITES;
    const starsX: number[] = [];
    const starsY: number[] = [];

    for (let i = 0; i < rayCount - 1; i++) {
      const rowA = i * sampleCount;
      const rowB = (i + 1) * sampleCount;
      for (let j = 1; j < sampleCount - 1; j++) {
        const a = rowA + j;
        const b = rowB + j;
        const x = px[a];
        const y = py[a];
        if (x < -20 || x > width + 20 || y < -20 || y > height + 20) continue;

        const sep = Math.hypot(px[b] - x, py[b] - y) || 0.5;
        const rho = raySpacing / sep;

        if (mode === 'constellation' && (i + j) % 2 === 0) {
          // Subtle photon dots along the rays in constellation mode
          context.fillStyle = `rgb(${ar} ${ag} ${ab} / ${Math.min(0.45, 0.08 + Math.max(0, rho - 1) * 0.14).toFixed(3)})`;
          context.fillRect(x - 0.8, y - 0.8, 1.6, 1.6);
        }

        if (rho > 1.72 && spriteBudget > 0) {
          spriteBudget--;
          const intensity = Math.min(0.11, (rho - 1.72) * 0.055);
          const dMag = Math.hypot(defX[a], defY[a]) || 1;
          const ux = (defX[a] / dMag) * 2.4;
          const uy = (defY[a] / dMag) * 2.4;
          const half = SPRITE_SIZE / 2;

          if (canSprite && spriteAccent && spriteCyan && spriteViolet) {
            // Chromatic prism dispersion along the deflection vector
            context.globalAlpha = intensity;
            context.drawImage(spriteAccent, x - half, y - half);
            context.globalAlpha = intensity * 0.6;
            context.drawImage(spriteCyan, x + ux - half, y + uy - half);
            context.drawImage(spriteViolet, x - ux - half, y - uy - half);
            context.globalAlpha = 1;
          } else {
            context.fillStyle = `rgb(${ar} ${ag} ${ab} / ${intensity.toFixed(3)})`;
            context.fillRect(x - 1.5, y - 1.5, 3, 3);
          }

          if (mode === 'constellation' && rho > 2.05 && starsX.length < 70) {
            starsX.push(x);
            starsY.push(y);
          }
        }
      }
    }

    // 9. Constellation mode: link caustic-peak stars within 95px
    if (mode === 'constellation' && starsX.length > 1 && canSpline) {
      context.beginPath();
      for (let i = 0; i < starsX.length; i++) {
        for (let j = i + 1; j < starsX.length; j++) {
          const d = Math.hypot(starsX[i] - starsX[j], starsY[i] - starsY[j]);
          if (d < 95) {
            context.moveTo(starsX[i], starsY[i]);
            context.lineTo(starsX[j], starsY[j]);
          }
        }
      }
      context.strokeStyle = `rgb(${ar} ${ag} ${ab} / 0.2)`;
      context.lineWidth = 0.6;
      context.stroke();
    }

    // 10. Readability pass: softly dim caustics behind glass .panel cards so text stays crisp
    if (panelRects.length > 0) {
      context.globalCompositeOperation = 'destination-out';
      context.fillStyle = 'rgb(0 0 0 / 0.55)';
      for (const rect of panelRects) {
        if (typeof context.roundRect === 'function' && typeof context.beginPath === 'function') {
          context.beginPath();
          context.roundRect(rect.left, rect.top, rect.right - rect.left, rect.bottom - rect.top, 14);
          context.fill();
        } else {
          context.fillRect(rect.left, rect.top, rect.right - rect.left, rect.bottom - rect.top);
        }
      }
    }
    context.globalCompositeOperation = 'source-over';
  };

  const tick = (now: number) => {
    if (document.hidden) {
      frame = 0;
      return;
    }
    renderFrame(now);
    frame = requestAnimationFrame(tick);
  };

  const wake = () => {
    if (!frame && !document.hidden) {
      lastNow = performance.now();
      frame = requestAnimationFrame(tick);
    }
  };

  const onMove = (event: PointerEvent) => {
    if (event.pointerType !== 'mouse') return;
    targetX = event.clientX;
    targetY = event.clientY;
    if (!hasPointer) {
      hasPointer = true;
      lensX = targetX;
      lensY = targetY;
      lensVx = 0;
      lensVy = 0;
    }
    if (holding) {
      const moved = Math.hypot(targetX - lastGhostX, targetY - lastGhostY);
      if (moved >= 60) {
        lastGhostX = targetX;
        lastGhostY = targetY;
        const gs = 78;
        ghosts.push({
          x: targetX,
          y: targetY,
          s: gs,
          k: kFactor * gs * gs * 0.75,
          age: 0,
        });
        if (ghosts.length > 6) ghosts.shift();
      }
    }
    wake();
  };

  const onDown = (event: PointerEvent) => {
    if (event.pointerType !== 'mouse' || event.button !== 0) return;
    targetX = event.clientX;
    targetY = event.clientY;
    hasPointer = true;
    holding = true;
    holdTime = 0;
    lastGhostX = targetX;
    lastGhostY = targetY;
    waves.push({ x: targetX, y: targetY, age: 0, amp: 12 });
    wake();
  };

  const onUp = () => {
    if (!holding) return;
    const charge = holdTime / 1.2;
    holding = false;
    if (charge > 0.15) {
      waves.push({ x: lensX, y: lensY, age: 0, amp: 12 + charge * 18 });
      // Underdamped release bounce so the Einstein ring wobbles
      kBounce = charge * 1.15;
      kBounceVel = -charge * 4.5;
    }
  };

  const onLeave = () => {
    hasPointer = false;
    holding = false;
  };

  const onScroll = () => {
    const nextY = window.scrollY;
    scrollVel = Math.max(-2200, Math.min(2200, (nextY - lastScrollY) * 28));
    lastScrollY = nextY;
    scrollY = nextY;
    refreshPanels();
  };

  const onMode = (event: Event) => {
    const next = (event as CustomEvent<{ mode?: FieldMode }>).detail?.mode;
    if (next === 'repel' || next === 'gravity' || next === 'constellation') {
      mode = next;
      document.documentElement.dataset.fieldMode = next;
      kFrom = kFactor;
      kTarget = modeTargetKFactor(next);
      kTween = 0;
      waves.push({
        x: hasPointer ? lensX : width * 0.5,
        y: hasPointer ? lensY : height * 0.45,
        age: 0,
        amp: 14,
      });
      wake();
    }
  };

  const onRipple = (event: Event) => {
    const detail = (event as CustomEvent<{ x?: number; y?: number; rings?: number }>).detail ?? {};
    const x = detail.x ?? width * 0.5;
    const y = detail.y ?? height * 0.45;
    const rings = Math.max(1, Math.min(3, detail.rings ?? 2));
    for (let k = 0; k < rings; k++) {
      waves.push({ x, y, age: -k * 0.18, amp: 16 });
    }
    wake();
  };

  const onTheme = () => {
    fromRgb = [...currentRgb];
    targetRgb = readAccentRgb();
    rgbTween = 0;
    wake();
  };

  const onVisibility = () => {
    if (document.hidden) {
      cancelAnimationFrame(frame);
      frame = 0;
    } else {
      wake();
    }
  };

  let resizeFrame = 0;
  const onResize = () => {
    cancelAnimationFrame(resizeFrame);
    resizeFrame = requestAnimationFrame(resize);
  };

  resize();
  document.body.prepend(canvas);
  renderFrame(performance.now());
  wake();

  window.addEventListener('pointermove', onMove, { passive: true });
  window.addEventListener('pointerdown', onDown, { passive: true });
  window.addEventListener('pointerup', onUp, { passive: true });
  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener(FIELD_MODE_EVENT, onMode);
  window.addEventListener(FIELD_RIPPLE_EVENT, onRipple);
  window.addEventListener(THEME_CHANGE_EVENT, onTheme);
  document.addEventListener('visibilitychange', onVisibility);
  document.documentElement.addEventListener('pointerleave', onLeave);
  window.addEventListener('blur', onLeave);
  window.addEventListener('resize', onResize);

  return () => {
    cancelAnimationFrame(frame);
    cancelAnimationFrame(resizeFrame);
    frame = 0;
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerdown', onDown);
    window.removeEventListener('pointerup', onUp);
    window.removeEventListener('scroll', onScroll);
    window.removeEventListener(FIELD_MODE_EVENT, onMode);
    window.removeEventListener(FIELD_RIPPLE_EVENT, onRipple);
    window.removeEventListener(THEME_CHANGE_EVENT, onTheme);
    document.removeEventListener('visibilitychange', onVisibility);
    document.documentElement.removeEventListener('pointerleave', onLeave);
    window.removeEventListener('blur', onLeave);
    window.removeEventListener('resize', onResize);
    canvas.remove();
  };
}

/** Starts the Caustic Lens optical field while cursor effects are enabled. */
export function initCursorField(): void {
  whileEffectsEnabled(() => startCursorField());
}

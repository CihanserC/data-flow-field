import type { EngineConfig, NormalizedMetrics, Particle, StepMetric } from '../../types';
import { createPerlin, type PerlinNoise } from './perlin';
import { deriveSeed, hashString, mulberry32 } from './prng';

export const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

/** How fast the field evolves along the noise z-axis per frame. */
export const Z_STEP = 0.0015;

export const DEFAULT_CANVAS = { width: 1200, height: 800 } as const;

/** Maps a signed net return R to a base HSL hue (positive 150–190, negative 330–15). */
export function hueFromReturn(r: number): number {
  const mag = clamp(Math.abs(r) / 0.5, 0, 1);
  if (r >= 0) return lerp(150, 190, mag);
  return (330 + 45 * mag) % 360;
}

/**
 * Data → math mapping (PLAN.md §4). Overrides win over derived values.
 */
export function deriveConfig(
  metrics: NormalizedMetrics,
  overrides: Partial<EngineConfig> = {},
): EngineConfig {
  const sigma = clamp(metrics.volatility, 0, 1);
  const v = clamp(metrics.volumeIntensity, 0, 1);
  const derived: EngineConfig = {
    seed: hashString(`${metrics.netReturn.toFixed(6)}|${metrics.count}|${sigma.toFixed(6)}`),
    noiseScale: round(lerp(0.0015, 0.008, sigma), 5),
    turbulence: round(lerp(1, 4, sigma), 3),
    particleCount: Math.round(lerp(500, 4000, v)),
    alpha: round(lerp(0.03, 0.15, v), 3),
    baseHue: round(hueFromReturn(metrics.netReturn), 2),
    speed: 1.5,
    maxFrames: 600,
    infinite: false,
    width: DEFAULT_CANVAS.width,
    height: DEFAULT_CANVAS.height,
  };
  return { ...derived, ...overrides };
}

function round(v: number, digits: number): number {
  const f = 10 ** digits;
  return Math.round(v * f) / f;
}

/** Vector field θ(x, y, z) = noise01(x·s, y·s, z) · 2π · turbulence. */
export class FlowField {
  private readonly noise: PerlinNoise;

  constructor(
    seed: number,
    private readonly noiseScale: number,
    private readonly turbulence: number,
  ) {
    this.noise = createPerlin(mulberry32(deriveSeed(seed, 'noise')));
  }

  angleAt(x: number, y: number, z = 0): number {
    const n = (this.noise.noise3D(x * this.noiseScale, y * this.noiseScale, z) + 1) / 2;
    return n * Math.PI * 2 * this.turbulence;
  }
}

const NEUTRAL_STEP: StepMetric = { momentum: 1, hueShift: 0 };

/** Places particles deterministically; particle i inherits step metric i mod N. */
export function createParticles(config: EngineConfig, steps: StepMetric[]): Particle[] {
  const rng = mulberry32(deriveSeed(config.seed, 'particles'));
  const particles: Particle[] = [];
  for (let i = 0; i < config.particleCount; i++) {
    const step = steps.length > 0 ? steps[i % steps.length] : NEUTRAL_STEP;
    const x = rng() * config.width;
    const y = rng() * config.height;
    particles.push({
      id: i,
      pos: { x, y },
      prev: { x, y },
      speed: config.speed * step.momentum,
      hue: (((config.baseHue + step.hueShift) % 360) + 360) % 360,
      wrapped: false,
    });
  }
  return particles;
}

/**
 * Advances all particles one step along the field (pure w.r.t. inputs; mutates particles).
 * Particles leaving the canvas wrap to the opposite edge and are flagged `wrapped`,
 * so renderers break the stroke instead of drawing a line across the canvas.
 */
export function stepParticles(
  particles: Particle[],
  field: FlowField,
  config: EngineConfig,
  frame: number,
): void {
  const { width, height } = config;
  const z = frame * Z_STEP;
  for (const p of particles) {
    const angle = field.angleAt(p.pos.x, p.pos.y, z);
    let nx = p.pos.x + Math.cos(angle) * p.speed;
    let ny = p.pos.y + Math.sin(angle) * p.speed;
    let wrapped = false;
    if (nx < 0) { nx += width; wrapped = true; } else if (nx >= width) { nx -= width; wrapped = true; }
    if (ny < 0) { ny += height; wrapped = true; } else if (ny >= height) { ny -= height; wrapped = true; }
    p.wrapped = wrapped;
    if (wrapped) {
      p.prev.x = nx;
      p.prev.y = ny;
    } else {
      p.prev.x = p.pos.x;
      p.prev.y = p.pos.y;
    }
    p.pos.x = nx;
    p.pos.y = ny;
  }
}

import { describe, expect, it } from 'vitest';
import { hashString, mulberry32, seedFromNumber } from '../src/core/math/prng';
import { createPerlin } from '../src/core/math/perlin';
import {
  FlowField,
  createParticles,
  deriveConfig,
  hueFromReturn,
  stepParticles,
} from '../src/core/math/flowField';
import { normalizeOHLCV, normalizeWeather } from '../src/core/data/normalizer';
import { generateScenario, generateWeather } from '../src/core/data/synthetic';
import { SvgExporter, fmt } from '../src/core/renderer/svgExporter';
import type { EngineConfig, NormalizedMetrics } from '../src/types';

const take = (rng: () => number, n: number): number[] => Array.from({ length: n }, () => rng());

function simulateSvg(config: EngineConfig, metrics: NormalizedMetrics, frames: number): string {
  const field = new FlowField(config.seed, config.noiseScale, config.turbulence);
  const particles = createParticles(config, metrics.steps);
  const svg = new SvgExporter({ sampleEvery: 2 });
  svg.begin(particles);
  for (let f = 0; f < frames; f++) {
    stepParticles(particles, field, config, f);
    svg.record(particles);
  }
  return svg.toSVGString(config);
}

describe('mulberry32', () => {
  it('produces identical sequences for identical seeds', () => {
    expect(take(mulberry32(1234), 100)).toEqual(take(mulberry32(1234), 100));
  });

  it('produces different sequences for different seeds', () => {
    expect(take(mulberry32(1), 10)).not.toEqual(take(mulberry32(2), 10));
  });

  it('stays in [0, 1)', () => {
    for (const v of take(mulberry32(99), 10_000)) {
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });

  it('matches a known reference value (guards against accidental algorithm changes)', () => {
    const first = mulberry32(0)();
    expect(first).toBeCloseTo(0.26642920868471265, 12);
  });
});

describe('hash helpers', () => {
  it('hashString is stable', () => {
    expect(hashString('flow')).toBe(hashString('flow'));
    expect(hashString('flow')).not.toBe(hashString('flox'));
  });

  it('seedFromNumber ignores float noise below precision', () => {
    expect(seedFromNumber(0.1 + 0.2)).toBe(seedFromNumber(0.3));
    expect(seedFromNumber(NaN)).toBe(seedFromNumber(0));
  });
});

describe('perlin noise', () => {
  it('is deterministic for a given seed', () => {
    const a = createPerlin(mulberry32(7));
    const b = createPerlin(mulberry32(7));
    for (let i = 0; i < 200; i++) {
      const x = i * 0.137;
      const y = i * 0.291;
      expect(a.noise2D(x, y)).toBe(b.noise2D(x, y));
      expect(a.noise3D(x, y, i * 0.05)).toBe(b.noise3D(x, y, i * 0.05));
    }
  });

  it('differs across seeds', () => {
    const a = createPerlin(mulberry32(1));
    const b = createPerlin(mulberry32(2));
    let diff = 0;
    for (let i = 0; i < 50; i++) if (a.noise2D(i * 0.33, i * 0.71) !== b.noise2D(i * 0.33, i * 0.71)) diff++;
    expect(diff).toBeGreaterThan(40);
  });

  it('stays within [-1, 1] and is zero on integer lattice points', () => {
    const n = createPerlin(mulberry32(3));
    for (let i = 0; i < 2000; i++) {
      const v2 = n.noise2D(i * 0.173, i * 0.0917);
      const v3 = n.noise3D(i * 0.173, i * 0.0917, i * 0.031);
      expect(Math.abs(v2)).toBeLessThanOrEqual(1);
      expect(Math.abs(v3)).toBeLessThanOrEqual(1);
    }
    expect(n.noise2D(3, 5)).toBe(0);
  });
});

describe('data → config mapping', () => {
  it('synthetic scenarios are reproducible', () => {
    expect(generateScenario('crash', 42)).toEqual(generateScenario('crash', 42));
    expect(generateWeather(7)).toEqual(generateWeather(7));
  });

  it('identical data yields identical metrics and config', () => {
    const m1 = normalizeOHLCV(generateScenario('bull', 42));
    const m2 = normalizeOHLCV(generateScenario('bull', 42));
    expect(m1).toEqual(m2);
    expect(deriveConfig(m1)).toEqual(deriveConfig(m2));
  });

  it('scenarios map to the documented hue bands', () => {
    const bull = normalizeOHLCV(generateScenario('bull', 42));
    const crash = normalizeOHLCV(generateScenario('crash', 42));
    expect(bull.netReturn).toBeGreaterThan(0);
    expect(crash.netReturn).toBeLessThan(0);
    const bullHue = deriveConfig(bull).baseHue;
    const crashHue = deriveConfig(crash).baseHue;
    expect(bullHue).toBeGreaterThanOrEqual(150);
    expect(bullHue).toBeLessThanOrEqual(190);
    expect(crashHue >= 330 || crashHue <= 15).toBe(true);
  });

  it('hueFromReturn covers band edges', () => {
    expect(hueFromReturn(0)).toBe(150);
    expect(hueFromReturn(10)).toBe(190);
    expect(hueFromReturn(-10)).toBe(15);
    expect(hueFromReturn(-0.0001)).toBeCloseTo(330, 1);
  });

  it('volume intensity maps particle count into [500, 4000]', () => {
    const base = normalizeOHLCV(generateScenario('sideways', 1));
    expect(deriveConfig({ ...base, volumeIntensity: 0 }).particleCount).toBe(500);
    expect(deriveConfig({ ...base, volumeIntensity: 1 }).particleCount).toBe(4000);
  });

  it('overrides take precedence', () => {
    const m = normalizeOHLCV(generateScenario('bull', 42));
    const c = deriveConfig(m, { seed: 5, particleCount: 10 });
    expect(c.seed).toBe(5);
    expect(c.particleCount).toBe(10);
  });

  it('weather data also maps deterministically', () => {
    const a = deriveConfig(normalizeWeather(generateWeather(7)));
    const b = deriveConfig(normalizeWeather(generateWeather(7)));
    expect(a).toEqual(b);
  });
});

describe('simulation + SVG output', () => {
  const metrics = normalizeOHLCV(generateScenario('crash', 42));
  const config = deriveConfig(metrics, { particleCount: 150, width: 400, height: 300 });

  it('produces byte-identical SVG for identical inputs', () => {
    expect(simulateSvg(config, metrics, 120)).toBe(simulateSvg(config, metrics, 120));
  });

  it('changes when the seed changes', () => {
    const other = { ...config, seed: config.seed + 1 };
    expect(simulateSvg(config, metrics, 60)).not.toBe(simulateSvg(other, metrics, 60));
  });

  it('keeps particles inside the canvas', () => {
    const field = new FlowField(config.seed, config.noiseScale, config.turbulence);
    const ps = createParticles(config, metrics.steps);
    for (let f = 0; f < 300; f++) stepParticles(ps, field, config, f);
    for (const p of ps) {
      expect(p.pos.x).toBeGreaterThanOrEqual(0);
      expect(p.pos.x).toBeLessThan(config.width);
      expect(p.pos.y).toBeGreaterThanOrEqual(0);
      expect(p.pos.y).toBeLessThan(config.height);
    }
  });

  it('emits a well-formed SVG with rounded coordinates and no NaN', () => {
    const svg = simulateSvg(config, metrics, 200);
    expect(svg.startsWith('<?xml')).toBe(true);
    expect(svg).toContain('<svg xmlns="http://www.w3.org/2000/svg"');
    expect(svg).toContain(`viewBox="0 0 ${config.width} ${config.height}"`);
    expect(svg.trimEnd().endsWith('</svg>')).toBe(true);
    expect(svg).not.toMatch(/NaN|Infinity|undefined/);
    const paths = svg.match(/<path [^>]*\/>/g) ?? [];
    expect(paths.length).toBeGreaterThan(0);
    for (const p of paths) {
      const d = /d="([^"]+)"/.exec(p)?.[1] ?? '';
      expect(d).toMatch(/^M/);
      // Only M/L commands and numbers with at most 2 decimals.
      expect(d).toMatch(/^(?:[ML]-?\d+(?:\.\d{1,2})? -?\d+(?:\.\d{1,2})?(?: -?\d+(?:\.\d{1,2})? -?\d+(?:\.\d{1,2})?)*)+$/);
    }
  });

  it('breaks paths on wrap instead of drawing across the canvas', () => {
    const svg = simulateSvg({ ...config, speed: 6 }, metrics, 200);
    const segments = svg.match(/M/g)?.length ?? 0;
    const paths = svg.match(/<path /g)?.length ?? 0;
    expect(segments).toBeGreaterThan(paths);
    // No single L-step should jump more than a few step lengths.
    for (const d of svg.match(/d="([^"]+)"/g) ?? []) {
      for (const seg of d.slice(3, -1).split('M').filter(Boolean)) {
        const nums = seg.replace('L', ' ').trim().split(/\s+/).map(Number);
        for (let i = 2; i < nums.length; i += 2) {
          const dist = Math.hypot(nums[i] - nums[i - 2], nums[i + 1] - nums[i - 1]);
          expect(dist).toBeLessThan(6 * 1.5 * 2 + 0.1);
        }
      }
    }
  });

  it('fmt rounds to 2 decimals and normalizes -0', () => {
    expect(fmt(1.23456)).toBe('1.23');
    expect(fmt(-0.001)).toBe('0');
    expect(fmt(10)).toBe('10');
  });
});

import type { OHLCV, ScenarioName, WeatherPoint } from '../../types';
import { deriveSeed, mulberry32, type RNG } from '../math/prng';

interface ScenarioParams {
  drift: number;
  vol: number;
  volumeBase: number;
  /** Optional regime switch: day index after which drift changes. */
  breakAt?: number;
  driftAfter?: number;
}

const SCENARIOS: Record<ScenarioName, ScenarioParams> = {
  bull: { drift: 0.006, vol: 0.022, volumeBase: 1200 },
  crash: { drift: 0.001, vol: 0.025, volumeBase: 1500, breakAt: 0.55, driftAfter: -0.022 },
  sideways: { drift: 0, vol: 0.012, volumeBase: 800 },
};

/** Approximately standard normal sample via Box–Muller on the seeded RNG. */
function gaussian(rng: RNG): number {
  const u = Math.max(rng(), 1e-12);
  const v = rng();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

export const SCENARIO_LABELS: Record<ScenarioName, string> = {
  bull: 'Synthetic · Bull Run',
  crash: 'Synthetic · Crash',
  sideways: 'Synthetic · Sideways',
};

/** Deterministic daily OHLCV series (geometric random walk with drift). */
export function generateScenario(name: ScenarioName, seed = 42, n = 90): OHLCV[] {
  const p = SCENARIOS[name];
  const rng = mulberry32(deriveSeed(seed, `scenario:${name}`));
  const out: OHLCV[] = [];
  let price = 30000;
  const day = 86_400_000;
  const start = Date.UTC(2024, 0, 1);
  for (let i = 0; i < n; i++) {
    const drift = p.breakAt !== undefined && i >= n * p.breakAt ? (p.driftAfter ?? p.drift) : p.drift;
    const stress = drift < 0 ? 1.8 : 1;
    const open = price;
    const ret = drift + p.vol * stress * gaussian(rng);
    const close = Math.max(1, open * (1 + ret));
    const wickUp = Math.abs(gaussian(rng)) * p.vol * 0.5 * stress;
    const wickDn = Math.abs(gaussian(rng)) * p.vol * 0.5 * stress;
    const high = Math.max(open, close) * (1 + wickUp);
    const low = Math.min(open, close) * (1 - wickDn);
    const volume = p.volumeBase * stress * (0.6 + rng() * 0.8) * (1 + Math.abs(ret) * 20);
    out.push({ time: start + i * day, open, high, low, close, volume });
    price = close;
  }
  return out;
}

/** Deterministic weather series used as offline fallback for the weather source. */
export function generateWeather(seed = 7, n = 90): WeatherPoint[] {
  const rng = mulberry32(deriveSeed(seed, 'weather'));
  const out: WeatherPoint[] = [];
  const day = 86_400_000;
  const start = Date.UTC(2024, 8, 1);
  for (let i = 0; i < n; i++) {
    const seasonal = 18 - 12 * (i / n) + 3 * Math.sin(i / 6);
    const range = 6 + rng() * 6;
    const tempMax = seasonal + range / 2 + gaussian(rng);
    const tempMin = seasonal - range / 2 + gaussian(rng);
    const windSpeed = Math.max(0, 12 + 8 * gaussian(rng));
    const precipitation = rng() < 0.35 ? rng() * 15 : 0;
    out.push({ time: start + i * day, tempMax, tempMin, windSpeed, precipitation });
  }
  return out;
}

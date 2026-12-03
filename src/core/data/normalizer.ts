import type { NormalizedMetrics, OHLCV, StepMetric, WeatherPoint } from '../../types';

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** Mean daily relative range treated as "maximum" volatility (10%). */
export const VOLATILITY_REFERENCE = 0.1;

export const EMPTY_METRICS: NormalizedMetrics = Object.freeze({
  volatility: 0,
  rawVolatility: 0,
  netReturn: 0,
  volumeIntensity: 0,
  steps: [],
  count: 0,
}) as NormalizedMetrics;

/** Keeps only records with finite, sensible numbers (open > 0, volume ≥ 0). */
export function cleanOHLCV(series: ReadonlyArray<Partial<OHLCV> | null | undefined>): OHLCV[] {
  const out: OHLCV[] = [];
  for (const r of series) {
    if (!r) continue;
    const { time, open, high, low, close, volume } = r;
    if (!isNum(open) || !isNum(high) || !isNum(low) || !isNum(close) || !isNum(volume)) continue;
    if (open <= 0 || volume < 0) continue;
    out.push({ time: isNum(time) ? time : out.length, open, high, low, close, volume });
  }
  return out;
}

function stepFromChange(change: number, momentumGain: number, hueGain: number): StepMetric {
  return {
    momentum: clamp(1 + change * momentumGain, 0.5, 1.5),
    hueShift: clamp(change * hueGain, -20, 20),
  };
}

/** σ, R, V and per-step momentum for an OHLCV series. */
export function normalizeOHLCV(series: ReadonlyArray<Partial<OHLCV> | null | undefined>): NormalizedMetrics {
  const data = cleanOHLCV(series);
  const n = data.length;
  if (n === 0) return { ...EMPTY_METRICS, steps: [] };

  let rangeSum = 0;
  let volSum = 0;
  let volMax = 0;
  const steps: StepMetric[] = [];
  for (const d of data) {
    rangeSum += Math.abs(d.high - d.low) / d.open;
    volSum += d.volume;
    volMax = Math.max(volMax, d.volume);
    steps.push(stepFromChange((d.close - d.open) / d.open, 10, 400));
  }
  const rawVolatility = rangeSum / n;
  const netReturn = (data[n - 1].close - data[0].open) / data[0].open;
  const volumeIntensity = volMax > 0 ? clamp(volSum / n / volMax, 0, 1) : 0;

  return {
    volatility: clamp(rawVolatility / VOLATILITY_REFERENCE, 0, 1),
    rawVolatility,
    netReturn: Number.isFinite(netReturn) ? netReturn : 0,
    volumeIntensity,
    steps,
    count: n,
  };
}

export function cleanWeather(
  series: ReadonlyArray<Partial<WeatherPoint> | null | undefined>,
): WeatherPoint[] {
  const out: WeatherPoint[] = [];
  for (const r of series) {
    if (!r) continue;
    const { time, tempMax, tempMin, windSpeed, precipitation } = r;
    if (!isNum(tempMax) || !isNum(tempMin) || !isNum(windSpeed)) continue;
    out.push({
      time: isNum(time) ? time : out.length,
      tempMax,
      tempMin,
      windSpeed: Math.max(0, windSpeed),
      precipitation: isNum(precipitation) ? Math.max(0, precipitation) : 0,
    });
  }
  return out;
}

/** Diurnal range of 30 °C treated as maximum "volatility". */
const TEMP_RANGE_REFERENCE = 30;
/** A 20 °C drift over the series is treated like a ±100% return. */
const TEMP_DRIFT_REFERENCE = 20;

/**
 * Weather analogue of the market metrics:
 * σ ← mean diurnal range, R ← drift of mean temperature, V ← wind (70%) + precipitation (30%).
 */
export function normalizeWeather(
  series: ReadonlyArray<Partial<WeatherPoint> | null | undefined>,
): NormalizedMetrics {
  const data = cleanWeather(series);
  const n = data.length;
  if (n === 0) return { ...EMPTY_METRICS, steps: [] };

  const mean = (d: WeatherPoint): number => (d.tempMax + d.tempMin) / 2;
  let rangeSum = 0;
  let windSum = 0;
  let windMax = 0;
  let precipSum = 0;
  const steps: StepMetric[] = [];
  for (let i = 0; i < n; i++) {
    const d = data[i];
    rangeSum += Math.abs(d.tempMax - d.tempMin) / TEMP_RANGE_REFERENCE;
    windSum += d.windSpeed;
    windMax = Math.max(windMax, d.windSpeed);
    precipSum += d.precipitation;
    const delta = i === 0 ? 0 : mean(d) - mean(data[i - 1]);
    steps.push(stepFromChange(delta / 10, 1, 20));
  }
  const rawVolatility = rangeSum / n;
  const netReturn = clamp((mean(data[n - 1]) - mean(data[0])) / TEMP_DRIFT_REFERENCE, -1, 1);
  const wind = windMax > 0 ? windSum / n / windMax : 0;
  const precip = clamp(precipSum / n / 10, 0, 1);

  return {
    volatility: clamp(rawVolatility, 0, 1),
    rawVolatility,
    netReturn,
    volumeIntensity: clamp(0.7 * wind + 0.3 * precip, 0, 1),
    steps,
    count: n,
  };
}

import { describe, expect, it } from 'vitest';
import {
  VOLATILITY_REFERENCE,
  cleanOHLCV,
  normalizeOHLCV,
  normalizeWeather,
} from '../src/core/data/normalizer';
import { generateScenario, generateWeather } from '../src/core/data/synthetic';
import { parseBinanceKlines, parseOpenMeteo } from '../src/core/data/apiClient';
import type { NormalizedMetrics, OHLCV } from '../src/types';

const candle = (o: number, h: number, l: number, c: number, v = 100, t = 0): OHLCV => ({
  time: t,
  open: o,
  high: h,
  low: l,
  close: c,
  volume: v,
});

function expectBounded(m: NormalizedMetrics): void {
  expect(m.volatility).toBeGreaterThanOrEqual(0);
  expect(m.volatility).toBeLessThanOrEqual(1);
  expect(m.volumeIntensity).toBeGreaterThanOrEqual(0);
  expect(m.volumeIntensity).toBeLessThanOrEqual(1);
  expect(Number.isFinite(m.netReturn)).toBe(true);
  for (const s of m.steps) {
    expect(s.momentum).toBeGreaterThanOrEqual(0.5);
    expect(s.momentum).toBeLessThanOrEqual(1.5);
    expect(Math.abs(s.hueShift)).toBeLessThanOrEqual(20);
  }
}

describe('normalizeOHLCV', () => {
  it('handles an empty series', () => {
    const m = normalizeOHLCV([]);
    expect(m).toEqual({ volatility: 0, rawVolatility: 0, netReturn: 0, volumeIntensity: 0, steps: [], count: 0 });
  });

  it('handles zero volatility (H = L, flat price)', () => {
    const m = normalizeOHLCV([candle(100, 100, 100, 100), candle(100, 100, 100, 100)]);
    expect(m.volatility).toBe(0);
    expect(m.rawVolatility).toBe(0);
    expect(m.netReturn).toBe(0);
    expect(m.steps).toEqual([
      { momentum: 1, hueShift: 0 },
      { momentum: 1, hueShift: 0 },
    ]);
  });

  it('computes σ, R and V per the specification', () => {
    const data = [candle(100, 110, 90, 105, 50), candle(105, 115, 100, 110, 100)];
    const m = normalizeOHLCV(data);
    const sigma = (20 / 100 + 15 / 105) / 2;
    expect(m.rawVolatility).toBeCloseTo(sigma, 10);
    expect(m.volatility).toBeCloseTo(Math.min(1, sigma / VOLATILITY_REFERENCE), 10);
    expect(m.netReturn).toBeCloseTo(0.1, 10);
    expect(m.volumeIntensity).toBeCloseTo(75 / 100, 10);
    expect(m.count).toBe(2);
  });

  it('reports negative returns', () => {
    const m = normalizeOHLCV([candle(100, 101, 79, 80)]);
    expect(m.netReturn).toBeCloseTo(-0.2, 10);
    expect(m.steps[0].hueShift).toBeLessThan(0);
    expect(m.steps[0].momentum).toBeLessThan(1);
  });

  it('drops records with missing / NaN / non-positive open', () => {
    const series = [
      candle(100, 110, 90, 105),
      { ...candle(100, 110, 90, 105), close: NaN },
      { open: 100, high: 110 } as Partial<OHLCV>,
      candle(0, 10, 0, 5),
      null,
      undefined,
      candle(105, 106, 104, 106),
    ];
    expect(cleanOHLCV(series)).toHaveLength(2);
    const m = normalizeOHLCV(series);
    expect(m.count).toBe(2);
    expect(m.netReturn).toBeCloseTo(0.06, 10);
    expectBounded(m);
  });

  it('treats all-zero volume as zero intensity', () => {
    const m = normalizeOHLCV([candle(100, 101, 99, 100, 0), candle(100, 101, 99, 100, 0)]);
    expect(m.volumeIntensity).toBe(0);
  });

  it('clamps extreme volatility to 1', () => {
    const m = normalizeOHLCV([candle(100, 1000, 1, 500)]);
    expect(m.volatility).toBe(1);
    expectBounded(m);
  });

  it('keeps all synthetic scenarios bounded', () => {
    for (const s of ['bull', 'crash', 'sideways'] as const) {
      const m = normalizeOHLCV(generateScenario(s, 42));
      expect(m.count).toBe(90);
      expectBounded(m);
    }
  });
});

describe('normalizeWeather', () => {
  it('handles an empty series', () => {
    expect(normalizeWeather([]).count).toBe(0);
  });

  it('skips records with missing temperatures and stays bounded', () => {
    const m = normalizeWeather([
      { time: 0, tempMax: 20, tempMin: 10, windSpeed: 10, precipitation: 0 },
      { time: 1, tempMax: NaN, tempMin: 10, windSpeed: 10, precipitation: 0 },
      { time: 2, tempMax: 24, tempMin: 14, windSpeed: 20 },
    ]);
    expect(m.count).toBe(2);
    expect(m.netReturn).toBeCloseTo(4 / 20, 10);
    expectBounded(m);
  });

  it('keeps synthetic weather bounded', () => {
    expectBounded(normalizeWeather(generateWeather(7)));
  });
});

describe('API payload parsing', () => {
  it('parses Binance kline rows', () => {
    const rows = [[1700000000000, '100.5', '110', '90', '105', '1234.5', 0, '0', 0, '0', '0', '0']];
    expect(parseBinanceKlines(rows)).toEqual([
      { time: 1700000000000, open: 100.5, high: 110, low: 90, close: 105, volume: 1234.5 },
    ]);
    expect(() => parseBinanceKlines({ code: -1 })).toThrow();
  });

  it('parses Open-Meteo daily payloads with null gaps', () => {
    const payload = {
      daily: {
        time: ['2024-01-01', '2024-01-02'],
        temperature_2m_max: [10, null],
        temperature_2m_min: [2, 3],
        wind_speed_10m_max: [15, 20],
        precipitation_sum: [null, 1.2],
      },
    };
    const parsed = parseOpenMeteo(payload);
    expect(parsed).toHaveLength(2);
    expect(parsed[0].precipitation).toBe(0);
    expect(Number.isNaN(parsed[1].tempMax)).toBe(true);
    expect(normalizeWeather(parsed).count).toBe(1);
  });
});

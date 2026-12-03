import type { OHLCV, WeatherPoint } from '../../types';
import { generateScenario, generateWeather } from './synthetic';

export const BINANCE_KLINES_URL =
  'https://api.binance.com/api/v3/klines?symbol=BTCUSDT&interval=1d&limit=90';

export interface FetchResult<T> {
  data: T[];
  source: 'live' | 'fallback';
  error?: string;
}

async function fetchJson(url: string, timeoutMs: number): Promise<unknown> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

const errMsg = (e: unknown): string => (e instanceof Error ? e.message : String(e));

/** Parses Binance kline rows: [openTime, open, high, low, close, volume, ...] (numeric strings). */
export function parseBinanceKlines(raw: unknown): OHLCV[] {
  if (!Array.isArray(raw)) throw new Error('Unexpected kline payload');
  return raw.map((row): OHLCV => {
    if (!Array.isArray(row) || row.length < 6) throw new Error('Malformed kline row');
    return {
      time: Number(row[0]),
      open: Number(row[1]),
      high: Number(row[2]),
      low: Number(row[3]),
      close: Number(row[4]),
      volume: Number(row[5]),
    };
  });
}

/** BTC/USDT daily candles; falls back to the deterministic "sideways" scenario on any failure. */
export async function fetchBinanceKlines(timeoutMs = 5000): Promise<FetchResult<OHLCV>> {
  try {
    const data = parseBinanceKlines(await fetchJson(BINANCE_KLINES_URL, timeoutMs));
    if (data.length === 0) throw new Error('Empty kline response');
    return { data, source: 'live' };
  } catch (e) {
    return { data: generateScenario('sideways'), source: 'fallback', error: errMsg(e) };
  }
}

export function openMeteoUrl(lat: number, lon: number): string {
  const params = new URLSearchParams({
    latitude: lat.toFixed(4),
    longitude: lon.toFixed(4),
    daily: 'temperature_2m_max,temperature_2m_min,wind_speed_10m_max,precipitation_sum',
    past_days: '90',
    forecast_days: '1',
    timezone: 'UTC',
  });
  return `https://api.open-meteo.com/v1/forecast?${params.toString()}`;
}

interface OpenMeteoDaily {
  time?: string[];
  temperature_2m_max?: (number | null)[];
  temperature_2m_min?: (number | null)[];
  wind_speed_10m_max?: (number | null)[];
  precipitation_sum?: (number | null)[];
}

export function parseOpenMeteo(raw: unknown): WeatherPoint[] {
  const daily = (raw as { daily?: OpenMeteoDaily } | null)?.daily;
  if (!daily?.time) throw new Error('Unexpected Open-Meteo payload');
  return daily.time.map((t, i) => ({
    time: Date.parse(t),
    tempMax: daily.temperature_2m_max?.[i] ?? NaN,
    tempMin: daily.temperature_2m_min?.[i] ?? NaN,
    windSpeed: daily.wind_speed_10m_max?.[i] ?? NaN,
    precipitation: daily.precipitation_sum?.[i] ?? 0,
  }));
}

/** Daily weather for the past ~90 days; falls back to deterministic synthetic weather. */
export async function fetchOpenMeteo(
  lat = 41.0082,
  lon = 28.9784,
  timeoutMs = 5000,
): Promise<FetchResult<WeatherPoint>> {
  try {
    const data = parseOpenMeteo(await fetchJson(openMeteoUrl(lat, lon), timeoutMs));
    if (data.length === 0) throw new Error('Empty weather response');
    return { data, source: 'live' };
  } catch (e) {
    return { data: generateWeather(), source: 'fallback', error: errMsg(e) };
  }
}

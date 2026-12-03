/** A single OHLCV candle (financial time step). */
export interface OHLCV {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

/** A single daily weather record. */
export interface WeatherPoint {
  time: number;
  tempMax: number;
  tempMin: number;
  windSpeed: number;
  precipitation: number;
}

/** Per-time-step metric inherited by particles assigned to step i (mod N). */
export interface StepMetric {
  /** Speed multiplier, typically in [0.5, 1.5]. */
  momentum: number;
  /** Hue offset in degrees, typically in [-20, 20]. */
  hueShift: number;
}

export interface NormalizedMetrics {
  /** σ: mean relative range, scaled by a reference level and clamped to [0, 1]. */
  volatility: number;
  /** Unscaled σ (mean of (High − Low) / Open, or the weather equivalent). */
  rawVolatility: number;
  /** R: net return, raw signed value (e.g. 0.12 = +12%). */
  netReturn: number;
  /** V: normalized mean volume in [0, 1]. */
  volumeIntensity: number;
  steps: StepMetric[];
  /** Number of valid records used (N). */
  count: number;
}

export interface EngineConfig {
  seed: number;
  noiseScale: number;
  turbulence: number;
  particleCount: number;
  alpha: number;
  baseHue: number;
  speed: number;
  maxFrames: number;
  infinite: boolean;
  width: number;
  height: number;
}

export interface Vector2D {
  x: number;
  y: number;
}

export interface Particle {
  id: number;
  pos: Vector2D;
  prev: Vector2D;
  speed: number;
  hue: number;
  /** True when the particle wrapped around a boundary during the last step. */
  wrapped: boolean;
}

export type ScenarioName = 'bull' | 'crash' | 'sideways';

export type DataSourceKind = ScenarioName | 'binance' | 'weather';

export interface DatasetInfo {
  label: string;
  source: 'synthetic' | 'live' | 'fallback';
  metrics: NormalizedMetrics;
}

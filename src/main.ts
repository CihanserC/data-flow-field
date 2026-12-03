import './style.css';
import type { DataSourceKind, DatasetInfo, EngineConfig, NormalizedMetrics } from './types';
import { deriveConfig } from './core/math/flowField';
import { normalizeOHLCV, normalizeWeather } from './core/data/normalizer';
import { SCENARIO_LABELS, generateScenario } from './core/data/synthetic';
import { fetchBinanceKlines, fetchOpenMeteo } from './core/data/apiClient';
import { CanvasRenderer } from './core/renderer/canvasRenderer';
import { createControls } from './ui/controls';
import { createHud } from './ui/hud';

const SCENARIO_SEED = 42;

const canvas = document.querySelector<HTMLCanvasElement>('#canvas');
const panel = document.querySelector<HTMLElement>('#panel');
const hudRoot = document.querySelector<HTMLElement>('#hud');
if (!canvas || !panel || !hudRoot) throw new Error('Missing root elements');

let sourceKind: DataSourceKind = 'bull';
let dataset: DatasetInfo | null = null;
let overrides: Partial<EngineConfig> = {};
let config: EngineConfig | null = null;
let loadToken = 0;

const hud = createHud(hudRoot);

const renderer = new CanvasRenderer(canvas, {
  onFrame: (frame) => {
    if (config) hud.setFrame(frame, config.maxFrames, config.infinite);
  },
  onComplete: () => controls.setRunning(false, true),
});

const controls = createControls(panel, {
  onSourceChange: (kind) => void loadSource(kind),
  onOverride: (patch) => {
    overrides = { ...overrides, ...patch };
    regenerate();
  },
  onResetOverrides: () => {
    overrides = {};
    regenerate();
  },
  onRegenerate: () => regenerate(),
  onTogglePause: () => togglePause(),
  onDownloadPNG: () => downloadPNG(),
  onDownloadSVG: () => downloadSVG(),
});

async function loadDataset(kind: DataSourceKind): Promise<DatasetInfo> {
  switch (kind) {
    case 'bull':
    case 'crash':
    case 'sideways':
      return {
        label: SCENARIO_LABELS[kind],
        source: 'synthetic',
        metrics: normalizeOHLCV(generateScenario(kind, SCENARIO_SEED)),
      };
    case 'binance': {
      const res = await fetchBinanceKlines();
      return {
        label: res.source === 'live' ? 'BTC/USDT · 1d × 90' : SCENARIO_LABELS.sideways,
        source: res.source,
        metrics: normalizeOHLCV(res.data),
      };
    }
    case 'weather': {
      const res = await fetchOpenMeteo();
      return {
        label: res.source === 'live' ? 'Weather · Istanbul · 90d' : 'Synthetic weather',
        source: res.source,
        metrics: normalizeWeather(res.data),
      };
    }
  }
}

async function loadSource(kind: DataSourceKind): Promise<void> {
  const token = ++loadToken;
  sourceKind = kind;
  controls.setBusy(true);
  controls.setStatus('Loading data…', 'busy');
  try {
    const info = await loadDataset(kind);
    if (token !== loadToken) return; // a newer request superseded this one
    dataset = info;
    overrides = {};
    controls.setStatus(
      info.source === 'fallback'
        ? 'Live API unavailable — using deterministic fallback data'
        : `${info.metrics.count} records loaded`,
      info.source === 'fallback' ? 'warn' : 'ok',
    );
    regenerate();
  } finally {
    if (token === loadToken) controls.setBusy(false);
  }
}

function currentMetrics(): NormalizedMetrics | null {
  return dataset?.metrics ?? null;
}

function regenerate(): void {
  const metrics = currentMetrics();
  if (!metrics || !dataset) return;
  config = deriveConfig(metrics, overrides);
  controls.setValues(config);
  hud.update(dataset, config);
  hud.setFrame(0, config.maxFrames, config.infinite);
  renderer.load(config, metrics);
  renderer.start();
  controls.setRunning(true, false);
}

function togglePause(): void {
  if (renderer.finished) return;
  const running = renderer.toggle();
  controls.setRunning(running, false);
}

function fileBase(): string {
  return `flowfield-${sourceKind}-${config?.seed ?? 0}`;
}

function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function downloadPNG(): void {
  canvas?.toBlob((blob) => {
    if (blob) triggerDownload(blob, `${fileBase()}.png`);
  }, 'image/png');
}

function downloadSVG(): void {
  const svg = renderer.exportSVG();
  if (!svg) return;
  triggerDownload(new Blob([svg], { type: 'image/svg+xml' }), `${fileBase()}.svg`);
}

window.addEventListener('keydown', (e) => {
  const target = e.target as HTMLElement | null;
  if (target && ['INPUT', 'SELECT', 'TEXTAREA'].includes(target.tagName)) return;
  if (e.code === 'Space') {
    e.preventDefault();
    togglePause();
  } else if (e.key === 'r' || e.key === 'R') {
    regenerate();
  } else if (e.key === 'h' || e.key === 'H') {
    hud.toggle();
  }
});

void loadSource(sourceKind);

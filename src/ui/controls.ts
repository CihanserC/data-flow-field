import type { DataSourceKind, EngineConfig } from '../types';

export interface ControlsCallbacks {
  onSourceChange(kind: DataSourceKind): void;
  onOverride(patch: Partial<EngineConfig>): void;
  onResetOverrides(): void;
  onRegenerate(): void;
  onTogglePause(): void;
  onDownloadPNG(): void;
  onDownloadSVG(): void;
}

export interface ControlsHandle {
  setValues(config: EngineConfig): void;
  setRunning(running: boolean, finished: boolean): void;
  setStatus(text: string, tone?: 'ok' | 'warn' | 'busy'): void;
  setBusy(busy: boolean): void;
}

interface SliderSpec {
  key: 'noiseScale' | 'turbulence' | 'particleCount' | 'maxFrames';
  label: string;
  min: number;
  max: number;
  step: number;
  format: (v: number) => string;
}

const SLIDERS: SliderSpec[] = [
  { key: 'noiseScale', label: 'Noise Scale', min: 0.0005, max: 0.015, step: 0.0001, format: (v) => v.toFixed(4) },
  { key: 'turbulence', label: 'Turbulence', min: 0.5, max: 6, step: 0.05, format: (v) => v.toFixed(2) },
  { key: 'particleCount', label: 'Particles', min: 100, max: 6000, step: 50, format: (v) => v.toFixed(0) },
  { key: 'maxFrames', label: 'Max Frames', min: 100, max: 2000, step: 50, format: (v) => v.toFixed(0) },
];

const SOURCES: { value: DataSourceKind; label: string }[] = [
  { value: 'bull', label: 'Synthetic · Bull Run' },
  { value: 'crash', label: 'Synthetic · Crash' },
  { value: 'sideways', label: 'Synthetic · Sideways' },
  { value: 'binance', label: 'Live · BTC/USDT (Binance)' },
  { value: 'weather', label: 'Live · Weather (Open-Meteo)' },
];

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs: Record<string, string> = {},
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  if (text !== undefined) node.textContent = text;
  return node;
}

export function createControls(root: HTMLElement, cb: ControlsCallbacks): ControlsHandle {
  root.innerHTML = '';
  root.append(el('h1', {}, 'Data Flow Field'));
  root.append(el('p', { class: 'subtitle' }, 'Deterministic generative art from time-series data'));

  // Data source
  const sourceGroup = el('section', { class: 'group' });
  sourceGroup.append(el('label', { for: 'source' }, 'Data Source'));
  const select = el('select', { id: 'source' });
  for (const s of SOURCES) select.append(el('option', { value: s.value }, s.label));
  select.addEventListener('change', () => cb.onSourceChange(select.value as DataSourceKind));
  sourceGroup.append(select);
  const status = el('div', { class: 'status', role: 'status' });
  sourceGroup.append(status);
  root.append(sourceGroup);

  // Sliders
  const paramGroup = el('section', { class: 'group' });
  paramGroup.append(el('h2', {}, 'Parameters'));
  const inputs = new Map<SliderSpec['key'], { input: HTMLInputElement; out: HTMLOutputElement }>();
  for (const spec of SLIDERS) {
    const row = el('div', { class: 'slider' });
    const id = `p-${spec.key}`;
    const head = el('div', { class: 'slider-head' });
    head.append(el('label', { for: id }, spec.label));
    const out = el('output', { for: id });
    head.append(out);
    const input = el('input', {
      id,
      type: 'range',
      min: String(spec.min),
      max: String(spec.max),
      step: String(spec.step),
    });
    input.addEventListener('input', () => (out.textContent = spec.format(Number(input.value))));
    input.addEventListener('change', () => cb.onOverride({ [spec.key]: Number(input.value) }));
    row.append(head, input);
    paramGroup.append(row);
    inputs.set(spec.key, { input, out });
  }

  const seedRow = el('div', { class: 'seed-row' });
  seedRow.append(el('label', { for: 'p-seed' }, 'Seed'));
  const seedInput = el('input', { id: 'p-seed', type: 'number', min: '0', max: '4294967295', step: '1' });
  seedInput.addEventListener('change', () => {
    const v = Math.floor(Number(seedInput.value));
    if (Number.isFinite(v)) cb.onOverride({ seed: v >>> 0 });
  });
  const nextSeed = el('button', { type: 'button', class: 'ghost', title: 'Next seed (+1)' }, '+1');
  nextSeed.addEventListener('click', () => cb.onOverride({ seed: (Number(seedInput.value) + 1) >>> 0 }));
  seedRow.append(seedInput, nextSeed);
  paramGroup.append(seedRow);

  const infRow = el('label', { class: 'check' });
  const infinite = el('input', { type: 'checkbox' });
  infinite.addEventListener('change', () => cb.onOverride({ infinite: infinite.checked }));
  infRow.append(infinite, document.createTextNode(' Infinite evolution'));
  paramGroup.append(infRow);

  const reset = el('button', { type: 'button', class: 'ghost wide' }, 'Reset to data-derived values');
  reset.addEventListener('click', () => cb.onResetOverrides());
  paramGroup.append(reset);
  root.append(paramGroup);

  // Actions
  const actions = el('section', { class: 'group actions' });
  const regen = el('button', { type: 'button', class: 'primary' }, 'Regenerate');
  regen.addEventListener('click', () => cb.onRegenerate());
  const pause = el('button', { type: 'button' }, 'Pause');
  pause.addEventListener('click', () => cb.onTogglePause());
  const png = el('button', { type: 'button' }, 'Download PNG');
  png.addEventListener('click', () => cb.onDownloadPNG());
  const svg = el('button', { type: 'button' }, 'Download SVG');
  svg.addEventListener('click', () => cb.onDownloadSVG());
  actions.append(regen, pause, png, svg);
  root.append(actions);

  root.append(el('p', { class: 'hint' }, 'Space: pause/resume · R: regenerate · H: toggle HUD'));

  return {
    setValues(config) {
      for (const spec of SLIDERS) {
        const entry = inputs.get(spec.key);
        if (!entry) continue;
        const v = config[spec.key];
        entry.input.value = String(v);
        entry.out.textContent = spec.format(v);
      }
      seedInput.value = String(config.seed);
      infinite.checked = config.infinite;
    },
    setRunning(running, finished) {
      pause.textContent = finished ? 'Finished' : running ? 'Pause' : 'Resume';
      pause.disabled = finished;
    },
    setStatus(text, tone = 'ok') {
      status.textContent = text;
      status.dataset.tone = tone;
    },
    setBusy(busy) {
      select.disabled = busy;
      regen.disabled = busy;
    },
  };
}

import type { DatasetInfo, EngineConfig } from '../types';

export interface HudHandle {
  update(info: DatasetInfo, config: EngineConfig): void;
  setFrame(frame: number, maxFrames: number, infinite: boolean): void;
  toggle(): void;
}

const pct = (v: number): string => `${v >= 0 ? '+' : ''}${(v * 100).toFixed(2)}%`;

export function createHud(root: HTMLElement): HudHandle {
  root.innerHTML = `
    <div class="hud-block">
      <div class="hud-title">Model</div>
      <div class="eq">σ = (1/N) Σ (Hᵢ − Lᵢ) / Oᵢ</div>
      <div class="eq">R = (C<sub>N−1</sub> − O<sub>0</sub>) / O<sub>0</sub></div>
      <div class="eq">V = mean(vol) / max(vol)</div>
      <div class="eq">θ(x,y) = noise(x·s, y·s, t) · 2π · τ</div>
    </div>
    <div class="hud-block">
      <div class="hud-title">Dataset</div>
      <dl class="hud-stats"></dl>
    </div>
    <div class="hud-frame"></div>`;
  const stats = root.querySelector<HTMLDListElement>('.hud-stats');
  const frameEl = root.querySelector<HTMLDivElement>('.hud-frame');
  if (!stats || !frameEl) throw new Error('HUD markup missing');

  return {
    update(info, config) {
      const m = info.metrics;
      const rows: [string, string][] = [
        ['source', `${info.label}${info.source === 'fallback' ? ' (offline fallback)' : ''}`],
        ['N', String(m.count)],
        ['σ', `${m.rawVolatility.toFixed(4)} → ${m.volatility.toFixed(3)}`],
        ['R', pct(m.netReturn)],
        ['V', m.volumeIntensity.toFixed(3)],
        ['s', config.noiseScale.toFixed(4)],
        ['τ', config.turbulence.toFixed(2)],
        ['hue', `${Math.round(config.baseHue) % 360}°`],
        ['particles', String(config.particleCount)],
        ['α', config.alpha.toFixed(3)],
        ['seed', String(config.seed)],
      ];
      stats.innerHTML = '';
      for (const [k, v] of rows) {
        const dt = document.createElement('dt');
        dt.textContent = k;
        const dd = document.createElement('dd');
        dd.textContent = v;
        stats.append(dt, dd);
      }
    },
    setFrame(frame, maxFrames, infinite) {
      frameEl.textContent = infinite
        ? `frame ${frame} · ∞ (SVG records first ${maxFrames})`
        : `frame ${frame} / ${maxFrames}`;
    },
    toggle() {
      root.classList.toggle('hidden');
    },
  };
}

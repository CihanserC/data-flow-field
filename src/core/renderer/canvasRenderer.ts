import type { EngineConfig, NormalizedMetrics, Particle } from '../../types';
import { FlowField, createParticles, stepParticles } from '../math/flowField';
import { SvgExporter } from './svgExporter';

export const BACKGROUND = '#0b0c10';

export interface RendererEvents {
  onFrame?: (frame: number) => void;
  onComplete?: () => void;
}

/**
 * Real-time particle trail renderer. Strokes are accumulated on the canvas (no clearing),
 * grouped by integer hue so each frame issues only a handful of stroke() calls.
 */
export class CanvasRenderer {
  private readonly ctx: CanvasRenderingContext2D;
  private config: EngineConfig | null = null;
  private field: FlowField | null = null;
  private particles: Particle[] = [];
  private rafId: number | null = null;
  private _frame = 0;
  private _running = false;
  readonly svg = new SvgExporter({ sampleEvery: 3 });

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly events: RendererEvents = {},
  ) {
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D context unavailable');
    this.ctx = ctx;
  }

  get frame(): number {
    return this._frame;
  }

  get running(): boolean {
    return this._running;
  }

  /** Builds a fresh simulation for the given config and clears the canvas. */
  load(config: EngineConfig, metrics: NormalizedMetrics): void {
    this.stop();
    this.config = config;
    this.field = new FlowField(config.seed, config.noiseScale, config.turbulence);
    this.particles = createParticles(config, metrics.steps);
    this.svg.begin(this.particles);
    this._frame = 0;

    const dpr = Math.min(2, globalThis.devicePixelRatio || 1);
    this.canvas.width = Math.round(config.width * dpr);
    this.canvas.height = Math.round(config.height * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.ctx.fillStyle = BACKGROUND;
    this.ctx.fillRect(0, 0, config.width, config.height);
    this.ctx.lineWidth = 0.6;
    this.ctx.lineCap = 'round';
  }

  start(): void {
    if (this._running || !this.config) return;
    if (!this.config.infinite && this._frame >= this.config.maxFrames) return;
    this._running = true;
    this.rafId = requestAnimationFrame(this.tick);
  }

  stop(): void {
    this._running = false;
    if (this.rafId !== null) cancelAnimationFrame(this.rafId);
    this.rafId = null;
  }

  toggle(): boolean {
    if (this._running) this.stop();
    else this.start();
    return this._running;
  }

  get finished(): boolean {
    return !!this.config && !this.config.infinite && this._frame >= this.config.maxFrames;
  }

  private readonly tick = (): void => {
    const config = this.config;
    if (!this._running || !config || !this.field) return;

    stepParticles(this.particles, this.field, config, this._frame);
    this._frame++;
    // SVG recording is capped at maxFrames even in infinite mode to bound file size.
    if (this._frame <= config.maxFrames) this.svg.record(this.particles);
    this.draw(config);
    this.events.onFrame?.(this._frame);

    if (!config.infinite && this._frame >= config.maxFrames) {
      this.stop();
      this.events.onComplete?.();
      return;
    }
    this.rafId = requestAnimationFrame(this.tick);
  };

  private draw(config: EngineConfig): void {
    const groups = new Map<number, Particle[]>();
    for (const p of this.particles) {
      if (p.wrapped) continue;
      const key = Math.round(p.hue);
      let g = groups.get(key);
      if (!g) groups.set(key, (g = []));
      g.push(p);
    }
    const ctx = this.ctx;
    for (const [hue, ps] of groups) {
      ctx.strokeStyle = `hsla(${hue},80%,60%,${config.alpha})`;
      ctx.beginPath();
      for (const p of ps) {
        ctx.moveTo(p.prev.x, p.prev.y);
        ctx.lineTo(p.pos.x, p.pos.y);
      }
      ctx.stroke();
    }
  }

  exportSVG(): string {
    if (!this.config) return '';
    return this.svg.toSVGString(this.config);
  }
}

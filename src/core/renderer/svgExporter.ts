import type { EngineConfig, Particle } from '../../types';

export interface SvgExportOptions {
  /** Decimal places kept for coordinates (default 2). */
  precision?: number;
  /** Record one point every N calls to `record` (default 3) to keep files small. */
  sampleEvery?: number;
  /** Optional background fill; omit for plotter-friendly transparent output. */
  background?: string;
  strokeWidth?: number;
}

interface Track {
  hue: number;
  /** Each segment is a flat [x0, y0, x1, y1, ...] list. */
  segments: number[][];
}

/** Formats a coordinate with fixed max precision, no trailing zeros, no "-0". */
export function fmt(v: number, precision = 2): string {
  const f = 10 ** precision;
  const r = Math.round(v * f) / f;
  return (r === 0 ? 0 : r).toString();
}

/**
 * Accumulates particle trajectories and serializes them to a standalone SVG.
 * DOM-free, so it runs in tests and workers.
 */
export class SvgExporter {
  private tracks: Track[] = [];
  private calls = 0;
  private readonly precision: number;
  private readonly sampleEvery: number;

  constructor(private readonly options: SvgExportOptions = {}) {
    this.precision = options.precision ?? 2;
    this.sampleEvery = Math.max(1, Math.floor(options.sampleEvery ?? 3));
  }

  /** Starts fresh tracks at the particles' current positions. */
  begin(particles: readonly Particle[]): void {
    this.calls = 0;
    this.tracks = particles.map((p) => ({ hue: p.hue, segments: [[p.pos.x, p.pos.y]] }));
  }

  /** Records the particles' new positions after a simulation step. */
  record(particles: readonly Particle[]): void {
    this.calls++;
    const sample = this.calls % this.sampleEvery === 0;
    for (const p of particles) {
      const track = this.tracks[p.id];
      if (!track) continue;
      if (p.wrapped) {
        // Wrapped across an edge: break the stroke and start a new segment.
        track.segments.push([p.pos.x, p.pos.y]);
      } else if (sample) {
        track.segments[track.segments.length - 1].push(p.pos.x, p.pos.y);
      }
    }
  }

  /** Total number of stored points (useful for size estimates). */
  get pointCount(): number {
    let n = 0;
    for (const t of this.tracks) for (const s of t.segments) n += s.length / 2;
    return n;
  }

  pathData(segment: readonly number[]): string {
    const pr = this.precision;
    let d = `M${fmt(segment[0], pr)} ${fmt(segment[1], pr)}L`;
    const parts: string[] = [];
    for (let i = 2; i < segment.length; i += 2) {
      parts.push(`${fmt(segment[i], pr)} ${fmt(segment[i + 1], pr)}`);
    }
    d += parts.join(' ');
    return d;
  }

  toSVGString(config: Pick<EngineConfig, 'width' | 'height' | 'alpha'>): string {
    const { width, height } = config;
    const opacity = fmt(Math.min(1, config.alpha * 4), 3);
    const strokeWidth = fmt(this.options.strokeWidth ?? 0.6, 2);
    const lines: string[] = [
      '<?xml version="1.0" encoding="UTF-8"?>',
      `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">`,
    ];
    if (this.options.background) {
      lines.push(`<rect width="100%" height="100%" fill="${this.options.background}"/>`);
    }
    lines.push(
      `<g fill="none" stroke-width="${strokeWidth}" stroke-opacity="${opacity}" stroke-linecap="round" stroke-linejoin="round">`,
    );
    for (const track of this.tracks) {
      const ds: string[] = [];
      for (const seg of track.segments) {
        if (seg.length >= 4) ds.push(this.pathData(seg));
      }
      if (ds.length === 0) continue;
      lines.push(`<path stroke="hsl(${fmt(track.hue, 1)},80%,60%)" d="${ds.join('')}"/>`);
    }
    lines.push('</g>', '</svg>');
    return lines.join('\n');
  }
}

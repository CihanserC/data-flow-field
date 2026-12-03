# Data Flow Field

A browser-based generative art engine with no backend. It turns real time-series data (BTC/USDT daily candles or daily weather) into **deterministic** Perlin-noise flow fields. It draws live on an HTML5 Canvas and exports plotter-ready **SVG**.

[![Flow field rendered from the synthetic Bull Run scenario](docs/screenshot.jpg)](https://cihanserc.github.io/data-flow-field/)

<sub>Synthetic Bull Run · seed 1 · noise scale 0.0079 · turbulence 3.40 · 2526 particles · 2000 frames. Click the image to open the live demo.</sub>

> Same data + same parameters → the same image, every time. No `Math.random()`: all randomness comes from a seeded Mulberry32 PRNG.

## Quick start

```bash
npm install
npm run dev      # start the dev server
npm test         # Vitest: determinism + normalization tests
npm run build    # strict type-check + production build into dist/
```

**Live demo:** https://cihanserc.github.io/data-flow-field/

### Deploying to GitHub Pages

Every push to `main` runs [.github/workflows/deploy.yml](.github/workflows/deploy.yml): it installs dependencies, runs the tests, builds, and publishes `dist/` to GitHub Pages. You can also start it by hand from the Actions tab (**Run workflow**). The build uses a relative `base` ([vite.config.ts](vite.config.ts)), so it works under the `/data-flow-field/` sub-path.

## Mathematical model

A raw series of $N$ time steps is reduced to `NormalizedMetrics` ([src/core/data/normalizer.ts](src/core/data/normalizer.ts)):

| Metric | Formula | Drives |
|---|---|---|
| Volatility σ | $\frac{1}{N}\sum \frac{H_i - L_i}{O_i}$, scaled by a 10 % reference and clamped to [0, 1] | `noiseScale` 0.0015–0.008 (spatial frequency), `turbulence` 1–4 (angle multiplier) |
| Net return R | $\frac{C_{N-1} - O_0}{O_0}$ | base hue: positive → 150–190, negative → 330–15 (wraps through 360); also feeds the seed |
| Volume V | mean(volume) / max(volume) | `particleCount` 500–4000, stroke `alpha` 0.03–0.15 |
| Step momentum mᵢ | $(C_i - O_i)/O_i$ for record *i* | particle *k* takes speed ×[0.5, 1.5] and hue shift ±20° from record *k mod N* |

The field angle is $\theta(x, y, t) = \text{noise}_{01}(x\cdot s,\ y\cdot s,\ t) \cdot 2\pi \cdot \tau$, where *t* advances slowly with each frame so the field evolves over time.

**Weather data** uses the same mapping: the daily temperature range stands in for σ, the drift in mean temperature for R, and wind (70 %) plus precipitation (30 %) for V.

## Architecture

```
src/
├── types/               shared interfaces (EngineConfig, Particle, NormalizedMetrics…)
├── core/                pure logic — no DOM, unit-tested
│   ├── math/            prng.ts (Mulberry32), perlin.ts (seeded noise), flowField.ts (mapping + simulation)
│   ├── data/            normalizer.ts, synthetic.ts (Bull / Crash / Sideways), apiClient.ts
│   └── renderer/        canvasRenderer.ts (rAF loop), svgExporter.ts (DOM-free SVG serializer)
└── ui/                  controls.ts (panel), hud.ts (formula + dataset overlay)
```

- `stepParticles()` is a pure function, so tests can run the full simulation headless and compare SVG output byte for byte.
- When a particle crosses an edge it wraps to the other side. The stroke breaks there (a new SVG `M` segment) instead of drawing a line across the canvas.
- The SVG keeps one point every 3 frames, rounded to 2 decimals, to keep files small. In infinite mode it only records up to `maxFrames`.
- The canvas always uses a fixed 1200×800 logical size, so the output does not depend on the window size.

## Data sources

- **Synthetic**: a deterministic geometric random walk (seed 42) for the Bull, Crash and Sideways scenarios.
- **Live BTC/USDT**: `https://api.binance.com/api/v3/klines?symbol=BTCUSDT&interval=1d&limit=90`
- **Live weather**: Open-Meteo, the last 90 days for Istanbul.

If a live request fails (offline, rate-limited, timeout after 5 s), the app quietly switches to deterministic synthetic data and says so in the status line.

## Controls

The sliders for noise scale, turbulence, particles and max frames, plus the seed and infinite-mode toggles, override the values derived from the data. **Reset to data-derived values** clears those overrides. Buttons: Regenerate, Pause/Resume, Download PNG, Download SVG.
Keyboard: `Space` pauses or resumes, `R` regenerates, `H` shows or hides the HUD.

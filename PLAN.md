# Project Plan: Deterministic Data-Driven Generative Art Engine

## 1. Objective & Core Principles
Build a zero-backend, browser-based generative art engine that transforms real-world time-series data (financial OHLCV and weather metrics) into deterministic Perlin/Simplex Noise flow fields.
- **Determinism:** Given the same dataset and parameters, the engine must always produce the exact same visual output (seeded PRNG, no `Math.random()`).
- **Dual Output:** Real-time 60 FPS rendering on HTML5 Canvas AND downloadable clean vector `.svg` files for pen plotters.
- **Separation of Concerns:** Pure mathematical/data logic must be strictly decoupled from Canvas/DOM rendering so it can be unit-tested.

## 2. Tech Stack
- **Language:** TypeScript (`strict: true`)
- **Build Tool:** Vite
- **Rendering:** Native HTML5 Canvas 2D API + Custom SVG Path Serializer
- **Styling:** Minimalist dark-mode CSS (CSS Variables, no heavy UI frameworks)
- **Testing:** Vitest (for math determinism, data normalization, and SVG output validation)

## 3. Directory Structure
```text
├── index.html
├── package.json
├── tsconfig.json
├── PLAN.md
├── src/
│   ├── main.ts                  # App entry point & UI bindings
│   ├── style.css                # Minimalist control panel & canvas layout
│   ├── types/
│   │   └── index.ts             # Data models, EngineConfig, Particle, Vector2D
│   ├── core/
│   │   ├── math/
│   │   │   ├── prng.ts          # Seeded Mulberry32 PRNG
│   │   │   ├── perlin.ts        # 2D/3D Seeded Perlin Noise implementation
│   │   │   └── flowField.ts     # Vector field grid calculation from market/weather stats
│   │   ├── data/
│   │   │   ├── normalizer.ts    # Converts raw OHLCV/Weather arrays into normalized [0, 1] metrics
│   │   │   ├── synthetic.ts     # Deterministic market scenarios (Bull, Crash, Sideways)
│   │   │   └── apiClient.ts     # Binance Public API (klines) & Open-Meteo fetcher with fallback
│   │   └── renderer/
│   │       ├── canvasRenderer.ts # High-FPS particle trail renderer
│   │       └── svgExporter.ts    # Accumulates particle paths & exports valid SVG string
│   └── ui/
│       ├── controls.ts          # Parameter sliders, scenario/symbol selectors, export buttons
│       └── hud.ts               # Displays underlying math equations & dataset summary overlay
└── tests/
    ├── determinism.test.ts      # Verifies identical output for identical seeds/data
    └── normalizer.test.ts       # Verifies edge cases (zero volatility, missing data)
```

## 4. Data-to-Math Mapping Specification
Raw input series ($N$ time steps) is normalized into `NormalizedMetrics`:
1. **Volatility ($\sigma$):** $\frac{1}{N}\sum \frac{\text{High}_i - \text{Low}_i}{\text{Open}_i} \rightarrow$ Maps to `noiseScale` (spatial frequency) and `turbulence` (angle multiplier).
2. **Net Return ($R$):** $\frac{\text{Close}_{N-1} - \text{Open}_0}{\text{Open}_0} \rightarrow$ Maps to base HSL Hue (Positive: `150–190` cyan/gold; Negative: `330–15` crimson/violet) and PRNG seed.
3. **Volume Intensity ($V$):** Normalized mean volume $\rightarrow$ Maps to `particleCount` (500 to 4000) and stroke opacity (`alpha`).
4. **Step Momentum ($m_i$):** Each particle inherits local velocity and hue shift from its assigned time-step record $i \pmod N$.

## 5. Implementation Phases

### Phase 1: Project Setup & Pure Math/Data Core
- Initialize Vite + TypeScript + Vitest.
- Implement `prng.ts` (Mulberry32) and `perlin.ts` (2D Perlin noise using the seeded PRNG).
- Implement `normalizer.ts` and `synthetic.ts` with strong TypeScript interfaces.
- Write unit tests in `tests/` ensuring 100% deterministic noise values and normalized metrics.

### Phase 2: Flow Field Simulation & Canvas Renderer
- Implement `flowField.ts` to compute angle vectors $\theta(x, y) = \text{noise}(x \cdot s, y \cdot s) \cdot 2\pi \cdot \text{turbulence}$.
- Implement `canvasRenderer.ts` with `requestAnimationFrame` loop, boundary wrapping, and smooth trail accumulation.
- Ensure simulation stops cleanly after `maxFrames` or allows infinite evolution mode.

### Phase 3: SVG Vector Exporter & Interactive UI
- Implement `svgExporter.ts` to record particle trajectories as optimized `<path>` elements (rounding coordinates to 2 decimal places to keep SVG file size small).
- Build `controls.ts` and `hud.ts`:
  - Data source switcher (Synthetic Scenarios vs. Live BTC/USDT from Binance API).
  - Live override sliders (Noise Scale, Turbulence, Particle Count, Seed).
  - Buttons: `Regenerate`, `Pause/Resume`, `Download PNG`, `Download SVG`.

### Phase 4: Live API Integration & Polish
- Connect `apiClient.ts` to Binance Public API (`https://api.binance.com/api/v3/klines?symbol=BTCUSDT&interval=1d&limit=90`) with automatic graceful fallback to synthetic data if offline or rate-limited.
- Write a clean `README.md` explaining the mathematical model, architecture, and local setup.

## 6. Verification Checklist (For Agent Execution)
- [ ] `npm run build` compiles with zero TypeScript errors.
- [ ] `npm test` passes all determinism and normalization tests.
- [ ] Exported `.svg` file opens cleanly in browsers and vector editors without broken paths.
- [ ] No `Math.random()` calls exist anywhere in `src/`.
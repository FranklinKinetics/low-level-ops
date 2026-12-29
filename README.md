# LOW-LEVEL OPS

Solo, client-side browser trainer for practicing low-level visual navigation workflows (`500' AGL`, `240 kts GS`, 2 consecutive `3:00` legs) under cognitive load, unexpected interruptions, and time compression.

## Key Features

- **2 Continuous Low-Level Legs (`1.0×` / `1.5×`)**: `HACK` → `HAA` → `5T` → continuous `HAAL` → `GS Check` → `Ops Check` → `TP Brief (Big → Med → Small)` → `Next Leg Prep`. Skipping Leg 1 Next Leg Prep triggers a `15s` Kneeboard lock and `+22°` heading error entering Leg 2.
- **Realistic 500' AGL Visual / MSL Mode (Default)**: No digital AGL readout in the cockpit. Pilots fly Baro MSL over undulating prairie terrain and judge `500' AGL` visually using:
  - **Cattle pastures**: dots high (`>590'`), cow bodies only on target (`425'–590'`), 4 visible legs + shadows low (`<425'`).
  - **Farmhouses & barns**: solid walls high, simple windows resolving on target, multi-pane framed windows + X-brace barn doors low.
  - **Road vehicles & ground rush**: specks high, clear vehicle silhouettes on target, glass windshields/headlights & faster prairie ground rush low.
  - Toggleable **RadAlt Aid** mode available on Pre-Flight and in the cockpit header.
- **Chaos Engine & Triage Scoring**: Crawl (Clean Leg), Walk (Single Curveball), and Run (Overload Mode) with 126.7 MHz Factor/Non-Factor radio calls (Web Audio bandpass static + Web Speech Synthesis), visual denial (glare/haze), pop-up obstacles, wind shifts, and yellow systems trends.
- **Ergonomic Heads-Down Penalty**: Opening the Kneeboard (`K`) or Systems Panel (`Y`) blurs/dims the windscreen by 75% and doubles HAAL drift.
- **Hybrid Input**: Full Silent Mode (clicks & hotkeys) plus optional Voice PTT (`Hold Space` via browser SpeechRecognition).
- **Post-Run Debrief**: Aviation priority scoring (`Aviate > Navigate > Communicate > Housekeeping`), SVG Leg Timeline Gantt Chart with ideal windows, disruption markers, HAAL excursion bands, an **Actual AGL Altitude Profile** curve, and timestamped coaching callouts.

## Cockpit Hotkeys

| Key | Action |
|---|---|
| `W` / `S` or `↑` / `↓` | Pitch / Altitude `±25'` (Baro MSL in Visual mode) |
| `A` / `D` or `←` / `→` | Heading `±5°` |
| `Q` / `E` | Throttle / IAS `±5 kt` |
| `1`–`8` | Workflow gates (`HACK` through `NEXT LEG`) |
| `K` / `Y` / `Esc` | Kneeboard / Systems Panel / Eyes Up |
| `P` | Pause / Resume |
| `Hold Space` | Push-to-Talk (when in Voice Mode) |

## Local Development

```bash
npm install
npm run dev
```

Run tests and production build:

```bash
npx vitest run
npm run build
```

## Deployment

Pushing to `main` triggers `.github/workflows/deploy.yml` to build and publish `dist/` to GitHub Pages.

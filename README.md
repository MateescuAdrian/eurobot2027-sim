# CAMELOT 2027 — Eurobot Junior 3D Simulator (`v9.1`)

A lightweight, real-physics 3D simulator for **Eurobot Junior 2027 ("The Legend of Camelot")**, built with **Three.js** and **Rapier3D** (WASM) around a real robot build — including an interactive 3D Robot Analyzer, a zero-cheat optimal run script, autonomous fair CPU opponents, online multiplayer lobbies, and official 2027 playmat geometry.

**Live Demo:** https://mateescuadrian.github.io/eurobot2027-sim/

---

## Features

- **Real 6-DOF Physics (`Rapier3D`)** — 30 corrugated-cardboard stones (`320 × 110 × 110 mm`, ArUco #13), 2 physical Golden Grails, 20 foam cannonballs, and 4 autonomous PAMIs (2 Blue + 2 Yellow launching at `85 s` / `15 s` remaining).
- **3D Robot Analyzer (`Analyze` Tab)** — 6 clickable 3D-projected callout pins (`Servo`, `4× Cups`, `608 + Fork`, `µDelta Lift`, `Mecanum`, `Electronics`) with live engineering datasheets, smooth subsystem camera focus, servo preset switching, and live **Lift (Z)**, **Plaque Flip**, **Explode Sandwich**, and **Vacuum** tests.
- **Zero-Cheat Optimal Run (`Perfect` Tab)** — Pre-made shortest-path script that drives through the **exact same player physics limits** (zero snaps, zero teleports):
  1. Gathers **Gate #1** (`1.25, -0.60`, 3 flat stones → `+8 pts`)
  2. Gathers **Gate #2** (`1.25, +0.60`, 3 flat stones → `+8 pts`)
  3. Builds **all 4 upright Towers** (`+6 pts` each → `+24 pts`)
  4. Lifts & elevates the **Blue Golden Grail** to `315 mm` (`+20 pts`)
  5. Auto-launches **2× Blue PAMIs** at `85 s` (`+10 pts`) and holds inside the **Blue Throne Room** (`+10 pts`)
  - Includes `1× Real`, `2× Fast`, and `4× Turbo` fixed-substep playback plus live zero-cheat verification telemetry.
- **Realistic Height & Floor Limits** — Physical **µDelta 1st gen** travel (`0–322 mm` stroke, `LIFT_BASE_Y = 76 mm`), visible red top/bottom limit-switch collars, a dashed **`350 mm`** Eurobot Junior starting-height reference frame in the Analyzer, and flip-angle-aware plaque clearance so rotating `154 mm` plaque to `90°` never clips the table.
- **Fair Own-Half CPU AI** — Easy / Medium / Pro holonomic opponents locked to their own half of the arena (never cross to sabotage).
- **Online Lobbies (`Lobbies` Tab)** — PeerJS WebRTC public rooms (`#PUB1–#PUB3`) and private invite codes with host-authoritative synced clock, stones, Grails, PAMIs, scores, and skins.
- **5 Robot Skins (`Garage` Tab)** — Real Workshop, Camelot Royal, Carbon Crimson, Arctic White, and Emerald Forge.
- **Arcade Mode** — Respawning coins, radial-blast bombs, moving hazard barriers, and turbo boost pads.
- **Web Audio SFX** — Drive hum, vacuum pump, servo zip, seal pop, score chimes, countdown beeps, and buzzer.

---

## Real Hardware Specifications (Default Preset)

| Subsystem | Exact Part / Spec |
| :--- | :--- |
| **Flip Servo** | **Miuzei Digital Servo Motor 15 kg·cm, 180°** (`8.5 kg·cm` working, `0.13 s/60°`, `4.8–7.4 V`, PWM `0.5–2.5 ms`, `320 mm` cable, copper-to-metal `25T` gears, `40.7 × 20.0 × 40.5 mm`, `58 g`, `10.00 mm` bracket Y-offset) |
| **Suction Cups** | **4× JXD VASB30** `Ø30 mm` 1.5-fold bellows silicone cups, **`80 × 52 mm` C-to-C** (`110 × 82 mm` outer footprint) |
| **Vacuum Pump** | **370 Micro Diaphragm Vacuum Pump** (`3.7 / 6 / 12 V` negative pressure) |
| **Coaxial Mount** | Split-Sandwich dual **`608-2RS`** (`52 mm` C-to-C) + **`Fork_Coupling_Dog_Clutch`** (`Ø26 × 22 mm`, M3 T-pin, `25T` red aluminum horn) |
| **Vertical Lift** | **eMotion Tech µDelta 1st Gen** (NEMA 17 stepper, 20T GT2 pulley & belt, 2× `Ø8 mm` chrome rods, `uDelta_eM4_M5_Holder.stl`) |
| **Drivetrain** | 4× yellow TT geared motors + `Ø60 mm` 9-roller Mecanum wheels (45° X-pattern) on notched clear acrylic deck |
| **Electronics** | **ESP32-S3** DevKit, **DRV8833** dual H-bridge driver(s), 2.4" red-PCB TFT LCD (with rear SD cage), **2× 18650** Li-Ion pack (2S), red E-Stop mushroom button, purple contactless start flap |

Additional selectable servo presets: `MG996R`, `DS3218 20kg`, `TowerPro MG92B`, `Adeept AD002`, and `Generic 6 kg·cm`.

---

## Controls (AZERTY Default)

| Action | AZERTY | QWERTY |
| :--- | :--- | :--- |
| **Drive / Strafe** | `Z` `Q` `S` `D` | `W` `A` `S` `D` |
| **Rotate** | `A` / `E` | `Q` / `E` |
| **µDelta Lift (Z)** | `R` / `F` | `R` / `F` |
| **Plaque Flip** | `T` / `G` | `T` / `G` |
| **Vacuum ON / OFF** | `Space` | `Space` |
| **Pause / Menu** | `Esc` | `Esc` |

Switch between AZERTY and QWERTY anytime inside the in-game **TUNING** drawer.

---

## Eurobot Junior 2027 Scoring

| Action | Points |
| :--- | :---: |
| Stone in Rampart | `+1` |
| Upright Tower (flipped `90°`) | `+5` bonus (`+6` total with stone) |
| 3-Stone Flat Wall | `+5` bonus (`+8` total with 3 stones) |
| Gate / Door (`2` upright pillars + `1` lintel) | `+20` bonus + `2` Towers (`+6` ea) + lintel (`+1`) = **`+33` total** |
| Golden Grail in Courtyard | `+5` |
| Golden Grail Elevated (`> 125 mm`) | `+20` (`+5` safe + `+15` elevated) |
| Each PAMI in Enemy Moat (launches at `85 s`) | `+5` (`+10` for 2) |
| Return to Throne Room | `+10` |

---

## Local Development

```bash
git clone https://github.com/MateescuAdrian/eurobot2027-sim.git
cd eurobot2027-sim
npm install
npm run dev      # http://127.0.0.1:5173/
npm run build    # outputs production bundle to dist/
```

Deploy to GitHub Pages:

```bash
npm run build && npx gh-pages -d dist
```

---

## Project Structure

```text
eurobot2027-sim/
├── index.html                  # UI, Home Screen tabs, 3D Analyzer, Perfect Run & Tuning drawer
├── vite.config.js              # Relative base './' for GitHub Pages subpath hosting
├── public/assets/
│   ├── playmat_2027.jpg        # Official Eurobot 2027 playmat texture (2400×1600)
│   └── uDelta_eM4_M5_Holder.stl# Custom µDelta carriage adapter CAD mesh
├── src/
│   ├── main.js                 # Three.js scene, Rapier3D physics, scoring, Analyzer & Perfect Run loop
│   ├── robotBuilder.js         # Realistic 3D robot, VASB30 bellows cups, skins & PAMI builder
│   ├── perfectRun.js           # Zero-cheat optimal run script (2 Gates + 4 Towers + Grail + Throne)
│   ├── cpuAI.js                # Own-half-locked autonomous CPU opponent (Easy / Medium / Pro)
│   ├── multiplayer.js          # PeerJS WebRTC lobbies & host-authoritative sync
│   └── sfx.js                  # Procedural Web Audio synthesizer
└── backups/
    ├── VERSIONS.md             # Version changelog (v1.0 → v9.1)
    └── v*/                     # Full source snapshots of every version
```

# Eurobot Junior 2027 Simulation — Version Snapshots & Backups

Every major version of `eurobot2027-sim` is backed up under `backups/`.

## Snapshots

| Version | Folder | Date | Highlights |
| :--- | :--- | :--- | :--- |
| **v1.0** | `backups/v1.0_initial_rapier3d/` | 2026-12-23 | Initial Three.js PBR + Rapier3D 6-DOF WASM physics, official `eurobot.org` 2027 Camelot playmat, 30 ArUco #13 boxes, real `uDelta_eM4_M5_Holder.stl`, AZERTY controls. |
| **v2.0** | `backups/v2.0_camelot_game_realism/` | 2026-12-23 | Full Game Main Menu (Blue/Yellow team, 100s Official Match / Free Practice), 100s countdown timer + Attack Phase + Pause (`Esc`) + End-of-Match Scorecard, Official Camelot Score & persistent High Score, Competition Hall floor & table legs, bump-mapped cardboard boxes, live-rendering physical TFT LCD on robot, vacuum pump + dynamic silicone air hose, 3D target reticle, Chase Cam, and synthesized Web Audio SFX. |
| **v3.0** | `backups/v3.0_arcade_multiplayer/` | 2026-12-23 | Fixed smooth plaque/chassis collisions + CCD stones, clean 0-start score counter with floating popups, full Arcade Mode (spinning coins, ticking blast bombs, moving striped patrol barriers, turbo boost pads), upgraded realistic robot (beveled acrylic edges, 10-roller Mecanum hubs, gold ESP32 pin headers, LM8UU linear bearings), full Web Audio SFX suite, PeerJS WebRTC Multiplayer Parties (Create/Join Room Code + `?party=XXXX` invite links), and GitHub Pages deployment. |
| **v4.0** | `backups/v4.0_pami_skins_synced_multiplayer/` | 2026-12-23 | Host-authoritative synced Multiplayer (synced 100s timer, all 30 stones/enemy structures, both Grails, 4 PAMIs, scores & skins over reliable WebRTC), 4 autonomous PAMIs (2 per team launching at 85s into opposing moats for +5 pts each + test launch button), physical 6-DOF Grails with suction pickup & rulebook elevation scoring (+5 safe / +15 elevated), zero floor-phasing (0.5m thick floor + exact oriented min-Y clamp), ultra-realistic 9-roller tapered barrel Mecanum wheels, 5 Robot Skins (Garage), and AAA tabbed Title Screen. |
| **v4.1** | `backups/v4.1_camera_physics_fix/` | 2026-12-23 | Fixed `scene.add().position` camera-under-world bug and stabilized Rapier3D chassis/plaque collisions with +4mm lift stop clearance. |
| **v5.0** | `backups/v5.0_aaa_cpu_lobbies/` | 2026-12-23 | Full-screen 100vw AAA Game Home Screen (left-docked menu over live orbiting robot + floating arena motes, collapsible `⚙️ Tuning` drawer), 1v1 Autonomous CPU AI Opponents (Easy / Medium / Pro) that grab stones and build Towers, Public Online Lobbies (`#PUB1`–`#PUB3`) + Private Party codes, `3... 2... 1... GO!` countdown, and Victory/Defeat scorecard. |
| **v6.0** | `backups/v6.0_smart_cpu_realistic_bot_clean_ui/` | 2026-12-23 | Anti-slop industrial pit-wall UI (zero emoji prefixes, zero neon gradients, sharp tactile mechanical buttons), upgraded 2-stage holonomic CPU AI that actually aligns, seals, lifts, stands upright Towers, and returns to Throne Room in endgame, and photo-faithful robot hardware (notched laser-cut acrylic deck, 10-wire DuPont harness, white CE sticker on NEMA 17, STOP decal on E-Stop, 2.4" TFT pin header, silver 18650 spring contacts). |
| **v6.1** | `backups/v6.1_no_block_drift/` | 2026-12-23 | Fixed resting stone/Grail micro-drift ("wind") by spawning bodies asleep with 4 mm floor-clamp deadband. |
| **v6.2** | `backups/v6.2_fair_pro_cpu/` | 2026-12-24 | Strictly locked CPU AI to its own half + neutral center quarries (never crosses to player's side to sabotage), added player-avoidance steering, full build plan (4 upright Towers + 3-stone Walls + Grail elevation onto Tower #0 on Medium/Pro + Throne Room endgame return). |

## How to Restore Any Version

```bash
cd /home/adrian/CAD/eurobot2027-sim
cp backups/v1.0_initial_rapier3d/index.html ./
cp backups/v1.0_initial_rapier3d/src/main.js ./src/
```

## v7.0_robot_analyzer_3d
- Added interactive 3D Robot Analyzer tab (`Analyze`) with 6 clickable 3D-projected callout pins, smooth subsystem camera focus, live datasheet telemetry (exact servo specs: stall/working torque, voltage, current, spline, dimensions, 10.25 mm Y-offset, 4-cup vacuum force & ground clearance, 608-2RS/dog-clutch, uDelta NEMA 17 + custom STL holder, Mecanum kinematics, electronics deck), and live 3D test sliders (Lift Z, Plaque Flip, Explode Sandwich, Vacuum).
- Upgraded photo-faithful 3D robot visuals: INR 18650 3.7V battery wraps, purple contactless card flap, rear metallic SD card cage on 2.4" TFT LCD, and dynamic servo label decal.

## v7.1_exact_hardware_specs
- Locked in user's exact real hardware specs as default everywhere (Analyze tab + Tuning drawer + 3D model): Miuzei Digital Servo 15kg 180° (0.13s/60°, 4.8-7.4V, PWM 0.5-2.5ms, copper-to-metal gears, 320mm cable, 25T), JXD VASB30 1.5-fold bellows silicone suction cups (modeled with real bellow profile), 370 micro diaphragm vacuum pump (3.7/6/12V), ESP32-S3, DRV8833 motor drivers, and 2x 18650 Li-Ion pack.

## v7.2_realistic_height_limits
- Added realistic physical & Eurobot Junior 2027 height limits: LIFT_BASE_Y=76 mm, LIFT_RAIL_MAX_MM=322 mm (top/bottom mechanical hard-stop collars visible in red on the chrome rods), EUROBOT_START_MAX_MM=350 mm dashed reference frame in the Analyze tab.
- Added flip-angle-aware plaque floor clearance () so flipping the 154 mm plaque to 90° auto-raises Z and never clips the table in either gameplay or the Analyze tab.
- Added live Height Limit badge in the telemetry HUD & carriage top / floor clearance rows in the Analyze tab.

## v8.0_zero_cheat_perfect_run
- Added dedicated Perfect Run tab (`Perfect`) with a strictly zero-cheat autonomous controller (`src/perfectRun.js`).
- Zero snaps/teleports: outputs only human-equivalent drive/lift/flip/vacuum commands fed through the exact same player speed (0.54 m/s), acceleration, uDelta rail limits (0-322 mm), flip speed (140 deg/s), real VASB30 4-cup vacuum seal check, and real gravity release.
- Includes 1x/2x/4x fixed-substep playback, live mission plan checklist, and live zero-cheat verification telemetry.

## v8.1_safe_pathing
- Fixed Perfect Run knocking down its own built towers/walls with 3 pure no-cheat robotics path-planning upgrades in src/perfectRun.js:
  1. Keep-out repulsion bubble around all completed towers & walls so it routes cleanly around them.
  2. Courtyard staging point (stageCarry) before final straight slide-in onto build pads.
  3. Backs straight clear (retreatBack) BEFORE unflipping the 154 mm plaque (retreatUnflip), and moved Wall #1 to clear side wall (1.25, -0.60).

## v8.2_gentle_settle
- Waits for robot velocity < 0.025 m/s, angular vel < 0.05 rad/s, and flipDeg >= 89.0 before releasing upright tower stones so zero residual drift tips tall towers over.

## v8.3_bulletproof_pathing
- Zeroed release velocity when robot speed <= 0.04 m/s in src/main.js releaseCarried() so standing towers never receive micro-drift impulse.
- Added wide-spacing build order (t0 -> t3 -> t2 -> t1 -> side wall), 0.42 m keep-out repulsion bubble, open courtyard lane routing (courtyardLane -> stageCarry -> carry), 0.30s dead-stop settlePause after release, and gentle straight-back retreat.

## v8.4_optimal_script_compact_cups
- Tightened 4x JXD VASB30 suction cup spacing from 112x76 mm C-to-C to 80x52 mm C-to-C (outer 110x82 mm) so all 4 Ø30mm bellows cups seal cleanly on a 110 mm stone face.
- Replaced dynamic greedy search with pre-made shortest-path OPTIMAL_RUN_SCRIPT in src/perfectRun.js pairing closest quarry -> rampart pads with zero crossings (Towers #1-#4 -> 3-stone Side Wall -> PAMIs @ 85s -> Throne Return), still 100 0.000000e+00ro-cheat player physics.

## v8.5_verified_script
- Fixed inverted Z approach signs in OPTIMAL_RUN_SCRIPT (top wall z=-0.925 now approached from inside table z=+1, bottom wall z=+0.925 approached from z=-1) and mathematically verified every waypoint is inside table bounds with exact plaque aim dot=1.00.

## v8.6_verified_zero_collision
- Reoriented s1/s2/w1-w3 placeFrom vectors into open courtyard (pf=[0,1] / [0,-1]) and moved wall picks to quarry (0.25, -0.925). Node verifier passed ALL WAYPOINTS VERIFIED OK (zero OOB, zero collisions, aimDot=1.00 on all 7 steps).

## v9.0_gather_towers_grail
- New optimal sequence requested by user: 1) GATHER 3 stones flat into Side Wall (1.25, -0.60, +8 pts) -> 2) BUILD 3 upright Towers (+6 each) -> 3) LIFT Blue Golden Grail (+20 pts elevated > 125 mm) -> 4) Hold inside Blue Throne Room (+10 pts).
- Added Grail vacuum seal support in stepPerfectTick() and anti-stuck 6.5s failsafe + relaxed release threshold so the robot never freezes mid-air.

## v9.1_max_points_80
- Upgraded Perfect Run script to maximize real rulebook score up to 80 PTS: 2 full 3-stone Side Walls/Gates (+8 each), ALL 4 upright Towers (+6 each), elevated Blue Golden Grail (+20), 2x PAMIs (+10), and Throne Return (+10).
- Tightened cycle transitions and only switches to Grail in final 13s if stone tasks remain so zero time is wasted sitting idle.
- All 11 waypoints verified OOB-free and collision-free (aimDot=1.00).

## v9.2_flush_precision_stacks
- Tightened align & carry placement precision from 22 mm / 0.08 rad to 10 mm / 0.035 rad (tight=true) so stacked 3-stone walls line up flush without overhanging.
- Lowered wall release heights to exact 22/132/242 mm (6 mm drop) and required settled speed < 0.025 m/s before releasing.

## v9.3_balls_fix_deadcenter
- Fixed root cause of scattered bottom wall w2a-w2c: (1.25, +0.60) sat directly on top of the 10 blue foam balls (z=0.62..0.67). Moved Gate #2 to clear spot (1.18, +0.34).
- Fixed w1c overhang: lowerPlace now actively corrects X/Z/yaw with tight=true while lowering and waits for d.arrived && settled before releasing.

## v9.4_no_balls
- Disabled spawning of the 20 foam cannonballs temporarily per user request (_spawnBalls = false).
- Restored Gate #2 target to official scoring zone (1.25, +0.60) so both 3-stone walls cleanly score +8 pts each.

## v9.5_safe_corridors
- Replaced flaky radial repulsion with explicit pre-routed open-corridor waypoints (toQuarry / toTarget) and reordered outer corner towers before inner center towers.
- Verified every transit segment in Node: zero hits across the entire match.

## v10.0_official_gates
- Added official Eurobot 2027 Gate / Door scoring (+20 bonus!) in evaluateTeamScore(): 2 vertical pillar stones + 1 horizontal lintel stone (y >= 0.30 m) inside a rectangular wall zone.
- Updated End-of-Match breakdown and Rules tab with Gates / Doors (+20).
- Updated OPTIMAL_RUN_SCRIPT in src/perfectRun.js to build an official Gate #1 first (Left Pillar 1.145 -> Right Pillar 1.355 -> Horizontal Lintel 1.250 at Z=322 mm), then Bottom Wall (+8), then 4 Towers (+24), Grail (+20), PAMIs (+10), Throne (+10).

## v10.1_carried_brick_clearance
- Widened Gate #1 transit corridors (z=-0.08 to -0.15) to account for the held 320 mm stone (±0.16 m) clearing both vertical pillars.
- Holds µDelta at full rail max 322 mm during transit and caps rotation speed to 0.65 when carrying so the held brick never swings into neighbors.

## v10.2_gate_lintel_clearance
- Root cause of knocked-over Gate pillars in screenshot: at lift=322 mm, carried lintel bottom was 0.260 m (60 mm BELOW the 0.320 m top of both pillars!), so sliding it in literally bowled both pillars over.
- Extended physical uDelta rail travel to LIFT_RAIL_MAX_MM=392 mm (465 mm chrome rods in 3D) so the horizontal lintel transits at 392 mm (bottom=0.330 m, +10 mm clear over both pillars!) and lowers flush onto 382 mm (bottom=0.320 m).

## v10.3_real_rail_restored
- Reverted µDelta lift back to exact real hardware dimensions: 390 mm chrome rods, 348 mm belt, LIFT_RAIL_MAX_MM=322 mm (no rail cheating).
- Restored physically-achievable 80-pt optimal script (2 flat 3-stone walls + 4 upright towers + elevated Golden Grail + 2x PAMIs + Throne Return) while keeping official Eurobot 2027 Gate/Door (+20) scoring detector for manual play or future hardware upgrade.

## v11.0_flip180_gate
- Implemented user s 180-degree inverted-plaque trick on the REAL 390 mm / 322 mm µDelta rail (zero hardware modification!):
  - Gate #1 lintel (gl1) grabs flat at 0°, lifts to 255 mm, flips plaque 180° UNDER the block (cups facing UP), transits at 230 mm (stone bottom = 334 mm, +14 mm clear above both 320 mm pillars!), lands flush at 216 mm (stone bottom = 320 mm!), drops cleanly by lowering the plaque 18 mm, backs out, and unflips.

## v11.1_gate_bottom_side
- Swapped Gate #1 (+23 pts, 180° inverted-plaque lintel) to the bottom side (1.25, +0.60) away from the Blue Golden Grail (z=-0.17) for maximum working clearance.
- Moved flat 3-stone Wall #2 (+8 pts) to the top side (1.25, -0.60).

## v11.2_wide_gate_pillars
- Moved Gate #1 upright pillars out to the outer edges of the rectangular wall zone: gp1=(1.095, +0.60) and gp2=(1.405, +0.60) (200 mm clear archway gap), with the 320 mm lintel centered at (1.250, +0.60) resting solidly on both.
- Raised X drive clamp from 1.35 -> 1.42 so the robot can actually reach gp2 flush.

## v11.3_gate_stable_release
- In v11.2 live check, BOTH outer Gate pillars stood upright and the 180° inverted plaque carried the lintel right across them! The lintel toppled during retraction because cups dragged sideways while backing out.
- In v11.3, settlePause now drops the inverted plaque straight down 45 mm inside the archway (0.55 s) BEFORE backing straight out with str=0, rot=0, fwd=-0.35.

## v11.4_mp_score_sync_gate_towers
- Fixed multiplayer score sync: Host now broadcasts authoritative blue/yellow scores + full evaluation breakdowns (bEv/yEv) on every world snapshot and sends an explicit ended:true final snapshot at 0.0s so Guest HUD, Grail badge, and End-of-Match breakdown always match Host.
- Gate/Door scoring now also counts both upright pillars as full Towers (+6 pts each = +1 stone + +5 tower bonus), making a complete Gate worth +33 pts total (+20 Gate bonus + 12 for 2 Towers + 1 lintel).

## v12.0_controller_35cm
- Added full Gamepad / Controller support (src/gamepad.js: Xbox/DualSense/Switch Pro, analog sticks, triggers/bumpers Z lift, X/Y or D-pad flip, A vacuum + dual-rumble haptics, B reset, Start pause, Select camera) + live Controller badge in HUD.
- Enforced strict 35.0 cm (350 mm) maximum robot height across all 3 apps (eurobot2027-sim, camelot2027-aaa, camelot2027-native): LIFT_RAIL_MAX_MM=252 mm (76 base + 252 stroke + 22 carriage top = 350 mm exact), 295 mm chrome rods, top bracket centered at 343 mm (top 350 mm exact).

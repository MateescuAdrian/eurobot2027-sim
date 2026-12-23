# Eurobot Junior 2027 Simulation — Version Snapshots & Backups

Every major version of `eurobot2027-sim` is backed up under `backups/`.

## Snapshots

| Version | Folder | Date | Highlights |
| :--- | :--- | :--- | :--- |
| **v1.0** | `backups/v1.0_initial_rapier3d/` | 2026-12-23 | Initial Three.js PBR + Rapier3D 6-DOF WASM physics, official `eurobot.org` 2027 Camelot playmat, 30 ArUco #13 boxes, real `uDelta_eM4_M5_Holder.stl`, AZERTY controls. |
| **v2.0** | `backups/v2.0_camelot_game_realism/` | 2026-12-23 | Full Game Main Menu (Blue/Yellow team, 100s Official Match / Free Practice), 100s countdown timer + Attack Phase + Pause (`Esc`) + End-of-Match Scorecard, Official Camelot Score & persistent High Score, Competition Hall floor & table legs, bump-mapped cardboard boxes, live-rendering physical TFT LCD on robot, vacuum pump + dynamic silicone air hose, 3D target reticle, Chase Cam, and synthesized Web Audio SFX. |
| **v3.0** | `backups/v3.0_arcade_multiplayer/` | 2026-12-23 | Fixed smooth plaque/chassis collisions + CCD stones, clean 0-start score counter with floating popups, full Arcade Mode (spinning coins, ticking blast bombs, moving striped patrol barriers, turbo boost pads), upgraded realistic robot (beveled acrylic edges, 10-roller Mecanum hubs, gold ESP32 pin headers, LM8UU linear bearings), full Web Audio SFX suite, PeerJS WebRTC Multiplayer Parties (Create/Join Room Code + `?party=XXXX` invite links), and GitHub Pages deployment. |

## How to Restore Any Version

```bash
cd /home/adrian/CAD/eurobot2027-sim
cp backups/v1.0_initial_rapier3d/index.html ./
cp backups/v1.0_initial_rapier3d/src/main.js ./src/
```

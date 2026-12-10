# Ezo band pod: 3D-print enclosures

`python make_pods.py` regenerates everything in `out/`. `python fitcheck.py` checks that the battery and board fit inside. All sizes are in mm.

| Design | Pod (L×W×H) | With strap bars | Top |
|---|---|---|---|
| pebble | 42 × 30 × 14 | 53 × 30 × 14 | row of 8 LED dots |
| tile | 36 × 36 × 14 | 47 × 36 × 14 | 14 mm round window for a translucent "orb" disc |

The capsule design was dropped: its round ends can't hold the XIAO.

## Strap mount (changed 2026-12-08)
The old loops under the lid added about 5 mm. The lid now extends past each end of the pod into a **strap bar with a slot**, like Whoop and Vexo. Each half of a two-piece strap threads through a slot and folds back (sewn or hook-and-loop). Nothing sits under the pod, so the skin-side sensor window stays clear and the bars add no thickness. The slot fits a strap up to 24.5 mm wide and 2.0 mm thick (`STRAP_W`, `STRAP_T`).

## Parts
- `*_shell.stl`: the top shell. It has the USB-C slot lined up with the XIAO's port, a side button hole and 2 microphone holes.
- `*_lid.stl`: the bottom plate. It has the lip, a heart-rate sensor window and the two strap bars.
- `*.glb`: the assembled model for Blender.

## What has been checked
- [x] Every part is a closed, watertight solid, so it can be sliced.
- [x] A 402030 LiPo (30×20×4.2) on the lid plus a XIAO ESP32-S3 (21×17.8×3.6) stacked on top, with the USB-C end against the wall, don't touch the shell or lid in either design (`fitcheck.py`).
- [ ] **Microphones.** An INMP441 breakout board (about 14 mm round) does **not** fit with the stack. Use the XIAO ESP32-S3 **Sense** (its PDM mic is on the add-on board; leave the camera off), or a bare INMP441 chip on a small flex board.
- [x] **Vibration motor (8 mm coin, 8 × 2.7 mm)** fits in both designs, lying on the battery beside the XIAO at the far end from the USB-C (`fitcheck.py`). It buzzes when the Ezo app sends a notification, so you know to check your phone.
- [x] **Motor plus a 10 mm mic board side by side** in that same space: fits in **pebble** (16.4 mm free past the XIAO), **not in tile** (only 10.4 mm, and the rounded corners clash). **Pebble is the design to print.**
- [ ] The shell's 2 mic holes must be moved over the mic's final spot, and the side button placed.
- [ ] The motor needs a small driver (an N-MOSFET such as AO3400 or a 2N7002, plus a flyback diode) between a XIAO pin and the motor. A GPIO pin can't drive it directly.
- [ ] The strap bars are 2 mm × 2.4 mm in cross-section, which may be weak in PETG. Make a test print and pull test, and set `BAR` to 3 if one flexes.
- [ ] Physical test print and test fit.

## Why 14 mm, when Vexo is about 10 mm
Vexo ships a custom PCB. A XIAO stacked on a 4 mm battery needs about 14 mm here, and a 3 mm battery only saves 0.5 mm. Getting to 10 mm needs our own board. That is the next hardware step after the prototype works.

## Printing
- Resin (SLA) gives the smoothest result. For FDM, use PETG with 0.12 mm layers.
- Print the shell top-down and the lid flat, with the bars on the bed.
- Clearance is 0.2 mm per side (`CLEAR`).

## What Vexo's build reels show (checked 2026-12-10, `research/vexo-img/`)
- **Material:** v1/v2 prototypes are **matte-black resin (SLA)** prints, a hinged two-part pod (`haris-v2-*.jpg`). Production moved to **anodised aluminium shells** with resin carriers inside (`kiani-production-parts.png`). So: resin for our prototype too, not PLA.
- **Thickness:** their v2 resin pods are about as chunky as ours ("looks like a TV" in comments). They only got thin with their **own PCB** (green custom boards in the production photo). 14 mm is fine for a prototype.
- **Board:** v2 is a **plain XIAO** (base board only; the back of the board is bare, no Sense add-on visible, `v2-24.jpg`, `v2-39.jpg`) with a pouch LiPo soldered on by wires. The mic isn't visible in any frame, so a separate tiny mic is likely. Their band streams audio to the phone over BLE.
- **So for our mic:** a small PDM or I2S MEMS mic on its own little board (for example a ~10 mm round PDM breakout), wired to the XIAO, placed next to the battery. That keeps the 14 mm stack, unlike the Sense add-on (which Seeed lists at 15 mm total with its expansion board).
- **Controls:** a pill-shaped side button, one green status LED and a mic pin-hole next to it (`launch-34.jpg`).

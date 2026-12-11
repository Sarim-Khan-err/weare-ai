# Dot band pod: final prototype enclosure

`python make_pods.py` regenerates `out/`. `python fitcheck.py` checks every part fits and nothing touches. All sizes in mm.

**Final design: pebble, 42 × 30 × 16** (53 × 30 with strap bars), one status-light window on top, two mic holes, side button, USB-C at one end. The tile design was dropped: the mic and motor don't fit in it.

It grew from 14 to 16 mm because the only small LiPo sold in Pakistan is the 602035 (6 mm thick), not the 402030 (4 mm). A thinner pod needs an imported 402030 or our own board later.

## Layout inside (bottom to top)
1. Lid plate (2 mm), strap bars on each end.
2. **602035 LiPo** (35 × 20 × 6) on foam tape on the lid.
3. On top of the battery: **XIAO ESP32-S3** at the USB-C end; past it, the **INMP441 mic** (sound hole up, under the two mic holes) on the +Y side and the **10 mm coin motor** on the −Y side.
4. **4 × 4 mm SMD button** glued against the +Y wall, pressed through the side hole.
5. Status light: the XIAO's own LED, under a 3 mm window (fill with clear resin or a light pipe). Check the LED's real position on the board before printing.

## Parts list (Digilog.pk, 2026-12-10)
| Part | Qty | Rs each |
|---|---|---|
| Seeed XIAO ESP32-S3 | 1 | 4,500 |
| INMP441 I2S mic module | 1 | 550 |
| 602035 LiPo 3.7 V 450 mAh | 2 (1 spare) | 160 |
| Shaftless coin vibration motor 10 × 2.7 | 2 (1 spare) | 90 |
| SI2300 N-MOSFET, SOT-23 (motor driver) | 2 | 40 |
| 1N4148 diode (motor flyback) | 2 | 10 |
| SMD tactile switch 4 × 4 × 1.5 | 2 | 20 |
| Thin solderable wire, red and black | 1 each | 30 |

Motor wiring: XIAO pin → SI2300 gate (with a 100 kΩ gate-to-ground pull-down if you have one), motor between 3V3 and drain, 1N4148 across the motor (stripe to 3V3). Battery to the XIAO's BAT pads on the back; it charges through USB-C.

## Strap mount (changed 2026-12-08)
The old loops under the lid added about 5 mm. The lid now extends past each end of the pod into a **strap bar with a slot**, like Whoop and Vexo. Each half of a two-piece strap threads through a slot and folds back (sewn or hook-and-loop). Nothing sits under the pod, so the skin-side sensor window stays clear and the bars add no thickness. The slot fits a strap up to 24.5 mm wide and 2.0 mm thick (`STRAP_W`, `STRAP_T`). Bars are 3 mm wide.

## Parts
- `*_shell.stl`: the top shell. It has the USB-C slot lined up with the XIAO's port, a side button hole and 2 microphone holes.
- `*_lid.stl`: the bottom plate. It has the lip, a heart-rate sensor window and the two strap bars.
- `*.glb`: the assembled model for Blender.

## What has been checked
- [x] Shell and lid are closed, watertight solids.
- [x] Battery, XIAO, mic, motor and button all fit and none touch each other or the walls (`fitcheck.py`: ALL CLEAR).
- [ ] INMP441 size assumed 14 mm round; measure the real board. Pull its header pins off.
- [ ] XIAO LED position under the light window.
- [ ] Test print and test fit, then a strap pull test.

## Why not 10 mm like Vexo
Vexo ships a custom PCB. A XIAO stacked on a 6 mm battery needs 16 mm here. Getting to 10 mm needs our own board. That is the next hardware step after the prototype works.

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

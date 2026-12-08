# Ezo band pod: 3D-print enclosures (slim, black)

`python make_pods.py` regenerates everything in `out/` (needs `pip install trimesh manifold3d scipy matplotlib pillow`). All sizes are in mm; the constants at the top of the script control everything.

| Design | Pod (L × W × H) | With lugs | Top |
|---|---|---|---|
| pebble | 39.3 × 24.8 × 10.0 | 48.7 long | soft rectangle, flat top, one light dot |
| capsule | 39.3 × 24.8 × 10.0 | 48.7 long | rounder corners and edges, thin light slit |

Each design has two parts:
- `*_shell.stl`: the top shell with the strap lugs. USB-C slot on one long side, button hole on the other, one microphone hole and one light hole on top.
- `*_lid.stl`: the flat skin-side plate, with a thin lip that slides into the shell.

`*.glb` is the assembled model, for Blender: File › Import › glTF.

## Strap lugs
The lugs are at the two ends of the pod and sit level with it, like a watch, not under it. A **20 mm** strap goes down through the 2.6 mm slot, round the bar and back (a nylon hook-and-loop strap works best). Set `STRAP_W` and `SLOT` to match the real strap.

## Parts inside (chosen to be small and flat)
| Part | Size | Why |
|---|---|---|
| Seeed XIAO ESP32-S3 (plain, not Sense) | 21 × 17.8 mm | small, and it charges the LiPo itself, so **no TP4056 board** |
| 302030 LiPo, about 150 mAh | 30 × 20 × 3 mm | 1 mm thinner than the 402030 |
| 1 × INMP441 mic board, header pins removed | about 14 mm | one mic is enough for the prototype |
| 6 mm coin vibration motor | 6 × 2.5 mm | fits beside the battery |
| Side-press SMD button | about 3 × 4 mm | presses from the side, no tall 6 × 6 switch |

Layout: battery and motor on the bottom layer; XIAO (USB-C facing the side), mic and button on top.

## Printing
- Black resin (SLA) gives the cleanest matte finish. On a filament (FDM) printer, use black PETG, 0.4 mm nozzle, 0.12 mm layers.
- Print the shell top-down and the lid flat.
- Clearance is 0.15 mm per side (`CLEAR`). Increase it if the lid is too tight.

## Check when parts arrive
- Measure the INMP441 board and the XIAO's height with USB-C; change `CAV_L` / `CAV_H` if they differ.
- Measure the strap's width and thickness; change `STRAP_W` / `SLOT`.

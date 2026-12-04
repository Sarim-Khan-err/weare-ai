# Ezo band pod: 3D-print enclosures

`python make_pods.py` regenerates everything in `out/`. All sizes are in mm; edit the `DESIGNS` list or constants at the top.

| Design | Size (L×W×H) | Top | Idea |
|---|---|---|---|
| pebble | 42 × 30 × 12 | row of 8 LED dots | Whoop-like proportions |
| capsule | 46 × 26 × 11.5 | one light slit | slim, stadium shape |
| tile | 36 × 36 × 12 | 16 mm round window for a translucent "orb" disc | aurō-style squircle |

Each design has two parts:
- `*_shell.stl`: the top shell. It has a USB-C slot on one end, a button hole on the side and 2 microphone holes on top.
- `*_lid.stl`: the bottom plate. It has a lip that slides into the shell, a centre window for a future heart-rate sensor, and 2 strap loops underneath for a 24.5 mm Whoop-style strap.

`*.glb` is the assembled model, for Blender: use File › Import › glTF.

## What fits inside
- Seeed XIAO ESP32-S3 (21 × 17.5 mm). The ESP32-S3 DevKitC is for the breadboard only; it is too big for the wrist.
- 2 × INMP441 microphones under the top holes.
- A 402030 LiPo battery (30 × 20 × 4 mm, about 180 mAh).
- A coin vibration motor and one 6 × 6 mm button.

## Printing
- Resin (SLA) gives the smoothest result. On a filament (FDM) printer, use a 0.4 mm nozzle, 0.12 mm layers and PETG.
- Print the shell top-down and the lid flat.
- Clearance is 0.2 mm per side (`CLEAR`). Increase it if the lid is too tight.
- For the tile window, print a 17 mm × 0.6 mm disc in clear or white resin as a light diffuser.

## Next steps
- Measure the real strap and set `STRAP_W` and `STRAP_T`.
- Add screw bosses or a snap catch once the parts have been test-fitted.

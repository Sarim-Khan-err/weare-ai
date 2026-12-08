"""Checks that the electronics fit inside each pod: intersects part boxes with the shell and lid."""
from manifold3d import Manifold
import make_pods as mp
LID = mp.LID
parts = {  # name: (L, W, H, z_bottom)  mm
    "battery 402030": (30.0, 20.0, 4.2, LID + 0.2),
    "XIAO ESP32-S3 (with parts)": (21.0, 17.8, 3.6, mp.BOARD_Z),
}
for name, L, W, H, r, feat in mp.DESIGNS:
    _, shell, lid = mp.make(name, L, W, H, r, feat)
    body = shell + lid
    out = []
    for p, (a, b, h, z) in parts.items():
        x = -(L / 2 - mp.WALL - 0.4 - a / 2) if 'XIAO' in p else 0  # USB-C end against the -X wall
        box = Manifold.cube([a, b, h], center=True).translate([x, 0, z + h / 2])
        clash = (box ^ body).volume()
        out.append(f"{p}: {'OK' if clash < 0.01 else f'CLASH {clash:.1f} mm3'} (top at z={z+h:.1f})")
    print(name, "| " + " | ".join(out))

"""Checks that the electronics fit inside the pod and do not touch each other."""
from manifold3d import Manifold
import make_pods as mp
LID = mp.LID
def parts(L, W):  # name: (box L, W, H, x, y, z_bottom)
    xi = -(L / 2 - mp.WALL - 0.4 - mp.XIAO[0] / 2)
    mx, my = mp.mic_xy(L, W); vx, vy = mp.motor_xy(L, W)
    return {
        "battery 602035": (*mp.BAT, 0.0, 0.0, LID + 0.2),
        "XIAO ESP32-S3": (*mp.XIAO, xi, 0.0, mp.BOARD_Z),
        "motor 10x2.7": (mp.MOTOR[0], mp.MOTOR[0], mp.MOTOR[1], vx, vy, mp.TOP_Z),
        "INMP441 14mm": (mp.MIC[0], mp.MIC[0], mp.MIC[1], mx, my, mp.TOP_Z),
        "button 4x4x1.5": (4.0, 1.5, 4.0, L * 0.18, W / 2 - mp.WALL - 0.2 - 0.75, LID + 4.3 - 2.0),
    }
for name, L, W, H, r, feat in mp.DESIGNS:
    _, shell, lid = mp.make(name, L, W, H, r, feat)
    body = shell + lid
    boxes, out, bad = {}, [], False
    for p, (a, b, h, x, y, z) in parts(L, W).items():
        box = Manifold.cube([a, b, h], center=True).translate([x, y, z + h / 2])
        boxes[p] = box
        clash = (box ^ body).volume()
        bad |= clash >= 0.01
        out.append(f"{p}: {'OK' if clash < 0.01 else f'CLASH {clash:.1f} mm3'} (top z={z+h:.1f})")
    names = list(boxes)
    for i in range(len(names)):
        for j in range(i + 1, len(names)):
            v = (boxes[names[i]] ^ boxes[names[j]]).volume()
            if v > 0.01:
                bad = True; out.append(f"{names[i]} touches {names[j]} ({v:.1f} mm3)")
    nl = chr(10) + "  "
    print(name, f"H={H}" + nl + nl.join(out) + nl + ("ALL CLEAR" if not bad else "PROBLEM"))

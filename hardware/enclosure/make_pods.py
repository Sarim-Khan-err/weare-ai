"""Dot band pod enclosures: three designs, each a top shell + bottom lid with strap loops.

Run:  python make_pods.py   -> writes out/<design>_{shell,lid}.stl, out/<design>.glb, out/<design>.png
Units are millimetres. Sized for: Seeed XIAO ESP32-S3 (21 x 17.5 mm), 2x INMP441 mics,
a 402030 LiPo (30 x 20 x 4 mm), coin vibration motor, one tactile button.
"""
import math, os
import numpy as np
import trimesh
from manifold3d import Manifold, set_circular_segments

set_circular_segments(64)
OUT = os.path.join(os.path.dirname(__file__), "out")
os.makedirs(OUT, exist_ok=True)

WALL = 1.6      # shell wall
LID = 2.0       # lid plate thickness
LIP = 2.2       # lid lip height that slides inside the shell
CLEAR = 0.2     # fit clearance per side
STRAP_W = 24.5  # strap channel width (Whoop-style straps are ~23-24 mm)
STRAP_T = 2.0   # strap thickness (woven sport-loop straps are ~1.5-2 mm)
SLOT_L = STRAP_T + 0.6  # slot the strap end threads through
BAR = 3.0       # width of the bar the strap wraps around (3 mm: 2 mm risked flexing in resin)
BAR_H = LID     # bar height: same as the lid plate, so the pod gets no thicker
EDGE = 1.4      # how far down the top edge rounds over
LIP_T = 0.9     # lid lip wall
# Parts as bought (Digilog.pk, 2026-12-10). All mm.
BAT = (35.0, 20.0, 6.0)    # 602035 LiPo, 450 mAh (the only small LiPo in stock; 402030 is not sold locally)
XIAO = (21.0, 17.8, 3.6)   # XIAO ESP32-S3, parts side up, USB-C against the -X wall
MOTOR = (10.0, 2.7)        # shaftless coin motor, diameter x thickness
MIC = (14.0, 3.2)          # INMP441 module (round, ~14 mm), sound hole facing up, no header pins
BOARD_Z = LID + BAT[2] + 0.4   # XIAO sits on top of the battery (0.4 mm foam tape)
TOP_Z = BOARD_Z            # motor and mic share the battery's top surface, past the XIAO
USB_Z = BOARD_Z + 1.0 + 1.6  # centre of the XIAO USB-C (on top of the 1 mm PCB)


def rounded_body(L, W, H, r, dome=1.5, rb=1.2):
    """Pod outer volume: rounded-rect footprint (corner radius r), soft bottom edge rb,
    and a gentle domed top that rises `dome` mm in the middle."""
    r = min(r, W / 2, L / 2)
    pts = []
    for sx in (-1, 1):
        for sy in (-1, 1):
            cx, cy = sx * (L / 2 - r), sy * (W / 2 - r)
            # bottom: a short cylinder for a crisp-but-soft base
            pts.append(Manifold.cylinder(0.01, r - rb).translate([cx, cy, 0]))
            pts.append(Manifold.cylinder(0.01, r).translate([cx, cy, rb]))
            pts.append(Manifold.cylinder(0.01, r).translate([cx, cy, H - dome - EDGE]))
            pts.append(Manifold.cylinder(0.01, r - EDGE * 0.8).translate([cx, cy, H - dome - 0.3]))
    top = Manifold.sphere(1.0).scale([L / 2 - r * 0.55, W / 2 - r * 0.55, 0.5]).translate([0, 0, H - 0.5])
    return Manifold.batch_hull(pts + [top])


def footprint(L, W, r, h, z=0.0):
    r = min(r, W / 2, L / 2)
    pts = [Manifold.cylinder(h, r).translate([sx * (L / 2 - r), sy * (W / 2 - r), z])
           for sx in (-1, 1) for sy in (-1, 1)]
    return Manifold.batch_hull(pts)


def make(name, L, W, H, r, top_feature):
    outer = rounded_body(L, W, H, r)
    inner = rounded_body(L - 2 * WALL, W - 2 * WALL, H - WALL, max(r - WALL, 1), dome=1.2).translate([0, 0, -0.01])
    shell = outer - inner

    # cut the bottom LID mm off the shell: the lid replaces it
    shell = shell - Manifold.cube([L + 10, W + 10, LID], center=False).translate([-L / 2 - 5, -W / 2 - 5, -0.01])

    # USB-C port on the -X end, centred at board height
    usb = Manifold.batch_hull([Manifold.cylinder(WALL * 4, 1.8).rotate([0, 90, 0]).translate([-L / 2 - WALL, s * 3.0, USB_Z]) for s in (-1, 1)])
    shell = shell - usb

    # button on the +Y side
    shell = shell - Manifold.cylinder(WALL * 4, 1.9).rotate([90, 0, 0]).translate([L * 0.18, W / 2 + WALL, LID + 4.3])

    # two microphone ports through the top, over the INMP441's sound hole
    mx, my = mic_xy(L, W)
    for dy in (-0.9, 0.9):
        shell = shell - Manifold.cylinder(H + 2, 0.5).translate([mx, my + dy, 0])

    shell = top_feature(shell, L, W, H)

    # LID: plate + inner lip + two strap loops underneath
    plate = footprint(L, W, max(r - 0.6, 1), LID)
    lip_o = footprint(L - 2 * (WALL + CLEAR), W - 2 * (WALL + CLEAR), max(r - WALL - CLEAR, 1), LIP, LID)
    lip_i = footprint(L - 2 * (WALL + CLEAR + LIP_T), W - 2 * (WALL + CLEAR + LIP_T), max(r - WALL - CLEAR - LIP_T, 1), LIP + 0.1, LID)
    lid = plate + (lip_o - lip_i)
    # skin-side sensor window (optional heart-rate later)
    lid = lid - Manifold.cylinder(LID + 0.2, 4.0).translate([0, 0, -0.1])
    # Strap bars (Whoop/Vexo style): the lid runs past each end of the pod into a
    # rounded tab with a slot. Each half of a two-piece strap threads through a slot
    # and folds back, so nothing sits under the pod: no extra thickness, sensor clear.
    for sx in (-1, 1):
        tab = footprint(L / 2 + SLOT_L + BAR + 1.0, STRAP_W + 2 * BAR, 2.5, BAR_H) \
            .translate([sx * (L / 4 + (SLOT_L + BAR + 1.0) / 2), 0, 0])
        xs = sx * (L / 2 + 0.6 + SLOT_L / 2)
        slot = Manifold.cube([SLOT_L, STRAP_W, BAR_H + 2], center=True).translate([xs, 0, BAR_H / 2])
        lid = lid + (tab - slot)

    return name, shell, lid


def free_x0(L):
    """Start of the free area past the XIAO's far end (0.6 mm gap)."""
    return -(L / 2 - WALL - 0.4) + XIAO[0] + 0.6


def mic_xy(L, W):
    return free_x0(L) + MIC[0] / 2 + 0.4, W / 2 - WALL - 0.6 - MIC[0] / 2


def motor_xy(L, W):
    return free_x0(L) + MOTOR[0] / 2 + 0.4, -(W / 2 - WALL - 0.6 - MOTOR[0] / 2)


def light(shell, L, W, H):
    # one status-light window over the XIAO, filled with clear resin or a 3 mm light pipe
    x = -(L / 2 - WALL - 0.4) + 5.0
    return shell - Manifold.cylinder(H + 2, 1.5).translate([x, 0, 0])


# --- top features: the brand's dot row, a light slit, and a glass window ---------------
def dots(shell, L, W, H):
    for i in range(8):
        x = -10.5 + i * 3.0
        shell = shell - Manifold.cylinder(H + 2, 0.7).translate([x, W * 0.12, 0])
    return shell


def slit(shell, L, W, H):
    s = Manifold.batch_hull([Manifold.cylinder(H + 2, 0.9).translate([x, 0, 0]) for x in (-L * 0.25, L * 0.25)])
    return shell - s


def window(shell, L, W, H):
    # 16 mm round window, recessed 0.6 mm to seat a translucent diffuser disc
    shell = shell - Manifold.cylinder(H + 2, 7.0).translate([0, 0, 0])
    return shell - Manifold.cylinder(2, 8.5).translate([0, 0, H - 0.6])


DESIGNS = [
    ("pebble", 42, 30, 16.0, 6.0, light),    # final: Whoop-like proportions, one status light
]


def to_trimesh(m, color):
    mesh = m.to_mesh()
    t = trimesh.Trimesh(vertices=np.asarray(mesh.vert_properties)[:, :3], faces=np.asarray(mesh.tri_verts), process=True)
    t.visual.face_colors = color
    return t


def render(parts, path, title):
    import matplotlib
    matplotlib.use("Agg")
    import matplotlib.pyplot as plt
    from mpl_toolkits.mplot3d.art3d import Poly3DCollection
    fig = plt.figure(figsize=(12, 6), dpi=110, facecolor="#F4F2EF")
    light = np.array([-0.4, -0.5, 0.8]); light /= np.linalg.norm(light)
    for k, (view, elev, azim) in enumerate([("assembled", 28, -55), ("underside", -32, -55)]):
        ax = fig.add_subplot(1, 2, k + 1, projection="3d"); ax.set_facecolor("#F4F2EF")
        allv = []
        for t, base in parts:
            tri = t.vertices[t.faces]
            n = t.face_normals
            shade = 0.45 + 0.55 * np.clip(n @ light, 0, 1)
            cols = np.clip(np.outer(shade, np.array(base) / 255.0), 0, 1)
            pc = Poly3DCollection(tri, facecolors=cols, edgecolor="none", linewidths=0)
            ax.add_collection3d(pc); allv.append(t.vertices)
        v = np.vstack(allv); c = (v.max(0) + v.min(0)) / 2; s = (v.max(0) - v.min(0)).max() / 2
        ax.set_xlim(c[0] - s, c[0] + s); ax.set_ylim(c[1] - s, c[1] + s); ax.set_zlim(c[2] - s, c[2] + s)
        ax.view_init(elev=elev, azim=azim); ax.set_axis_off(); ax.set_box_aspect([1, 1, 1])
        ax.set_title(view, color="#8C7A6E", fontsize=11)
    fig.suptitle(title, color="#1C1510", fontsize=15)
    fig.savefig(path, facecolor=fig.get_facecolor(), bbox_inches="tight"); plt.close(fig)


if __name__ == "__main__":
    SHELL_C, LID_C = (236, 228, 218), (226, 120, 60)
    for name, L, W, H, r, feat in DESIGNS:
        _, shell, lid = make(name, L, W, H, r, feat)
        ts, tl = to_trimesh(shell, SHELL_C + (255,)), to_trimesh(lid, LID_C + (255,))
        ts.export(os.path.join(OUT, f"{name}_shell.stl")); tl.export(os.path.join(OUT, f"{name}_lid.stl"))
        trimesh.Scene([ts, tl]).export(os.path.join(OUT, f"{name}.glb"))
        render([(ts, SHELL_C), (tl, LID_C)], os.path.join(OUT, f"{name}.png"), f"Dot pod · {name} · {L}×{W}×{H:g} mm")
        print(name, "shell watertight:", ts.is_watertight, "lid watertight:", tl.is_watertight,
              "volume cm3:", round((ts.volume + tl.volume) / 1000, 2))

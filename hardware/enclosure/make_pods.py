"""Ezo band pod enclosures, slim black version.

Run:  python make_pods.py   -> writes out/<design>_{shell,lid}.stl, out/<design>.glb, out/<design>.png, out/sheet.png
Units are millimetres.

Two layers inside the pod:
  bottom layer: 302030 LiPo (30 x 20 x 3 mm)  +  6 mm coin vibration motor beside it
  top layer:    Seeed XIAO ESP32-S3 (21 x 17.8 mm, turned so its USB-C faces the +Y side)
                + one INMP441 mic board (about 14 mm, header pins removed) + side-press button
The XIAO charges the LiPo itself, so there is no separate TP4056 charger board.

The strap lugs sit at the two ends, level with the pod (like a watch), not underneath it:
a 20 mm strap goes down through the slot, round the bar and back.
"""
import os
import numpy as np
import trimesh
from manifold3d import Manifold, set_circular_segments

set_circular_segments(72)
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "out")
os.makedirs(OUT, exist_ok=True)

# --- inside ---------------------------------------------------------------------------
CAV_L = 36.5    # battery 30 + motor 6 + gap   (top layer: board 17.8 + mic 14 + button)
CAV_W = 22.0    # XIAO is 21 long across the pod, USB-C pokes out about 1 mm
CAV_H = 7.6     # battery 3.0 + foam tape 0.3 + XIAO with USB-C about 4.3

WALL = 1.4      # side walls
TOP = 1.2       # top skin
LID = 1.2       # bottom plate (skin side)
LIP = 1.6       # lid lip that slides up into the shell
CLEAR = 0.15    # fit clearance per side

L = CAV_L + 2 * WALL          # 39.3
W = CAV_W + 2 * WALL          # 24.8
H = LID + CAV_H + TOP         # 10.0

# --- strap lugs ----------------------------------------------------------------------
STRAP_W = 20.0  # standard 20 mm strap
SLOT = 2.6      # gap the strap passes through (strap up to about 2.2 mm thick)
BAR = 2.0       # bar the strap wraps round
BAR_H = 2.6     # bar height, at wrist level
LUG_H = 5.2     # height of the side arms where they leave the body
ARM = (W - STRAP_W) / 2 - 0.2   # arm width each side: 2.2

# component positions (centre x, centre y)
BOARD_X = -CAV_L / 2 + 8.9      # XIAO across the left part of the cavity
MIC_X = BOARD_X + 8.9 + 0.5 + 7.0
BUTTON_X = CAV_L / 2 - 2.2


def soft_box(L, W, H, r, rb, rt):
    """Rounded-rectangle pod: plan corner radius r, rounded bottom edge rb, rounded top edge rt,
    flat top and bottom. Built as a hull of corner discs that follow the edge profile."""
    discs = []
    for sx in (-1, 1):
        for sy in (-1, 1):
            cx, cy = sx * (L / 2 - r), sy * (W / 2 - r)
            for t in np.linspace(0, np.pi / 2, 7):      # bottom edge quarter-round
                discs.append(Manifold.cylinder(0.01, r - rb + rb * np.sin(t)).translate([cx, cy, rb - rb * np.cos(t)]))
            for t in np.linspace(0, np.pi / 2, 9):      # top edge quarter-round
                discs.append(Manifold.cylinder(0.01, r - rt + rt * np.cos(t)).translate([cx, cy, H - rt + rt * np.sin(t) - 0.01]))
    return Manifold.batch_hull(discs)


def rrect(L, W, r, h, z=0.0):
    r = min(r, W / 2 - 0.01, L / 2 - 0.01)
    return Manifold.batch_hull([Manifold.cylinder(h, r).translate([sx * (L / 2 - r), sy * (W / 2 - r), z])
                                for sx in (-1, 1) for sy in (-1, 1)])


def rbar(x0, x1, y, w, h, z=0.0):
    """A bar from x0 to x1 at y, w wide, h tall, with rounded ends and a rounded top."""
    rr = w / 2
    pts = []
    for x in (x0, x1):
        pts.append(Manifold.cylinder(h - rr, rr).translate([x, y, z]))
        pts.append(Manifold.sphere(rr).translate([x, y, z + h - rr]))
    return Manifold.batch_hull(pts)


def lugs():
    m = Manifold()
    for sx in (-1, 1):
        x_in = sx * (L / 2 - 3.0)                 # arms start inside the body so they blend in
        x_bar = sx * (L / 2 + SLOT + BAR / 2)
        y_arm = W / 2 - ARM / 2 - 0.1
        for sy in (-1, 1):
            # arm: tall where it leaves the body, sloping down to bar height at the tip
            pts = [Manifold.cylinder(LUG_H - ARM / 2, ARM / 2).translate([x_in, sy * y_arm, 0]),
                   Manifold.sphere(ARM / 2).translate([x_in, sy * y_arm, LUG_H - ARM / 2]),
                   Manifold.cylinder(BAR_H - ARM / 2, ARM / 2).translate([x_bar, sy * y_arm, 0]),
                   Manifold.sphere(ARM / 2).translate([x_bar, sy * y_arm, BAR_H - ARM / 2])]
            m = m + Manifold.batch_hull(pts)
        # the bar across the strap slot, rounded so it does not cut the strap
        rod = Manifold.cylinder(2 * y_arm, BAR / 2).rotate([90, 0, 0]).translate([x_bar, y_arm, 0])
        bar = Manifold.batch_hull([rod.translate([0, 0, BAR / 2]), rod.translate([0, 0, BAR_H - BAR / 2])])
        m = m + bar
    return m


def make(name, r, rb, rt, top_detail):
    body = soft_box(L, W, H, r, rb, rt)
    bottom = Manifold.cube([L + 20, W + 20, LID], center=False).translate([-L / 2 - 10, -W / 2 - 10, -0.01])

    cavity = rrect(CAV_L, CAV_W, max(r - WALL, 0.8), CAV_H + 0.01, LID - 0.01)
    shell = (body - bottom) - cavity + lugs()
    shell = shell - cavity  # keep the inside clear where the arms overlap the body

    # USB-C on the +Y side, at board height (board sits on the battery)
    z_usb = LID + 3.3 + 1.0 + 1.6
    usb = Manifold.batch_hull([Manifold.cylinder(WALL * 4, 1.7).rotate([90, 0, 0]).translate([BOARD_X + s * 3.0, W / 2 + WALL, z_usb]) for s in (-1, 1)])
    shell = shell - usb

    # side-press button on the -Y side
    shell = shell - Manifold.cylinder(WALL * 4, 1.3).rotate([-90, 0, 0]).translate([BUTTON_X, -W / 2 - WALL, LID + 5.5])

    # one microphone hole over the mic, one light pinhole over the XIAO's LED
    shell = shell - Manifold.cylinder(H + 2, 0.5).translate([MIC_X, 0, 0])
    shell = top_detail(shell)

    # lid: the bottom slice of the body plus a thin lip that slides inside the shell
    plate = body ^ bottom
    lo = rrect(CAV_L - 2 * CLEAR, CAV_W - 2 * CLEAR, max(r - WALL - CLEAR, 0.8), LIP, LID - 0.01)
    li = rrect(CAV_L - 2 * CLEAR - 2.0, CAV_W - 2 * CLEAR - 2.0, max(r - WALL - 1.2, 0.6), LIP + 0.2, LID - 0.1)
    lid = plate + (lo - li)
    return shell, lid


def pinhole(shell):
    return shell - Manifold.cylinder(H + 2, 0.5).translate([BOARD_X, -5.0, 0])


def slit(shell):
    s = Manifold.batch_hull([Manifold.cylinder(H + 2, 0.45).translate([x, -5.0, 0]) for x in (BOARD_X - 4, BOARD_X + 4)])
    return shell - s


DESIGNS = [
    # name,     plan corner r, bottom edge, top edge, top detail
    ("pebble",  6.0, 1.6, 3.0, pinhole),   # soft rectangle, flat top, single light dot
    ("capsule", 9.0, 2.0, 4.2, slit),      # rounder corners and edges, thin light slit
]


# --- output ---------------------------------------------------------------------------
def to_trimesh(m, color):
    mesh = m.to_mesh()
    t = trimesh.Trimesh(vertices=np.asarray(mesh.vert_properties)[:, :3], faces=np.asarray(mesh.tri_verts), process=True)
    t.visual.face_colors = color
    return t


def strap_preview():
    """Ghost strap for the pictures only: shows it leaves the pod level, not from underneath."""
    parts = []
    for sx in (-1, 1):
        x_bar = sx * (L / 2 + SLOT + BAR / 2)
        parts.append(Manifold.cube([22, STRAP_W - 0.6, 1.6], center=True).translate([x_bar + sx * 11, 0, 1.0]))
    return parts[0] + parts[1]


def render(parts, path, title, views):
    import matplotlib
    matplotlib.use("Agg")
    import matplotlib.pyplot as plt
    from mpl_toolkits.mplot3d.art3d import Poly3DCollection
    fig = plt.figure(figsize=(6 * len(views), 4.2), dpi=110, facecolor="#F4F2EF")
    light = np.array([-0.35, -0.55, 0.75]); light /= np.linalg.norm(light)
    for k, (label, elev, azim) in enumerate(views):
        ax = fig.add_subplot(1, len(views), k + 1, projection="3d"); ax.set_facecolor("#F4F2EF")
        allv = []
        for t, base, alpha in parts:
            tri = t.vertices[t.faces]
            n = t.face_normals
            diff = np.clip(n @ light, 0, 1)
            view = np.array([np.cos(np.radians(elev)) * np.cos(np.radians(azim)),
                             np.cos(np.radians(elev)) * np.sin(np.radians(azim)), np.sin(np.radians(elev))])
            half = light + view; half /= np.linalg.norm(half)
            spec = np.clip(n @ half, 0, 1) ** 40
            col = np.outer(0.35 + 0.65 * diff, np.array(base) / 255.0) + spec[:, None] * 0.35
            pc = Poly3DCollection(tri, facecolors=np.clip(col, 0, 1), edgecolor="none", linewidths=0, alpha=alpha)
            ax.add_collection3d(pc); allv.append(t.vertices)
        v = np.vstack(allv); c = (v.max(0) + v.min(0)) / 2; s = (v.max(0) - v.min(0)).max() / 2 * 0.52
        ax.set_xlim(c[0] - s, c[0] + s); ax.set_ylim(c[1] - s, c[1] + s); ax.set_zlim(c[2] - s, c[2] + s)
        ax.view_init(elev=elev, azim=azim); ax.set_axis_off(); ax.set_box_aspect([1, 1, 1])
        ax.set_title(label, color="#6E655E", fontsize=11)
    fig.suptitle(title, color="#111111", fontsize=15, y=1.06)
    fig.savefig(path, facecolor=fig.get_facecolor(), bbox_inches="tight"); plt.close(fig)


if __name__ == "__main__":
    SHELL_C, LID_C, STRAP_C = (22, 22, 24), (34, 34, 36), (95, 95, 100)
    strap = to_trimesh(strap_preview(), STRAP_C + (255,))
    views = [("top", 30, -60), ("side: lugs level with the pod", 2, -90), ("underside", -35, -60)]
    pngs = []
    for name, r, rb, rt, detail in DESIGNS:
        shell, lid = make(name, r, rb, rt, detail)
        ts, tl = to_trimesh(shell, SHELL_C + (255,)), to_trimesh(lid, LID_C + (255,))
        ts.export(os.path.join(OUT, f"{name}_shell.stl")); tl.export(os.path.join(OUT, f"{name}_lid.stl"))
        trimesh.Scene([ts, tl]).export(os.path.join(OUT, f"{name}.glb"))
        total = L + 2 * (SLOT + BAR)
        p = os.path.join(OUT, f"{name}.png"); pngs.append(p)
        render([(ts, SHELL_C, 1.0), (tl, LID_C, 1.0), (strap, STRAP_C, 0.55)], p,
               f"Ezo pod · {name} · {L:.1f} × {W:.1f} × {H:.1f} mm  ({total:.1f} mm with lugs)", views)
        print(name, "shell watertight:", ts.is_watertight, "lid watertight:", tl.is_watertight,
              "size:", np.round(ts.bounds[1] - ts.bounds[0], 2))
    from PIL import Image
    ims = [Image.open(p) for p in pngs]
    sheet = Image.new("RGB", (max(i.width for i in ims), sum(i.height for i in ims)), (244, 242, 239))
    y = 0
    for i in ims:
        sheet.paste(i, (0, y)); y += i.height
    sheet.save(os.path.join(OUT, "sheet.png"))

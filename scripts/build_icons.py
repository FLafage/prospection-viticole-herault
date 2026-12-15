import os
from PIL import Image, ImageDraw

os.makedirs("icons", exist_ok=True)

BG = "#6B1D2F"
WHITE = "#FFFFFF"
GOLD = "#E6C27A"


def draw_png(size, path):
    scale = 4
    s = 512 * scale
    img = Image.new("RGB", (s, s), BG)
    d = ImageDraw.Draw(img)

    # Tige et feuille dorées
    d.line(
        [(256 * scale, 182 * scale), (256 * scale, 146 * scale), (274 * scale, 124 * scale)],
        fill=GOLD,
        width=16 * scale,
        joint="curve",
    )
    d.polygon(
        [
            (262 * scale, 152 * scale),
            (296 * scale, 130 * scale),
            (332 * scale, 144 * scale),
            (294 * scale, 166 * scale),
        ],
        fill=GOLD,
    )

    # Grappe stylisée en silhouette de repère GPS (4-3-2-1)
    r = 27 * scale
    rows = [
        (212, [166, 226, 286, 346]),
        (262, [196, 256, 316]),
        (312, [226, 286]),
        (362, [256]),
    ]
    for y, xs in rows:
        for x in xs:
            cx, cy = x * scale, y * scale
            d.ellipse([cx - r, cy - r, cx + r, cy + r], fill=WHITE)

    img = img.resize((size, size), Image.LANCZOS)
    img.save(path, "PNG", optimize=True)


for sz in (180, 192, 512):
    draw_png(sz, f"icons/icon-{sz}.png")

svg = f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <rect width="512" height="512" rx="108" fill="{BG}"/>
  <path d="M256 182 V146 L274 124" fill="none" stroke="{GOLD}" stroke-width="16" stroke-linecap="round" stroke-linejoin="round"/>
  <polygon points="262,152 296,130 332,144 294,166" fill="{GOLD}"/>
  <g fill="{WHITE}">
    <circle cx="166" cy="212" r="27"/><circle cx="226" cy="212" r="27"/><circle cx="286" cy="212" r="27"/><circle cx="346" cy="212" r="27"/>
    <circle cx="196" cy="262" r="27"/><circle cx="256" cy="262" r="27"/><circle cx="316" cy="262" r="27"/>
    <circle cx="226" cy="312" r="27"/><circle cx="286" cy="312" r="27"/>
    <circle cx="256" cy="362" r="27"/>
  </g>
</svg>"""

with open("icons/icon.svg", "w", encoding="utf-8") as f:
    f.write(svg)

print("Icônes générées :", sorted(os.listdir("icons")))
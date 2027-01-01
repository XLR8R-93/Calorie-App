"""Draws the app icon: an open ring on green. Run: python3 scripts/make_icons.py"""
from PIL import Image, ImageDraw

S = 2048
img = Image.new("RGB", (S, S), "#0a7d22")
d = ImageDraw.Draw(img)
box, w = (S * 0.21, S * 0.21, S * 0.79, S * 0.79), int(S * 0.095)
d.arc(box, 0, 360, fill="#3c9a50", width=w)
d.arc(box, -90, 170, fill="#ffffff", width=w)
import math
r = S * 0.29 - w / 2
for a in (-90, 170):
    x, y = S / 2 + r * math.cos(math.radians(a)), S / 2 + r * math.sin(math.radians(a))
    d.ellipse((x - w / 2, y - w / 2, x + w / 2, y + w / 2), fill="#ffffff")
for name, size in (("apple-touch-icon", 180), ("icon-192", 192), ("icon-512", 512)):
    img.resize((size, size), Image.LANCZOS).save(f"public/{name}.png", optimize=True)

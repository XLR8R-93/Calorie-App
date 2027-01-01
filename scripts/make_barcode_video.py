"""Draws a slightly tilted, noisy EAN-13 barcode as a camera feed for the scanner test."""
import sys
from PIL import Image, ImageDraw, ImageFilter

CODE = "9300000000019"
L = ["0001101", "0011001", "0010011", "0111101", "0100011", "0110001", "0101111", "0111011", "0110111", "0001011"]
PARITY = ["LLLLLL", "LLGLGG", "LLGGLG", "LLGGGL", "LGLLGG", "LGGLLG", "LGGGLL", "LGLGLG", "LGLGGL", "LGGLGL"]
inv = lambda s: "".join("10"[int(c)] for c in s)
bits = "101"
for d, p in zip(CODE[1:7], PARITY[int(CODE[0])]):
    bits += L[int(d)] if p == "L" else inv(L[int(d)])[::-1]
bits += "01010" + "".join(inv(L[int(d)]) for d in CODE[7:]) + "101"

img = Image.new("RGB", (1280, 720), "#b9a58a")
tag = Image.new("RGB", (460, 240), "white")
d = ImageDraw.Draw(tag)
for i, b in enumerate(bits):
    if b == "1":
        d.rectangle((40 + i * 4, 30, 43 + i * 4, 210), fill="#151515")
tag = tag.rotate(7, expand=True, fillcolor="#b9a58a", resample=Image.BICUBIC)
img.paste(tag, ((1280 - tag.width) // 2, (720 - tag.height) // 2))
img = Image.blend(img.filter(ImageFilter.GaussianBlur(0.8)), Image.effect_noise(img.size, 60).convert("RGB"), 0.12)
with open(sys.argv[1], "wb") as f:
    for _ in range(3):
        img.save(f, "JPEG", quality=85)

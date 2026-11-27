"""Generates the two seeded payment screenshots used by the demo (clearly marked SIMULATED)."""
from PIL import Image, ImageDraw, ImageFont
import os

OUT = os.path.join(os.path.dirname(__file__), "..", "public", "demo")
SANS = "/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf"
BOLD = "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf"

def font(p, s): return ImageFont.truetype(p, s)

def shot(name, amount, trx, sender, to, when):
    W, H = 540, 960
    im = Image.new("RGB", (W, H), "#F4F4F5")
    d = ImageDraw.Draw(im)
    d.rectangle([0, 0, W, 150], fill="#3F3F46")
    d.text((32, 40), "bKash  ·  Send Money", font=font(BOLD, 34), fill="white")
    d.text((32, 92), "SIMULATED DEMO RECEIPT", font=font(SANS, 22), fill="#E4E4E7")
    d.ellipse([W/2-48, 190, W/2+48, 286], fill="#16A34A")
    d.line([(W/2-22, 238), (W/2-6, 256), (W/2+26, 220)], fill="white", width=8)
    d.text((W/2, 320), "Send Money Successful", font=font(BOLD, 30), fill="#18181B", anchor="mm")
    rows = [("Amount", f"Tk {amount:,}"), ("Transaction ID", trx), ("To", to), ("From", sender), ("Time", when), ("Fee", "Tk 0.00")]
    y = 380
    for k, v in rows:
        d.text((40, y), k, font=font(SANS, 24), fill="#71717A")
        d.text((W-40, y), v, font=font(BOLD, 28), fill="#18181B", anchor="ra")
        y += 64
        d.line([(40, y-14), (W-40, y-14)], fill="#E4E4E7", width=2)
    d.text((W/2, H-60), "Jhuri demo · not a real transaction", font=font(SANS, 20), fill="#A1A1AA", anchor="mm")
    im.save(os.path.join(OUT, name), optimize=True)

shot("bkash-paid-1920.png", 1920, "CK72HZ9QW4", "01712345678", "Rina's Saree Ghor", "27/11/2026 14:32")
shot("bkash-paid-1500.png", 1500, "DM48PQ2XT7", "01919876543", "Rina's Saree Ghor", "26/11/2026 19:05")
print("ok")

"""Builds AppIcon-Dev.appiconset from AppIcon.appiconset: same icons with a
"DEV" banner across the bottom. Re-run after changing the prod icon:
  python scripts/ios/make_dev_icon.py apps/mobile/ios/Runner/Assets.xcassets
Needs Pillow."""
import os, shutil, sys
from PIL import Image, ImageDraw, ImageFont

assets = sys.argv[1]
src = os.path.join(assets, 'AppIcon.appiconset')
dst = os.path.join(assets, 'AppIcon-Dev.appiconset')
os.makedirs(dst, exist_ok=True)
shutil.copy(os.path.join(src, 'Contents.json'), os.path.join(dst, 'Contents.json'))

def font(px):
    for name in ('arialbd.ttf', 'Arial Bold.ttf', 'DejaVuSans-Bold.ttf', 'Helvetica.ttc'):
        try:
            return ImageFont.truetype(name, px)
        except OSError:
            pass
    return ImageFont.load_default()

big = Image.open(os.path.join(src, 'Icon-App-1024x1024@1x.png')).convert('RGB')
W = big.size[0]
d = ImageDraw.Draw(big)
band = int(W * 0.26)
d.rectangle([0, W - band, W, W], fill=(37, 99, 235))
f = font(int(band * 0.72))
text = 'DEV'
l, t, r, b = d.textbbox((0, 0), text, font=f)
d.text(((W - (r - l)) / 2 - l, W - band + (band - (b - t)) / 2 - t), text, font=f, fill='white')

for fn in os.listdir(src):
    if fn.endswith('.png'):
        size = Image.open(os.path.join(src, fn)).size
        big.resize(size, Image.LANCZOS).save(os.path.join(dst, fn))

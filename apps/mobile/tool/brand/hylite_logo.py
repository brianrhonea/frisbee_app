"""Draws the Hylite logo -- the owner's bladed italic H, white on indigo
(#3928C8) -- and writes every app icon from it.

The H is the owner's SVG path (viewBox 0 0 210 142, drawn at translate(10 10)):
see HYLITE_H below. The same path is drawn in the app by
lib/ui/core/ui/hylite_mark.dart and on the website by components/HyliteMark.tsx;
keep them in step if the shape changes.

Run from apps/mobile (needs Pillow: `pip install pillow`):

    python tool/brand/hylite_logo.py

It overwrites assets/brand/hylite_logo.png, the Android and iOS launcher
icons, the launch-screen images (a transparent iOS LaunchImage, the Android
12+ splash icon: the periwinkle H) and the website's logo and favicon
(apps/web/public and firebase/hosting).

The launch screens are the intro's dark background (#0E0F14) and nothing
else, so the first frame of the in-app intro matches them exactly.
"""
import json
import os

from PIL import Image, ImageDraw

INDIGO = (57, 40, 200)  # #3928C8
WHITE = (255, 255, 255)

# The owner's path: M0 120 L52 28 ... Z, a single polygon.
HYLITE_H = [(0, 120), (52, 28), (94, 12), (72, 49), (145, 46), (130, 40),
            (148, 10), (190, 0), (132, 103), (88, 122), (112, 78), (35, 78),
            (55, 86), (42, 106)]
H_W, H_H = 190, 122  # the path's bounds

S = 4  # supersampling


def draw(size=1024, width_frac=0.70):
    """The icon: an indigo square with the white H centred, [width_frac] of
    the width."""
    W = size * S
    img = Image.new('RGB', (W, W), INDIGO)
    k = W * width_frac / H_W
    ox = (W - H_W * k) / 2
    oy = (W - H_H * k) / 2
    pts = [(ox + x * k, oy + y * k) for x, y in HYLITE_H]
    ImageDraw.Draw(img).polygon(pts, fill=WHITE)
    return img.resize((size, size), Image.LANCZOS)


def rounded(img, radius_frac=0.2237):
    """Transparent corners, like a desktop app icon."""
    size = img.size[0]
    m = Image.new('L', (size * S, size * S), 0)
    ImageDraw.Draw(m).rounded_rectangle(
        [0, 0, size * S - 1, size * S - 1], radius=size * S * radius_frac,
        fill=255)
    m = m.resize((size, size), Image.LANCZOS)
    out = img.convert('RGBA')
    out.putalpha(m)
    return out


PERIWINKLE = '#A9A3FF'


def launch_assets():
    """The iOS LaunchImage (transparent; the storyboard is the dark
    background) and the Android 12+ splash icon (the H, periwinkle, inside
    the 192 dp circle the system shows of a 288 dp icon)."""
    ios = 'ios/Runner/Assets.xcassets/LaunchImage.imageset'
    for name, px in [('LaunchImage.png', 1), ('LaunchImage@2x.png', 2),
                     ('LaunchImage@3x.png', 3)]:
        Image.new('RGBA', (px, px), (0, 0, 0, 0)).save(
            os.path.join(ios, name))
    k = 112 / H_W
    ox, oy = (288 - H_W * k) / 2, (288 - H_H * k) / 2
    path = ' '.join(
        ('M' if i == 0 else 'L') + f'{ox + x * k:.2f},{oy + y * k:.2f}'
        for i, (x, y) in enumerate(HYLITE_H)) + ' Z'
    with open('android/app/src/main/res/drawable/splash_icon.xml', 'w',
              encoding='utf-8', newline='\n') as f:
        f.write(f'''<?xml version="1.0" encoding="utf-8"?>
<!-- Written by tool/brand/hylite_logo.py: the Hylite H for the Android 12+
     splash screen. -->
<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="288dp"
    android:height="288dp"
    android:viewportWidth="288"
    android:viewportHeight="288">
    <path
        android:fillColor="{PERIWINKLE}"
        android:pathData="{path}" />
</vector>
''')


def main():
    square = draw(1024)
    corners = rounded(square, 0.18)

    # In-app logo (the app rounds its corners itself).
    square.save('assets/brand/hylite_logo.png')

    # iOS: full-bleed squares, no transparency; iOS rounds them.
    ios = 'ios/Runner/Assets.xcassets/AppIcon.appiconset'
    with open(os.path.join(ios, 'Contents.json'), encoding='utf-8') as f:
        images = json.load(f)['images']
    for i in images:
        points = float(i['size'].split('x')[0])
        px = round(points * int(i['scale'].rstrip('x')))
        square.resize((px, px), Image.LANCZOS).save(
            os.path.join(ios, i['filename']))

    # Android launcher icons.
    for folder, px in [('mdpi', 48), ('hdpi', 72), ('xhdpi', 96),
                       ('xxhdpi', 144), ('xxxhdpi', 192)]:
        corners.resize((px, px), Image.LANCZOS).save(
            f'android/app/src/main/res/mipmap-{folder}/ic_launcher.png')

    # Website: logo (pages round its corners) and favicon.
    for site in ('../web/public', '../../firebase/hosting'):
        square.resize((256, 256), Image.LANCZOS).save(f'{site}/logo.png')
        corners.resize((64, 64), Image.LANCZOS).save(f'{site}/favicon.png')
    launch_assets()
    print('Wrote the logo, every app icon and the website icons.')


if __name__ == '__main__':
    main()

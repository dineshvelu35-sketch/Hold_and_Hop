#!/usr/bin/env python3
"""Makes every size of the logo from one picture: web/art/logo.png.

The picture is used as it is. Nothing is redrawn. This script only:
  - shrinks it for the app icons (web and Android),
  - lifts the logo off its teal backdrop, for the two places that need a see-through
    version: the title on the game's home screen, and Android's "adaptive" icon, where the
    launcher cuts the icon into a circle or a rounded square and would otherwise chop the logo.

Run it again whenever logo.png changes:   python3 web/tools/make-logo.py
Needs: pip install pillow numpy scipy
"""
import os
import numpy as np
from PIL import Image
from scipy import ndimage as ndi

ROOT = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..'))
SRC = os.path.join(ROOT, 'web/art/logo.png')
RES = os.path.join(ROOT, 'android/app/src/main/res')


def cut_out(im):
    """Returns the logo as RGBA with the backdrop gone. The soft shadow under the tile is kept as see-through black."""
    rgb = np.asarray(im.convert('RGB')).astype(np.float32)
    hsv = np.asarray(im.convert('HSV')).astype(np.float32)
    h, s, v = hsv[..., 0], hsv[..., 1], hsv[..., 2]
    # the backdrop's own colour, read from the picture's border
    edge = np.concatenate([hsv[:6].reshape(-1, 3), hsv[-6:].reshape(-1, 3), hsv[:, :6].reshape(-1, 3), hsv[:, -6:].reshape(-1, 3)])
    h0, v0 = np.median(edge[:, 0]), np.median(edge[:, 2])
    # backdrop, its lighter leaf shapes and the darker shadow all share one hue
    teal = (np.abs(h - h0) <= 7) & (s >= 55)
    lab, _ = ndi.label(teal)
    touching = np.unique(np.concatenate([lab[0], lab[-1], lab[:, 0], lab[:, -1]]))
    back = np.isin(lab, touching[touching > 0])
    logo = ~back
    logo = ndi.binary_opening(logo, iterations=1)           # drop stray specks
    lab2, n = ndi.label(logo)
    if n:                                                    # and anything tiny that is not part of the logo
        sizes = ndi.sum(logo, lab2, range(1, n + 1))
        logo = np.isin(lab2, [i + 1 for i, sz in enumerate(sizes) if sz >= 40])
    # soft edge: pull the edge in a touch, so no teal rim comes along
    depth = ndi.distance_transform_edt(logo)
    a_logo = np.clip((depth - 0.7) / 1.4, 0, 1)
    # colours right at the edge are mixed with the backdrop: take them from just inside instead
    inner = depth >= 2.6
    idx = ndi.distance_transform_edt(~inner, return_distances=False, return_indices=True)
    clean = rgb[idx[0], idx[1]]
    colour = np.where((depth < 2.6)[..., None], clean, rgb)
    # shadow: wherever the backdrop is darker than normal, keep that much black
    a_shadow = np.where(logo, 0, np.clip(1 - v / v0, 0, 1))
    a_shadow = np.where(a_shadow < 0.03, 0, a_shadow)
    a_shadow = ndi.gaussian_filter(a_shadow, 1.0) * (~logo)
    alpha = a_logo + a_shadow * (1 - a_logo)
    out_rgb = colour * (a_logo / np.maximum(alpha, 1e-6))[..., None]
    out = np.dstack([np.clip(out_rgb, 0, 255), alpha * 255]).astype(np.uint8)
    backdrop = tuple(int(x) for x in np.median(rgb[back & (np.abs(v - v0) < 3)], axis=0))
    return Image.fromarray(out, 'RGBA'), backdrop


def main():
    im = Image.open(SRC).convert('RGB')
    assert im.width == im.height, 'logo.png should be square'
    # 1. the icons that show the whole picture, backdrop and all
    for size, path in [(512, 'web/public/icon-512.png'), (192, 'web/public/icon-192.png'),
                       (48, 'mipmap-mdpi'), (72, 'mipmap-hdpi'), (96, 'mipmap-xhdpi'), (144, 'mipmap-xxhdpi'), (192, 'mipmap-xxxhdpi')]:
        out = os.path.join(ROOT, path) if path.endswith('.png') else os.path.join(RES, path, 'ic_launcher.png')
        im.resize((size, size), Image.LANCZOS).save(out)
        print('wrote', os.path.relpath(out, ROOT))

    cut, backdrop = cut_out(im)
    box = cut.getbbox()
    # 2. the title on the home screen
    title = cut.crop(box)
    w = 640                                                        # shown about 210 wide, so this is 3x
    title = title.resize((w, round(title.height * w / title.width)), Image.LANCZOS)
    out = os.path.join(ROOT, 'web/art/logo-title.webp')             # web/build.mjs puts this inside the page
    title.save(out, 'WEBP', quality=88, alpha_quality=100, method=6)
    print('wrote', os.path.relpath(out, ROOT), title.size, os.path.getsize(out) // 1024, 'KB')

    # 3. Android adaptive icon: the logo on a clear layer, small enough that a round launcher does not cut it
    a = np.asarray(cut)[..., 3] > 40
    ys, xs = np.nonzero(a)
    cx, cy = (xs.min() + xs.max()) / 2, (ys.min() + ys.max()) / 2
    reach = np.sqrt((xs - cx) ** 2 + (ys - cy) ** 2).max()       # the farthest the logo gets from its middle
    fg = 432                                                       # 108dp at xxxhdpi
    safe = fg * 33.5 / 108                                         # the launcher always shows a circle of 33dp radius; 0.5 to spare
    k = safe / reach
    layer = Image.new('RGBA', (fg, fg), (0, 0, 0, 0))
    small = cut.resize((round(cut.width * k), round(cut.height * k)), Image.LANCZOS)
    layer.alpha_composite(small, (round(fg / 2 - cx * k), round(fg / 2 - cy * k)))
    out = os.path.join(RES, 'drawable-xxxhdpi/ic_launcher_fg.png')
    layer.save(out)
    print('wrote', os.path.relpath(out, ROOT), 'scale %.3f' % k)
    print('backdrop colour for ic_launcher_bg: #%02x%02x%02x' % backdrop)
    return cut


if __name__ == '__main__':
    main()

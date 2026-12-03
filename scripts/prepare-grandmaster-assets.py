"""Builds the Grand Master Rare card layers from the source PNGs (needs Pillow and numpy).
Usage: python scripts/prepare-grandmaster-assets.py <source-folder>"""
import hashlib, json, sys
from pathlib import Path
import numpy as np
from PIL import Image

root = Path(__file__).resolve().parent.parent
src = Path(sys.argv[1])
out = root / 'public/card-creator/grandmaster'
out.mkdir(parents=True, exist_ok=True)
W, H = 813, 1185
assets = {}

def load(name):
    return Image.open(src / f'{name}.png').convert('RGBA')

def trimmed(name):
    image = load(name)
    return image.crop(image.getchannel('A').point(lambda v: 255 if v > 8 else 0).getbbox())

def save(key, image, left=0, top=0):
    path = out / f'{key}.png'
    image.save(path, optimize=True)
    assets[f'gm-{key}'] = {'url': f'/card-creator/grandmaster/{key}.png', 'bounds': [left, top, left + image.width, top + image.height],
                           'z': 0, 'opacity': 1, 'sha256': hashlib.sha256(path.read_bytes()).hexdigest()}

for name in ['dark', 'divine', 'earth', 'fire', 'light', 'spell', 'trap', 'water', 'wind']:
    save(name, trimmed(name).resize((74, 74), Image.LANCZOS), 680, 56)
save('star', trimmed('star-white').resize((49, 49), Image.LANCZOS))
save('artbox', load('overframe-rainbow-artbox'))
# Full-card layer, already in position.
save('textbox', load('overframe-rainbow-textbox'))

# Rainbow glyphs: multiply the hieroglyph border by the rainbow ring's colours (black stays black).
glyphs = np.array(load('overframe-cardbox').resize((W, H), Image.LANCZOS)).astype(float)
ring = np.array(load('overframe-rainbow-border')).astype(float)
ys = np.clip(np.arange(H), 12, H - 13)
xs = np.clip(np.arange(W), 12, W - 13)
yy, xx = np.meshgrid(np.arange(H), np.arange(W), indexing='ij')
# Each pixel takes the colour from the middle of the nearest side of the ring.
side = np.argmin(np.stack([yy, H - 1 - yy, xx, W - 1 - xx]), axis=0)
sy = np.choose(side, [np.full_like(yy, 12), np.full_like(yy, H - 13), ys[yy], ys[yy]])
sx = np.choose(side, [xs[xx], xs[xx], np.full_like(xx, 12), np.full_like(xx, W - 13)])
glyphs[:, :, :3] *= ring[sy, sx, :3] / 255
save('border', Image.fromarray(glyphs.round().astype(np.uint8), 'RGBA'))

(root / 'lib/card-creator/grandmaster.json').write_text(json.dumps({'assets': assets}, indent=2) + '\n')
print(len(assets), 'assets written')

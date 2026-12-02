"""Builds every Plik logo file from one drawing. Run: python3 design/logo/build.py (needs rsvg-convert)."""
import math, os, subprocess

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
ROYAL, NAVY, MID, SKY, FROST, NIGHT = '#334eac', '#081f5c', '#1c3a8f', '#7096d1', '#e7f1ff', '#040f30'

# The mark: one paperclip wire (26 units wide, round ends) bent into a p, on a 256 grid. Outlined, no strokes.
CLIP = ('M63 215V93A65 65 0 0 1 193 93V135A46 46 0 0 1 101 135V85A13 13 0 0 1 127 85V135'
        'A20 20 0 0 0 167 135V93A39 39 0 0 0 89 93V215A13 13 0 0 1 63 215Z')
BOX = (63, 28, 130, 200)  # tight bounds of CLIP


def capsule(x1, y1, x2, y2, h=13):
    a = math.atan2(y2 - y1, x2 - x1)
    nx, ny = -math.sin(a) * h, math.cos(a) * h
    f = lambda v: f'{v:.2f}'.rstrip('0').rstrip('.')
    return (f'M{f(x1+nx)} {f(y1+ny)}L{f(x2+nx)} {f(y2+ny)}A{h} {h} 0 0 0 {f(x2-nx)} {f(y2-ny)}'
            f'L{f(x1-nx)} {f(y1-ny)}A{h} {h} 0 0 0 {f(x1+nx)} {f(y1+ny)}Z')


# "lik" drawn with the same wire, so the clip is the wordmark's p.
LIK = ''.join([capsule(236, -20, 236, 168), capsule(290, 41, 290, 168), capsule(344, -20, 344, 168),
               capsule(344, 128, 408, 41), capsule(366, 98, 412, 168)])
DOT = '<circle cx="290" cy="-4" r="17"/>'
WIDE = (40, -50, 400, 296)


def svg(view, body, size=None, title='Plik'):
    w, h = (size, size) if size else (view[2], view[3])
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{" ".join(map(str, view))}" width="{w}" height="{h}" role="img">'
            f'<title>{title}</title>{body}</svg>\n')


def mark(color):
    return f'<path fill="{color}" d="{CLIP}"/>'


GRAD = (f'<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="{NAVY}"/>'
        f'<stop offset=".55" stop-color="{MID}"/><stop offset="1" stop-color="{ROYAL}"/></linearGradient></defs>')
BG = GRAD + '<rect width="256" height="256" fill="url(#g)"/>'


def tile(size, scale):
    """Square app-icon art: the app's hero gradient with a white clip. iOS and Android round the corners themselves."""
    return svg((0, 0, 256, 256), BG + f'<g transform="translate(128 128) scale({scale}) translate(-128 -128)">{mark("#fff")}</g>', size)


def centered(size, scale, color):
    return svg((0, 0, 256, 256), f'<g transform="translate(128 128) scale({scale}) translate(-128 -128)">{mark(color)}</g>', size)


def write(path, text):
    with open(path, 'w') as f:
        f.write(text)


def png(src, out, w, h=None):
    subprocess.run(['rsvg-convert', '-w', str(w), '-h', str(h or w), '-o', out, src], check=True)


masters = {
    'plik-symbol.svg': svg(BOX, mark(ROYAL)),
    'plik-symbol-black.svg': svg(BOX, mark('#000')),
    'plik-symbol-white.svg': svg(BOX, mark('#fff')),
    'plik-logo.svg': svg(WIDE, mark(ROYAL) + f'<g fill="{ROYAL}"><path d="{LIK}"/>{DOT}</g>'),
    'plik-logo-black.svg': svg(WIDE, mark('#000') + f'<g fill="#000"><path d="{LIK}"/>{DOT}</g>'),
    'plik-logo-white.svg': svg(WIDE, mark('#fff') + f'<g fill="#fff"><path d="{LIK}"/>{DOT}</g>'),
    'plik-app-icon.svg': tile(1024, 0.72),
}
for name, text in masters.items():
    write(os.path.join(HERE, name), text)

# App assets (see app.json).
img = os.path.join(ROOT, 'assets', 'images')
tmp = os.path.join(HERE, '.tmp')
os.makedirs(tmp, exist_ok=True)
jobs = [
    ('icon.png', tile(1024, 0.72), 1024),
    ('android-icon-background.png', svg((0, 0, 256, 256), BG, 512), 512),
    ('android-icon-foreground.png', centered(512, 0.46, '#fff'), 512),
    ('android-icon-monochrome.png', centered(432, 0.46, '#000'), 432),
    ('favicon.png', tile(48, 0.8), 48),
]
for name, text, size in jobs:
    src = os.path.join(tmp, name + '.svg')
    write(src, text)
    png(src, os.path.join(img, name), size)
for name, color in (('splash-icon.png', ROYAL), ('splash-icon-dark.png', SKY)):
    src = os.path.join(tmp, name + '.svg')
    write(src, svg(BOX, mark(color)))
    png(src, os.path.join(img, name), 390, 600)

# iOS 26 icon (Icon Composer): royal fill, white clip as the glass layer.
ios = os.path.join(ROOT, 'assets', 'expo.icon', 'Assets')
for f in os.listdir(ios):
    os.remove(os.path.join(ios, f))
# Tight layer, centred by Icon Composer: the clip is 600 of the icon's 1024 points tall.
write(os.path.join(ios, 'clip.svg'), svg(BOX, mark('#fff')).replace('width="130" height="200"', 'width="390" height="600"'))
for f in os.listdir(tmp):
    os.remove(os.path.join(tmp, f))
os.rmdir(tmp)
print('done')

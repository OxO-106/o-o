"""Cut KingHwa_OldSong (京華老宋体) into small woff2 pieces for the Paper look.

Run once when the character set changes; the output in public/fonts/kinghwa is committed.
  python -I scripts/make-font.py <path-to-KingHwa_OldSong.ttf>
Needs fontTools + brotli. Characters: ASCII/Latin-1, punctuation, kana, fullwidth forms, and every
Han character in GB2312 or Big5 level 1 (common Simplified + Traditional). The browser downloads only
the pieces whose unicode-range a page actually uses; anything missing falls back to the system serif.
"""
import sys, os, io
from fontTools.ttLib import TTFont
from fontTools import subset

SRC = sys.argv[1]
OUT = os.path.join(os.path.dirname(__file__), '..', 'public', 'fonts', 'kinghwa')
CHUNK = 300

font = TTFont(SRC)
cmap = font.getBestCmap()

def in_gb2312(ch):
    try:
        b = ch.encode('gb2312'); return len(b) == 2
    except UnicodeEncodeError:
        return False

def in_big5_l1(ch):
    try:
        b = ch.encode('big5')
    except UnicodeEncodeError:
        return False
    return len(b) == 2 and 0xA440 <= int.from_bytes(b, 'big') <= 0xC67E

base = set(range(0x20, 0x7F)) | set(range(0xA0, 0x100)) | set(range(0x2000, 0x2070)) | \
    set(range(0x2190, 0x2200)) | set(range(0x2500, 0x2580)) | set(range(0x25A0, 0x2700)) | \
    set(range(0x3000, 0x3100)) | set(range(0xFF00, 0xFFF0))
han = {cp for cp in range(0x4E00, 0xA000) if in_gb2312(chr(cp)) or in_big5_l1(chr(cp))}
cps = sorted(cp for cp in base | han if cp in cmap)

def ranges(cs):
    out, start, prev = [], None, None
    for c in cs:
        if start is None: start = prev = c
        elif c == prev + 1: prev = c
        else: out.append((start, prev)); start = prev = c
    if start is not None: out.append((start, prev))
    return ', '.join(f'U+{a:X}' if a == b else f'U+{a:X}-{b:X}' for a, b in out)

os.makedirs(OUT, exist_ok=True)
for f in os.listdir(OUT): os.remove(os.path.join(OUT, f))
groups = [[c for c in cps if c < 0x4E00]]
hanlist = [c for c in cps if c >= 0x4E00]
groups += [hanlist[i:i + CHUNK] for i in range(0, len(hanlist), CHUNK)]

css, total = [], 0
for i, g in enumerate(groups):
    opts = subset.Options(); opts.flavor = 'woff2'; opts.layout_features = ['*']; opts.name_IDs = ['*']
    s = subset.Subsetter(opts); f = TTFont(SRC); s.populate(unicodes=g); s.subset(f)
    name = f'kh-{i:02d}.woff2'; path = os.path.join(OUT, name)
    f.flavor = 'woff2'; f.save(path); total += os.path.getsize(path)
    css.append('@font-face{font-family:"KingHwa";font-display:swap;'
               f'src:url("./{name}") format("woff2");unicode-range:{ranges(g)}}}')
open(os.path.join(OUT, 'kinghwa.css'), 'w', encoding='utf-8').write('\n'.join(css) + '\n')
print(f'{len(groups)} pieces, {len(cps)} characters, {total/1e6:.1f} MB')

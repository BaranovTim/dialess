#!/usr/bin/env python3
"""Dialess submission video, round 2. Everything (video frames + audio mix) is built here.
  python3 build2.py            render all segments, audio, final -> ../out/dialess_v4.mp4
  python3 build2.py 7 12       re-render only those segments, then re-assemble
  python3 build2.py audio      only redo audio + mux
  python3 build2.py list       print timeline
"""
import os, sys, subprocess, math, json, warnings
from functools import lru_cache
import numpy as np
from PIL import Image, ImageDraw, ImageFont
import multiprocessing as mp
warnings.filterwarnings('ignore')

ROOT = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(ROOT, '..', 'my-files')
OUT = os.path.join(ROOT, '..', 'out')
SEGD = os.path.join(ROOT, 'segs2'); AUD = os.path.join(ROOT, 'aud'); SHOTS = os.path.join(ROOT, 'shots')
for d in (OUT, SEGD, AUD): os.makedirs(d, exist_ok=True)
W, H, FPS, SR = 1920, 1080, 30, 48000
S = 1.10
SF = '/System/Library/Fonts/SFNS.ttf'
WHITE = (255, 255, 255); GREY = (176, 176, 176); DIM = (120, 120, 120)
BLUE = (159, 208, 255); GREEN = (124, 220, 140); YELLOW = (255, 217, 90); RED = (255, 107, 107); ORANGE = (217, 119, 87)
INK = (12, 12, 12)

# ---------------------------------------------------------------- helpers
def clamp(x, a=0.0, b=1.0): return a if x < a else b if x > b else x
def eo(p): p = clamp(p); return 1 - (1 - p) ** 3
def eio(p): p = clamp(p); return 4 * p ** 3 if p < .5 else 1 - (-2 * p + 2) ** 3 / 2
def eback(p):
    p = clamp(p); c1 = 1.70158; c3 = c1 + 1
    return 1 + c3 * (p - 1) ** 3 + c1 * (p - 1) ** 2
def prog(t, t0, d): return clamp((t - t0) / d)

@lru_cache(None)
def font(size, weight='Bold'):
    f = ImageFont.truetype(SF, size)
    try: f.set_variation_by_name(weight)
    except Exception: pass
    return f

@lru_cache(None)
def T(text, size, weight='Bold', color=WHITE):
    f = font(size, weight); bb = f.getbbox(text)
    w = max(2, bb[2] - bb[0] + 4); h = int(size * 1.28)
    im = Image.new('RGBA', (w, h), (0, 0, 0, 0))
    ImageDraw.Draw(im).text((2 - bb[0], 0), text, font=f, fill=tuple(color) + (255,))
    return np.array(im)

@lru_cache(None)
def EMO(ch, size):
    try:
        f = ImageFont.truetype('/System/Library/Fonts/Apple Color Emoji.ttc', 160)
        im = Image.new('RGBA', (240, 240), (0, 0, 0, 0))
        ImageDraw.Draw(im).text((30, 30), ch, font=f, embedded_color=True)
        bb = im.getbbox()
        if not bb: raise ValueError
        im = im.crop(bb).resize((size, size), Image.LANCZOS)
        return np.array(im)
    except Exception:
        return RR(size, size, size // 2, BLUE + (255,))

@lru_cache(None)
def RR(w, h, r, fill=None, outline=None, ow=0):
    s = 2; im = Image.new('RGBA', (w * s, h * s), (0, 0, 0, 0))
    ImageDraw.Draw(im).rounded_rectangle([0, 0, w * s - 1, h * s - 1], r * s, fill=fill, outline=outline, width=ow * s)
    return np.array(im.resize((w, h), Image.LANCZOS))

def compose(w, h, items):
    im = Image.new('RGBA', (w, h), (0, 0, 0, 0))
    for arr, x, y in items:
        im.alpha_composite(Image.fromarray(arr), (int(x), int(y)))
    return np.array(im)

def blit(dst, src, x, y, a=1.0):
    if a <= 0.003: return
    x = int(round(x)); y = int(round(y))
    h, w = src.shape[:2]; HH, WW = dst.shape[:2]
    x0 = max(x, 0); y0 = max(y, 0); x1 = min(x + w, WW); y1 = min(y + h, HH)
    if x0 >= x1 or y0 >= y1: return
    s = src[y0 - y:y1 - y, x0 - x:x1 - x]; d = dst[y0:y1, x0:x1]
    if s.shape[2] == 3:
        if a >= 0.997: d[:] = s
        else:
            k = int(a * 256); d[:] = ((s.astype(np.uint16) * k + d.astype(np.uint16) * (256 - k)) >> 8).astype(np.uint8)
    else:
        al = s[..., 3:4].astype(np.uint16)
        if a < 0.997: al = (al * int(a * 256)) >> 8
        d[:] = ((s[..., :3].astype(np.uint16) * al + d.astype(np.uint16) * (255 - al)) // 255).astype(np.uint8)

def rise(dst, spr, x, y, t, t0, t1=1e9, d=0.45, dy=36):
    if t < t0 or t > t1: return
    p = eo((t - t0) / d); a = p
    if t1 - t < 0.22: a *= (t1 - t) / 0.22
    blit(dst, spr, x, y + dy * (1 - p), a)

def pop(dst, spr, x, y, t, t0, t1=1e9, d=0.42):
    if t < t0 or t > t1: return
    p = (t - t0) / d; a = min(1, p * 3)
    if t1 - t < 0.22: a *= (t1 - t) / 0.22
    if p < 1:
        k = 0.6 + 0.4 * eback(p); h, w = spr.shape[:2]; nw, nh = max(2, int(w * k)), max(2, int(h * k))
        s2 = np.asarray(Image.fromarray(spr).resize((nw, nh), Image.BILINEAR))
        blit(dst, s2, x + (w - nw) / 2, y + (h - nh) / 2, a)
    else: blit(dst, spr, x, y, a)

@lru_cache(None)
def BGA():
    bg = np.full((H, W, 3), 10, np.uint8)
    for dy in (0, 1):
        for dx in (0, 1): bg[20 + dy::40, 20 + dx::40] = 34
    return bg
def BG(t=0.0):
    o = int(t * 12) % 40
    return np.roll(BGA(), (o, o), (0, 1)) if o else BGA().copy()

@lru_cache(None)
def LOGO(size, color=WHITE):
    src = Image.open(os.path.join(ROOT, 'logo.svg.png')).convert('L').resize((size, size), Image.LANCZOS)
    im = Image.new('RGBA', (size, size), tuple(color) + (0,)); im.putalpha(src.point(lambda v: 255 - v))
    return np.array(im)

@lru_cache(None)
def chip(emo, text, size=38, accent=None):
    tx = T(text, size, 'Semibold'); e = EMO(emo, int(size * 1.25)) if emo else None
    padx = 26; hh = int(size * 2.1); ew = (e.shape[1] + 16) if emo else 0
    w = padx * 2 + ew + tx.shape[1]
    items = [(RR(w, hh, hh // 2, INK + (238,), (accent or (60, 60, 60)) + (255,), 2), 0, 0)]
    if emo: items.append((e, padx, (hh - e.shape[0]) // 2))
    items.append((tx, padx + ew, (hh - tx.shape[0]) // 2 + 2))
    return compose(w, hh, items)

@lru_cache(None)
def card(lines, pad=(40, 30), radius=28, accent=None, minw=0):
    """lines: tuple of (text,size,weight,color,gap)"""
    sprs = [T(t, s, w, c) for (t, s, w, c, g) in lines]
    tw = max(max(s.shape[1] for s in sprs), minw); th = sum(s.shape[0] + l[4] for s, l in zip(sprs, lines)) - lines[-1][4]
    w, h = tw + pad[0] * 2, th + pad[1] * 2
    items = [(RR(w, h, radius, INK + (238,), (accent or (60, 60, 60)) + (255,), 2), 0, 0)]
    y = pad[1]
    for s, l in zip(sprs, lines):
        items.append((s, pad[0], y)); y += s.shape[0] + l[4]
    return compose(w, h, items)

# ---------------------------------------------------------------- phone / demo
B = 36
@lru_cache(None)
def PHONE(name):
    im = Image.open(os.path.join(SHOTS, name + '.png')).convert('RGB')
    im = im.crop((0, 0, 1170, min(im.size[1], 2532)))
    w, h = im.size
    ph = Image.new('RGBA', (w + 2 * B, h + 2 * B), (0, 0, 0, 0))
    d = ImageDraw.Draw(ph); d.rounded_rectangle([0, 0, w + 2 * B - 1, h + 2 * B - 1], 190, fill=(28, 28, 30, 255), outline=(70, 70, 74, 255), width=5)
    m = Image.new('L', (w, h), 0); ImageDraw.Draw(m).rounded_rectangle([0, 0, w - 1, h - 1], 156, fill=255)
    ph.paste(im, (B, B), m)
    return ph

@lru_cache(None)
def shot_index():
    d = {}
    for f in os.listdir(SHOTS):
        if f.endswith('.png'):
            n = f[:-4]; d[n.split('_', 1)[1] if n[:3].isdigit() else n] = n
    return d
def SH(n): return shot_index()[n]

def lerp_cam(cam, t):
    if t <= cam[0][0]: return cam[0][1:]
    for (t0, *a), (t1, *b) in zip(cam, cam[1:]):
        if t0 <= t <= t1:
            p = eio((t - t0) / max(1e-6, t1 - t0)); return [x + (y - x) * p for x, y in zip(a, b)]
    return cam[-1][1:]

def demo(dst, t, shots, cam, ax=1380, ay=540, clipx=790):
    z, fx, fy = lerp_cam(cam, t); k = z / 3.0
    idx = 0
    for i, (ts, _) in enumerate(shots):
        if t >= ts: idx = i
    def draw(name, alpha):
        P = PHONE(SH(name)); pw, ph = P.size
        x0 = ax - (fx * 3 + B) * k; y0 = ay - (fy * 3 + B) * k
        vx0 = max(clipx, x0); vy0 = max(0, y0); vx1 = min(W, x0 + pw * k); vy1 = min(H, y0 + ph * k)
        vw, vh = int(vx1 - vx0), int(vy1 - vy0)
        if vw < 2 or vh < 2: return
        box = ((vx0 - x0) / k, (vy0 - y0) / k, (vx0 - x0 + vw) / k, (vy0 - y0 + vh) / k)
        im = P.resize((vw, vh), Image.BILINEAR, box=box, reducing_gap=2.0)
        blit(dst, np.asarray(im), int(vx0), int(vy0), alpha)
    ts, name = shots[idx]
    f = (t - ts) / 0.16
    if idx > 0 and f < 1:
        draw(shots[idx - 1][1], 1.0); draw(name, clamp(f))
    else: draw(name, 1.0)
    return lambda cx, cy: (ax + (cx - fx) * z, ay + (cy - fy) * z, z)

def ring(dst, tf, rect, color, t, t0, t1=1e9, clipx=790):
    if t < t0 or t > t1: return
    x, y, z = tf(rect[0], rect[1]); w, h = int(rect[2] * z), int(rect[3] * z)
    if w < 8 or h < 8 or x < clipx - 20: return
    pulse = 0.5 + 0.5 * math.sin((t - t0) * 6)
    m = 10 + int(6 * pulse)
    spr = RR((w + 2 * m) // 2 * 2, (h + 2 * m) // 2 * 2, int(16 * z / 2) + m, None, tuple(color) + (255,), 6)
    blit(dst, spr, x - m, y - m, min(1, (t - t0) / 0.25) * (0.75 + 0.25 * pulse))

def caption(dst, t, t0, t1, label, lines, sub=None, color=BLUE, x=90, y=150, size=76):
    if t < t0 or t > t1: return
    rise(dst, T(label, 28, 'Bold', color), x, y, t, t0, t1)
    blit(dst, RR(64, 6, 3, tuple(color) + (255,)), x, y + 48, prog(t, t0 + .1, .3) * (1 if t1 - t > .22 else (t1 - t) / .22))
    yy = y + 80
    for i, ln in enumerate(lines):
        rise(dst, T(ln, size), x, yy, t, t0 + 0.08 * (i + 1), t1); yy += int(size * 1.18)
    if sub:
        for j, sl in enumerate(sub if isinstance(sub, (list, tuple)) else [sub]):
            rise(dst, T(sl, 36, 'Regular', GREY), x, yy + 16 + 48 * j, t, t0 + 0.3 + 0.08 * j, t1)

@lru_cache(None)
def PIPM(): return RR(340, 340, 56, (255, 255, 255, 255))[..., 3]
def pip(dst, fr, t, t0=0.0, cx=1090, cy=500, sz=580, pos=(70, 680)):
    a = prog(t, t0, 0.3)
    if a <= 0 or fr is None: return
    x0 = int(clamp(cx - sz // 2, 0, W - sz)); y0 = int(clamp(cy - sz // 2, 0, H - sz))
    im = Image.fromarray(fr[y0:y0 + sz, x0:x0 + sz]).resize((340, 340), Image.BILINEAR)
    arr = np.dstack([np.asarray(im), PIPM()])
    blit(dst, RR(352, 352, 62, (255, 255, 255, 255)), pos[0] - 6, pos[1] - 6, a)
    blit(dst, arr, pos[0], pos[1], a)

PWID = 900
@lru_cache(None)
def PANEL():
    p = BGA()[:, :PWID].copy(); p[:, PWID - 3:] = 46
    return p
def split(fr, p):
    """slide a black info panel in from the left and push the camera frame right"""
    if p <= 0.002: return fr, -PWID
    dx = int(300 * p); out = np.empty_like(fr); out[:, dx:] = fr[:, :W - dx]
    px = int(-PWID * (1 - p)); out[:, :px + PWID] = PANEL()[:, -px:]
    return out, px

def livepill(dst, seg, t):
    gt = seg.g0 + seg.pre + t - LIVE0[0]
    if gt < 0: return
    a = prog(gt, 0, 0.4)
    blit(dst, RR(470, 66, 33, INK + (236,), (60, 60, 60, 255), 2), 1400, 50, a)
    if int(gt * 2) % 2 == 0: blit(dst, RR(18, 18, 9, RED + (255,)), 1424, 74, a)
    blit(dst, T('LIVE', 26, 'Bold', RED), 1452, 66, a)
    blit(dst, T('Picerija Bella', 26, 'Medium'), 1530, 66, a)
    blit(dst, T('%d:%02d' % (int(gt) // 60, int(gt) % 60), 26, 'Medium', GREY), 1790, 66, a)
LIVE0 = [1e9]

# ---------------------------------------------------------------- glyphs
@lru_cache(None)
def glyph(kind, size=96):
    s = 3; n = size * s; im = Image.new('RGBA', (n, n), (0, 0, 0, 0)); d = ImageDraw.Draw(im); c = n / 2
    if kind == 'twilio':
        d.ellipse([0, 0, n - 1, n - 1], fill=(242, 47, 70, 255)); r = n * .34
        d.ellipse([c - r, c - r, c + r, c + r], fill=(22, 22, 22, 255))
        for sx in (-1, 1):
            for sy in (-1, 1):
                q = n * .115; rr = n * .075
                d.ellipse([c + sx * q - rr, c + sy * q - rr, c + sx * q + rr, c + sy * q + rr], fill=(242, 47, 70, 255))
    elif kind == 'eleven':
        d.rounded_rectangle([0, 0, n - 1, n - 1], n * .22, fill=(245, 245, 245, 255))
        for sx in (-1, 1):
            d.rectangle([c + sx * n * .13 - n * .055, n * .24, c + sx * n * .13 + n * .055, n * .76], fill=(10, 10, 10, 255))
    elif kind == 'claude':
        d.rounded_rectangle([0, 0, n - 1, n - 1], n * .22, fill=ORANGE + (255,))
        for i in range(12):
            a = i * math.pi / 6; r1 = n * .06; r2 = n * (.36 if i % 2 == 0 else .29)
            d.line([c + r1 * math.cos(a), c + r1 * math.sin(a), c + r2 * math.cos(a), c + r2 * math.sin(a)], fill=(255, 250, 244, 255), width=int(n * .06))
    elif kind == 'web':
        d.rounded_rectangle([n * .04, n * .14, n * .96, n * .86], n * .08, outline=BLUE + (255,), width=int(n * .05))
        d.line([n * .04, n * .32, n * .96, n * .32], fill=BLUE + (255,), width=int(n * .05))
        for i in range(3): d.ellipse([n * (.13 + .09 * i), n * .2, n * (.18 + .09 * i), n * .25], fill=BLUE + (255,))
    elif kind in ('iphone', 'android'):
        col = (WHITE if kind == 'iphone' else GREEN) + (255,)
        d.rounded_rectangle([n * .26, n * .04, n * .74, n * .96], n * .1, outline=col, width=int(n * .05))
        if kind == 'iphone': d.rounded_rectangle([n * .41, n * .1, n * .59, n * .15], n * .02, fill=col)
        else: d.ellipse([n * .47, n * .09, n * .53, n * .15], fill=col)
    elif kind == 'telegram':
        d.ellipse([0, 0, n - 1, n - 1], fill=(42, 171, 238, 255))
        d.polygon([(n * .22, n * .5), (n * .78, n * .26), (n * .68, n * .76), (n * .5, n * .62), (n * .42, n * .72), (n * .4, n * .57)], fill=(255, 255, 255, 255))
        d.polygon([(n * .4, n * .57), (n * .7, n * .34), (n * .5, n * .62)], fill=(200, 228, 245, 255))
    elif kind == 'whatsapp':
        d.ellipse([0, 0, n - 1, n - 1], fill=(37, 211, 102, 255))
        d.ellipse([n * .2, n * .2, n * .8, n * .8], outline=(255, 255, 255, 255), width=int(n * .06))
        d.polygon([(n * .22, n * .82), (n * .27, n * .62), (n * .4, n * .75)], fill=(255, 255, 255, 255))
        d.line([(n * .38, n * .38), (n * .44, n * .52), (n * .56, n * .62), (n * .64, n * .6)], fill=(255, 255, 255, 255), width=int(n * .075), joint='curve')
    elif kind == 'person' or kind == 'person_on':
        col = (YELLOW if kind == 'person_on' else (70, 70, 70)) + (255,)
        d.ellipse([n * .3, n * .02, n * .7, n * .42], fill=col)
        d.rounded_rectangle([n * .16, n * .48, n * .84, n * 1.3], n * .3, fill=col)
    return np.array(im.resize((size, size), Image.LANCZOS))

# ---------------------------------------------------------------- segments
class Seg:
    def __init__(s, name, src=None, ranges=None, speed=1.0, pre=0.0, post=0.0, head=None, draw=None, dur=None, amb=0.0, hold_first=False, voice=True):
        s.name = name; s.src = src; s.ranges = ranges or []; s.speed = speed; s.pre = pre; s.post = post; s.head = head
        s.drawfn = draw; s.fixed = dur; s.amb = amb; s.hold_first = hold_first; s.voice = voice; s.g0 = 0.0; s.extra = []; s.sfx = []
        if head: s.pre = 0.6
    @property
    def srcdur(s): return sum(b - a for a, b in s.ranges) / s.speed
    @property
    def dur(s): return s.fixed if s.fixed else s.pre + s.srcdur + s.post
    def at(s, x):
        o = 0.0
        for a, b in s.ranges:
            if x <= b: return (o + max(0.0, x - a)) / s.speed
            o += b - a
        return o / s.speed

def heading(dst, t, num, title):
    """t = seconds since segment start (card is up from 0 to 1.0)"""
    if t > 1.0: return
    c = BG(t)
    blit(c, T(num, 150, 'Bold', BLUE), 180, 330 - 0, eo(prog(t, 0.0, 0.3)))
    tt = T(title, 150)
    rise(c, tt, 180, 500, t, 0.06, d=0.4, dy=60)
    wbar = int((tt.shape[1]) * eo(prog(t, 0.12, 0.45)))
    if wbar > 8: blit(c, RR(wbar // 2 * 2, 8, 4, BLUE + (255,)), 180, 710)
    blit(c, LOGO(54), 1750, 70, 0.9);
    e = eio(prog(t, 0.72, 0.28))
    blit(dst, c, 0, -int(H * e))

def build():
    E = []
    def add(seg): E.append(seg); return seg

    # ---- 0 intro (typing sound underneath)
    def d_intro(fr, t, seg):
        blit(fr, LOGO(170), W / 2 - 85, 290 + 20 * (1 - eo(prog(t, 0, .5))), prog(t, 0, .4))
        w = T('Dialess', 120); rise(fr, w, W / 2 - w.shape[1] / 2, 480, t, 0.12)
        full = 'Unfair Weekend Vilnius  ·  Hour 30'; fw = T(full, 40, 'Medium', GREY).shape[1]
        n = int(len(full) * prog(t, 0.45, 0.95))
        if n: blit(fr, T(full[:n], 40, 'Medium', GREY), W / 2 - fw / 2, 660)
        if int(t * 4) % 2 == 0 or t < 1.4:
            cw = T(full[:n], 40, 'Medium', GREY).shape[1] if n else 0
            blit(fr, RR(4, 44, 2, BLUE + (255,)), W / 2 - fw / 2 + cw + 4, 664)
        return fr
    add(Seg('intro', dur=1.5, draw=d_intro))

    # ---- 1 desk
    def d_desk(fr, t, seg):
        rise(fr, card((('HOUR 30  ·  UNFAIR WEEKEND VILNIUS', 28, 'Semibold', WHITE, 0),), pad=(26, 16), radius=18), 60, 50, t, 0.3, 4.2)
        return fr
    add(Seg('desk', 'IMG_1060.MOV', [(4.85, 12.7)], amb=1.0, draw=d_desk))
    # ---- 2 fridge
    add(Seg('fridge', 'IMG_1061.MOV', [(5.0, 7.6), (9.5, 11.8)], amb=0.5))
    # ---- 3 call
    def sub(lt, en): return card(((lt, 54, 'Semibold', WHITE, 8), (en, 34, 'Regular', GREY, 0)))
    def d_call(fr, t, seg):
        tt = t + seg.pre
        for (spr, a, b) in ((sub('“Picerija, klausau.”', 'Pizzeria, I’m listening.'), 0.15, 1.75),
                            (sub('“Ką? Nesupratau.”', 'What? I didn’t understand.'), 4.5, 5.85),
                            (sub('“Ne, angliškai nekalbu. Viso gero.”', 'No, I don’t speak English. Bye.'), 7.9, 10.9)):
            rise(fr, spr, W / 2 - spr.shape[1] / 2, 800, tt, a, b, dy=20)
        return fr
    s = add(Seg('call', 'IMG_1057.MP4', [(0.3, 3.5), (4.3, 10.5)], pre=1.5, hold_first=True, amb=0.4, draw=d_call))
    s.extra = [('lt/lt1.aiff', 0.2), ('lt/lt2.aiff', 4.55), ('lt/lt3.aiff', 7.95), ('busy', 10.6)]
    # ---- 4 "Dialess!"
    def d_idea(fr, t, seg):
        lg = compose(560, 190, [(RR(560, 190, 44, INK + (255,), (70, 70, 70, 255), 2), 0, 0), (LOGO(118), 44, 36), (T('Dialess', 92), 190, 36)])
        pop(fr, lg, W / 2 - 280, 110, t, 3.7)
        return fr
    s = add(Seg('idea', 'IMG_1016.MOV', [(0.0, 4.62)], post=0.1, amb=0.3, draw=d_idea)); s.sfx = [('pop', 3.7)]

    # ---- 5 what it is (split panel)
    def d_what(fr, t, seg):
        cam_fr = fr; fr = BG(t)
        a1, a2, a3 = seg.at(4.1), seg.at(5.6), seg.at(6.75)
        shots = [(-9, 'home_empty'), (0.6, 'home_type10'), (1.0, 'home_type22'), (1.4, 'home_type42'), (1.9, 'home_ready'), (a2, 'live06'), (a2 + .35, 'live12'), (a2 + .7, 'live18'), (a3, 'result_top')]
        cam = [(0, 1.12, 195, 422), (a1 - .6, 1.12, 195, 422), (a1 + .2, 2.2, 195, 545), (a2 - .1, 2.2, 195, 545), (a2 + .5, 1.6, 195, 480), (a3 - .1, 1.6, 195, 500), (a3 + .6, 2.25, 195, 330), (99, 2.25, 195, 330)]
        tf = demo(fr, t, shots, cam)
        blit(fr, LOGO(70), 90, 96, prog(t, 0, .3)); blit(fr, T('Dialess', 54), 176, 98, prog(t, 0, .3))
        rise(fr, T('Phone calls,', 88), 90, 200, t, 0.1); rise(fr, T('made for you.', 88, 'Bold', BLUE), 90, 304, t, 0.22)
        for i_, (e, tx, t0) in enumerate((('💬', 'You type what you want', a1), ('📞', 'The AI makes the call', a2), ('✅', 'You get the result', a3))):
            y = 452 + 70 * i_
            pop(fr, EMO(e, 46), 92, y, t, t0); rise(fr, T(tx, 42, 'Semibold'), 158, y - 2, t, t0 + .05)
        ring(fr, tf, (60, 292, 270, 96), GREEN, t, a3 + .7)
        pip(fr, cam_fr, t)
        return fr
    add(Seg('what', 'IMG_1058.MOV', [(0.5, 9.55)], S, draw=d_what))
    # ---- 6 let me explain
    def d_explain(fr, t, seg):
        livepill(fr, seg, t); pop(fr, chip('🍕', 'Dialess is ordering my pizza right now', 46), 80, 100, t, 1.3); return fr
    add(Seg('explain', 'IMG_1018.MOV', [(0.65, 3.95)], S, draw=d_explain))

    # ---- 7 stats
    def dots(fr, x, y, n):
        on = RR(30, 30, 15, BLUE + (255,)); off = RR(30, 30, 15, (48, 48, 48, 255))
        for i in range(100): blit(fr, on if i < n else off, x + (i % 20) * 38, y + (i // 20) * 38)
    def d_stats(fr, t, seg):
        p = eio(prog(t, 0.15, 0.5)); fr, px = split(fr, p); x = px + 80
        tA, tB, tC = seg.at(0.9), seg.at(6.1), seg.at(14.1)
        if t < tB:
            n = int(round(65 * eo(prog(t, tA, 1.0))))
            rise(fr, T('%d%%' % n, 230, 'Bold', BLUE), x, 120, t, tA, tB)
            rise(fr, T('of Gen Z feel uncomfortable', 46, 'Semibold'), x, 420, t, seg.at(2.3), tB); rise(fr, T('calling a stranger.', 46, 'Semibold'), x, 478, t, seg.at(2.5), tB)
            if t > tA and t < tB - .2: dots(fr, x, 600, n)
            rise(fr, T('Source: YouGov, 2026', 24, 'Regular', DIM), x, 940, t, seg.at(2.5), tB)
        elif t < tC:
            rise(fr, T('NOW ADD A LANGUAGE', 28, 'Bold', YELLOW), x, 110, t, tB, tC)
            t1 = seg.at(8.3); n = int(round(217290 * eo(prog(t, t1, 1.6))))
            rise(fr, T('{:,}'.format(n), 170, 'Bold'), x, 170, t, t1, tC)
            rise(fr, T('foreign residents in Lithuania', 44, 'Semibold'), x, 390, t, seg.at(10.9), tC)
            t2 = seg.at(12.2); g = eo(prog(t, t2, 0.7))
            if t >= t2 and t < tC - .15:
                for i, (lab, val, hgt, col) in enumerate((('2020', '87,300', 116, (90, 90, 90)), ('2025', '217,290', 290, YELLOW))):
                    hh = max(8, int(hgt * eo(prog(t, t2 + .15 * i, 0.7)))) // 2 * 2; bx = x + 20 + 230 * i
                    blit(fr, RR(170, hh, 14, col + (255,)), bx, 870 - hh)
                    blit(fr, T(lab, 30, 'Semibold', GREY), bx + 45, 885, g); blit(fr, T(val, 30, 'Bold'), bx + 20, 870 - hh - 46, g)
                pop(fr, T('2×', 170, 'Bold', YELLOW), x + 520, 570, t, seg.at(12.7), tC)
                rise(fr, T('in five years', 38, 'Semibold'), x + 524, 770, t, seg.at(13.2), tC)
            rise(fr, T('Sources: Migration Department 2025, LRT 2026', 24, 'Regular', DIM), x, 940, t, t1, tC)
        else:
            rise(fr, T('1 in 10', 220, 'Bold', GREEN), x, 130, t, tC)
            rise(fr, T('people in Vilnius are foreign-born.', 46, 'Semibold'), x, 420, t, seg.at(15.2))
            for i in range(10):
                t0 = seg.at(15.6) + 0.05 * i
                on = (i == 0 and t > seg.at(16.5))
                pop(fr, glyph('person_on' if on else 'person', 72), x + i * 76, 580, t, t0)
            rise(fr, T('Source: LRT, 2026', 24, 'Regular', DIM), x, 940, t, seg.at(15.2))
        if p > 0.9: livepill(fr, seg, t)
        return fr
    add(Seg('stats', 'IMG_1017.MOV', [(0.0, 6.3), (6.6, 7.95), (8.25, 12.15), (12.5, 14.4), (14.8, 17.82)], S, head=('01', 'The problem'), draw=d_stats))
    # ---- 8 EU
    def d_eu(fr, t, seg):
        p = 1 - eio(prog(t, seg.srcdur - 0.4, 0.4)); fr, px = split(fr, p); x = px + 80
        rise(fr, T('ACROSS THE EU', 28, 'Bold', BLUE), x, 110, t, 0.1)
        t1 = seg.at(1.2); v = 44.7 * eo(prog(t, t1, 1.0))
        rise(fr, T('%.1fM' % v, 210, 'Bold'), x, 160, t, t1)
        rise(fr, T('people were born outside it.', 46, 'Semibold'), x, 430, t, seg.at(2.8))
        rise(fr, T('Every one of them has to…', 34, 'Regular', GREY), x, 520, t, seg.at(4.6))
        for i, (e, tx, t0) in enumerate((('🩺', 'call a doctor', seg.at(5.7)), ('📅', 'make an appointment', seg.at(7.0)), ('🍕', 'order some food', seg.at(8.3)))):
            pop(fr, chip(e, tx, 52), x, 600 + 126 * i, t, t0)
        rise(fr, T('Source: Eurostat, 2024', 24, 'Regular', DIM), x, 940, t, t1)
        livepill(fr, seg, t)
        return fr
    add(Seg('eu', 'IMG_1048.MOV', [(0.6, 3.95), (4.45, 7.8), (8.25, 9.3)], S, draw=d_eu))

    # ---- 9 who + first use
    def d_who(fr, t, seg):
        tD = seg.at(14.5)
        if t < tD:
            p = eio(prog(t, 0.0, 0.45)); fr, px = split(fr, p); x = px + 80
            rise(fr, T('BUILT FOR', 28, 'Bold', BLUE), x, 150, t, 0.2)
            for i, (e, a, b, t0) in enumerate((('🌍', 'Newcomers', 'who don’t speak the language yet', seg.at(10.6)), ('📵', 'People who hate calls', 'and would rather type', seg.at(12.4)))):
                y = 250 + 300 * i
                pop(fr, compose(150, 150, [(RR(150, 150, 38, (30, 30, 30, 255)), 0, 0), (EMO(e, 90), 30, 30)]), x, y, t, t0)
                rise(fr, T(a, 56), x + 186, y + 22, t, t0 + .05); rise(fr, T(b, 34, 'Regular', GREY), x + 188, y + 100, t, t0 + .15)
            livepill(fr, seg, t)
            return fr
        cam_fr = fr; fr = BG(t); u = t - tD
        t1, t2, t3 = seg.at(16.95) - tD, seg.at(17.6) - tD, seg.at(18.6) - tD
        shots = [(-9, 'signup_empty'), (t1 + .25, 'signup_phone'), (t2 + .1, 'code_filled'), (t3 + .1, 'lang'), (t3 + .9, 'lang_picked')]
        cam = [(0, 1.12, 195, 422), (t1 - .3, 1.12, 195, 422), (t1 + .4, 2.2, 195, 340), (t3 - .1, 2.2, 195, 340), (t3 + .6, 1.6, 195, 470), (t3 + 3, 1.7, 195, 470)]
        demo(fr, u, shots, cam)
        caption(fr, u, 0.05, 1e9, 'FIRST USE', ['Under', 'a minute.'], None, BLUE, y=120, size=92)
        for i, (tx, t0) in enumerate((('Phone number', t1), ('SMS code', t2), ('Pick your language', t3))):
            y = 470 + 62 * i
            rise(fr, T('%d' % (i + 1), 34, 'Bold', BLUE), 92, y, u, t0); rise(fr, T(tx, 38, 'Semibold'), 140, y - 2, u, t0)
            pop(fr, EMO('✅', 36), 150 + T(tx, 38, 'Semibold').shape[1], y + 2, u, t0 + .5)
        pip(fr, cam_fr, u)
        return fr
    add(Seg('who', 'IMG_1048.MOV', [(9.5, 13.75), (14.5, 16.5), (16.95, 20.8)], S, head=('02', 'Who it’s for'), draw=d_who))
    # ---- 10 $2
    def d_credit(fr, t, seg):
        cam_fr = fr; fr = BG(t)
        demo(fr, t, [(-9, 'balance')], [(0, 1.5, 195, 470), (0.5, 1.5, 195, 470), (1.4, 2.5, 195, 262), (99, 2.5, 195, 262)])
        t1 = seg.at(1.0)
        rise(fr, T('WELCOME CREDIT', 28, 'Bold', GREEN), 90, 130, t, 0.1); blit(fr, RR(64, 6, 3, GREEN + (255,)), 90, 178, prog(t, .2, .3))
        rise(fr, T('$%.2f' % (2.0 * eo(prog(t, t1, .9))), 190, 'Bold', GREEN), 84, 200, t, t1 - .2)
        rise(fr, T('free when you register', 40, 'Semibold'), 90, 450, t, seg.at(2.6))
        rise(fr, T('Enough for a real first call.', 34, 'Regular', GREY), 90, 520, t, seg.at(4.5))
        pip(fr, cam_fr, t)
        return fr
    add(Seg('credit', 'IMG_1049.MOV', [(0.35, 7.4)], S, draw=d_credit))

    # ---- 11 demo: one sentence -> call card
    def d_demo1(fr, t, seg):
        cam_fr = fr; fr = BG(t)
        a = seg.at(4.45); c = seg.at(8.25)
        shots = [(-9, 'home_empty'), (a + .5, 'home_type10'), (a + .9, 'home_type22'), (a + 1.3, 'home_type42'), (a + 1.9, 'home_ready'), (c, 'card_top')]
        cam = [(-1, 1.12, 195, 422), (a, 1.12, 195, 422), (a + .8, 2.35, 195, 545), (c - .1, 2.35, 195, 545), (c + .6, 1.55, 195, 400), (c + 3, 1.75, 195, 380)]
        tf = demo(fr, t, shots, cam)
        caption(fr, t, 0.0, c - .05, 'STEP 1', ['One sentence', 'in.'], ['“Order one large pizza', 'for pick-up tonight.”'], BLUE, y=120, size=88)
        caption(fr, t, c, 1e9, 'STEP 2', ['It writes', 'a call card.'], ['Nothing is dialled until you confirm.'], YELLOW, y=120, size=88)
        ring(fr, tf, (20, 495, 350, 100), BLUE, t, a + 1.0, c - .1)
        pip(fr, cam_fr, t)
        return fr
    add(Seg('demo1', 'IMG_1019.MOV', [(4.25, 9.6)], S, post=0.25, head=('03', 'The demo'), draw=d_demo1))
    # ---- 12 demo: live, question, take over
    def d_demo2(fr, t, seg):
        tJ = seg.at(9.5)
        if t >= tJ:
            pop(fr, chip('🙃', 'I don’t speak Lithuanian', 52), 80, 100, t, tJ + .25)
            return fr
        cam_fr = fr; fr = BG(t)
        q = seg.at(2.6); v = seg.at(4.8)
        lives = ['live%02d' % i for i in (0, 3, 6, 9, 12, 15, 18, 21, 24)]
        shots = [(-9, 'card_bottom')] + [(0.75 + i * (q - 0.95) / len(lives), n) for i, n in enumerate(lives)] + [(q, 'question')]
        cam = [(0, 1.7, 195, 600), (0.45, 2.1, 195, 648), (0.75, 2.1, 195, 648), (1.2, 1.6, 195, 470), (q - .1, 1.6, 195, 520), (q + .6, 2.0, 195, 585), (v - .1, 2.0, 195, 585), (v + .7, 2.5, 160, 770), (99, 2.5, 160, 770)]
        tf = demo(fr, t, shots, cam)
        caption(fr, t, 0.0, q - .05, 'STEP 3', ['Watch the', 'call live.'], ['Lithuanian on the phone.', 'Your language on screen.'], RED, y=120, size=88)
        caption(fr, t, q, v - .05, 'NEEDS YOU', ['AI doesn’t', 'know?'], ['It asks you. One tap.'], YELLOW, y=120, size=88)
        caption(fr, t, v, 1e9, 'ANY TIME', ['Take over', 'by voice.'], ['If you speak the language.'], BLUE, y=120, size=88)
        ring(fr, tf, (22, 624, 346, 50), GREEN, t, 0.3, 0.75)
        ring(fr, tf, (20, 418, 350, 318), YELLOW, t, q + .5, v - .1)
        ring(fr, tf, (20, 782, 182, 46), BLUE, t, v + .6, tJ)
        pip(fr, cam_fr, t)
        return fr
    add(Seg('demo2', 'IMG_1020.MOV', [(0.5, 12.3)], S, draw=d_demo2))
    # ---- 13 done
    def d_done(fr, t, seg):
        cam_fr = fr; fr = BG(t)
        shots = [(-9, 'answered'), (0.3, 'live28'), (0.55, 'live31'), (0.8, 'live34'), (1.05, 'result_top')]
        cam = [(0, 1.35, 195, 430), (1.05, 1.35, 195, 430), (1.8, 2.3, 195, 330), (99, 2.3, 195, 330)]
        tf = demo(fr, t, shots, cam)
        caption(fr, t, 1.05, 1e9, 'DONE', ['Order', 'placed.'], ['Large Pepperoni', 'Pick-up 19:40  ·  €14.90'], GREEN, y=120, size=92)
        ring(fr, tf, (60, 292, 270, 96), GREEN, t, 1.9)
        pip(fr, cam_fr, t)
        return fr
    s = add(Seg('done', 'IMG_1021.MOV', [(0.65, 2.35)], S, post=1.3, draw=d_done)); s.sfx = [('chime', 1.1)]

    # ---- 14 tech
    def techcard(kind, name, l1, l2, col):
        return compose(540, 290, [(RR(540, 290, 30, (22, 22, 22, 255), (56, 56, 56, 255), 2), 0, 0), (RR(540, 8, 4, col + (255,)), 0, 0),
                                  (glyph(kind, 92), 36, 40), (T(name, 50), 36, 150), (T(l1, 28, 'Regular', GREY), 36, 216), (T(l2, 28, 'Regular', GREY), 36, 250)])
    def tile(kind, name):
        return compose(400, 150, [(RR(400, 150, 28, (22, 22, 22, 255), (56, 56, 56, 255), 2), 0, 0), (glyph(kind, 96), 28, 27), (T(name, 44), 150, 46)])
    def d_tech(fr, t, seg):
        cam_fr = fr; fr = BG(t)
        rise(fr, T('IT REALLY WORKS', 28, 'Bold', GREEN), 90, 70, t, 0.05); rise(fr, T('A real phone call, end to end.', 64), 90, 112, t, 0.15)
        cards = (('twilio', 'Twilio', 'dials the real', 'phone number', (242, 47, 70), seg.at(2.9)), ('eleven', 'ElevenLabs', 'speaks Lithuanian', 'live on the call', (245, 245, 245), seg.at(5.4)),
                 ('claude', 'Claude', 'plans the call,', 'writes your result', ORANGE, seg.at(9.2)))
        for i, (k, n, a, b, col, t0) in enumerate(cards):
            pop(fr, techcard(k, n, a, b, col), 90 + 600 * i, 250, t, t0)
            if i: rise(fr, T('→', 54, 'Bold', DIM), 90 + 600 * i - 56, 360, t, t0, dy=0)
        tp = seg.at(15.0)
        rise(fr, T('LIVE ON', 28, 'Bold', GREEN), 520, 628, t, tp)
        for i, (k, n, t0) in enumerate((('web', 'Web app', seg.at(17.8)), ('iphone', 'iPhone', seg.at(20.8)), ('android', 'Android', seg.at(21.6)))):
            pop(fr, tile(k, n), 520 + 440 * i, 690, t, t0)
        pip(fr, cam_fr, t)
        return fr
    add(Seg('tech', 'IMG_1023.MOV', [(2.55, 8.15), (8.5, 13.65), (14.9, 18.4), (19.05, 22.5)], S, head=('04', 'How it’s built'), draw=d_tech))
    # ---- 15 solo / live
    def d_solo(fr, t, seg):
        for i, (e, tx, t0) in enumerate((('🔨', 'Built from scratch', seg.at(0.7)), ('👤', 'Solo', seg.at(1.7)), ('⚡', 'This weekend', seg.at(2.0)))):
            pop(fr, chip(e, tx, 52), 80, 90 + 130 * i, t, t0)
        tl = seg.at(3.9)
        lv = compose(600, 110, [(RR(600, 110, 55, INK + (240,), GREEN + (255,), 3), 0, 0), (RR(22, 22, 11, GREEN + (255,)), 40, 44), (T('LIVE', 30, 'Bold', GREEN), 78, 34), (T('www.dialess.live', 46), 168, 24)])
        pop(fr, lv, 80, 500, t, tl)
        return fr
    add(Seg('solo', 'IMG_1047.MOV', [(0.0, 7.45)], S, draw=d_solo))

    # ---- 16 why me
    def bubble(lines, fill, col, w=None):
        sp = [T(l, 36, 'Medium', col) for l in lines]; bw = (w or max(x.shape[1] for x in sp)) + 56; bh = 44 * len(sp) + 36
        return compose(bw, bh, [(RR(bw, bh, 30, fill + (255,)), 0, 0)] + [(x, 28, 18 + 44 * i) for i, x in enumerate(sp)])
    def roadmap(fr, u, cam_fr):
        caption(fr, u, 0.0, 1e9, 'WHAT’S NEXT', ['The roadmap'], None, GREEN, y=110, size=92)
        rows = (('💬', 'Telegram and WhatsApp bots', 0.35, GREEN), ('🌍', 'More countries and languages', 2.3, WHITE), ('📲', 'Answers when they call you back', 2.8, WHITE),
                ('🧠', 'Learns your usual answers', 3.3, WHITE), ('🏢', 'A plan for small businesses', 3.8, WHITE))
        for i, (e, tx, t0, col) in enumerate(rows):
            y = 340 + 66 * i
            pop(fr, EMO(e, 44), 92, y, u, t0); rise(fr, T(tx, 40, 'Semibold', col), 156, y - 2, u, t0 + .05)
        # chat mock
        cx, cy, cw, ch = 1010, 80 + int(60 * (1 - eo(prog(u, 0.05, 0.5)))), 800, 920; a = prog(u, 0.05, 0.35)
        blit(fr, RR(cw, ch, 44, (20, 20, 20, 255), (60, 60, 60, 255), 2), cx, cy, a)
        blit(fr, glyph('telegram', 72), cx + 36, cy + 30, a); blit(fr, glyph('whatsapp', 72), cx + 120, cy + 30, a)
        blit(fr, T('Dialess', 44), cx + 216, cy + 26, a); blit(fr, T('bot  ·  online', 26, 'Regular', GREEN), cx + 218, cy + 78, a)
        blit(fr, RR(cw - 4, 2, 1, (56, 56, 56, 255)), cx + 2, cy + 128, a)
        b1 = bubble(['Order a large pizza for', 'pick-up tonight'], (207, 232, 255), (10, 10, 10))
        pop(fr, b1, cx + cw - 40 - b1.shape[1], cy + 170, u, 0.5)
        b2 = bubble(['Calling Picerija Bella…'], (44, 44, 44), WHITE)
        pop(fr, b2, cx + 40, cy + 330, u, 1.2)
        if u > 1.2: blit(fr, EMO('📞', 40), cx + 40 + b2.shape[1] + 16, cy + 346, prog(u, 1.3, .3))
        b3 = bubble(['Done. Large Pepperoni,', 'ready at 19:40  ·  €14.90'], (44, 44, 44), WHITE)
        pop(fr, b3, cx + 40, cy + 440, u, 1.9)
        if u > 1.9: blit(fr, EMO('✅', 44), cx + 40 + b3.shape[1] + 16, cy + 470, prog(u, 2.0, .3))
        b4 = bubble(['Thanks!'], (207, 232, 255), (10, 10, 10))
        pop(fr, b4, cx + cw - 40 - b4.shape[1], cy + 600, u, 2.9)
        blit(fr, RR(cw - 80, 76, 38, (34, 34, 34, 255)), cx + 40, cy + ch - 116, a)
        blit(fr, T('Message Dialess…', 30, 'Regular', DIM), cx + 76, cy + ch - 98, a)
        pip(fr, cam_fr, u, cx=960, cy=470, sz=760)
        return fr
    def d_why(fr, t, seg):
        tR0, tR1 = seg.at(16.45), seg.at(22.5)
        if tR0 <= t < tR1:
            cam_fr = fr; return roadmap(BG(t), t - tR0, cam_fr)
        lt = card((('Timothee', 50, 'Bold', WHITE, 6), ('Founder and first user of Dialess', 30, 'Regular', GREY, 0)), accent=BLUE)
        rise(fr, lt, 60, 780, t, seg.at(1.3), seg.at(5.2))
        seq = (('🎬', 'That hang-up was real', seg.at(2.2), seg.at(5.3)), ('📍', 'Lives in Vilnius', seg.at(5.4), seg.at(7.0)), ('💬', 'Russian + English. No Lithuanian.', seg.at(7.1), seg.at(10.0)),
               ('🔨', 'Built the app I needed', seg.at(10.2), seg.at(12.0)), ('🥇', 'First user', seg.at(12.1), seg.at(13.1)), ('🚀', 'Not stopping after this weekend', seg.at(13.3), seg.at(16.15)),
               ('👉', 'Test it: www.dialess.live', seg.at(29.2), 1e9))
        for e, tx, a, b in seq: pop(fr, chip(e, tx, 46), 60, 70, t, a, b)
        return fr
    add(Seg('why', 'IMG_1045.MOV', [(0.5, 16.2), (16.45, 19.15), (19.5, 22.5), (28.9, 31.3)], S, head=('05', 'Why me'), draw=d_why))

    # ---- 17 use cases
    def d_cases(fr, t, seg):
        for i, (e, tx, t0) in enumerate((('🔊', 'Loud places', seg.at(5.3)), ('🌍', 'Don’t speak the language', seg.at(7.9)), ('😶', 'Not in the mood to talk', seg.at(9.6)))):
            pop(fr, chip(e, tx, 52), 80, 90 + 130 * i, t, t0)
        return fr
    add(Seg('cases', 'IMG_1056.MOV', [(0.6, 6.5), (7.45, 11.65)], S, head=('06', 'Beyond pizza'), draw=d_cases))
    def d_cases2(fr, t, seg):
        tx_ = seg.at(3.8)
        for i, (e, tx, t0) in enumerate((('🦷', 'Book the dentist', 0.1), ('🏠', 'Call the landlord', seg.at(0.95)), ('💇', 'Move your haircut', seg.at(2.2)))):
            pop(fr, chip(e, tx, 52), 80, 90 + 130 * i, t, t0, tx_)
        c1 = card((('You type it.', 60, 'Bold', WHITE, 4), ('In your language.', 60, 'Bold', BLUE, 0)), accent=BLUE)
        pop(fr, c1, 80, 90, t, seg.at(3.9))
        c2 = card((('Dialess makes the call.', 60, 'Bold', WHITE, 0),), accent=GREEN)
        pop(fr, c2, 80, 330, t, seg.at(6.1))
        return fr
    add(Seg('cases2', 'IMG_1051.MOV', [(0.0, 8.0)], S, draw=d_cases2))

    # ---- 18 website
    @lru_cache(None)
    def site():
        im = Image.open(os.path.join(SHOTS, 'site_top.png')).convert('RGB').resize((1280, 800), Image.LANCZOS)
        return im
    def d_site(fr, t, seg):
        cam_fr = fr; fr = BG(t)
        p = eo(prog(t, 0.05, 0.6)); k = 1.0 + 0.05 * eio(prog(t, 0.6, 3.2))
        ww, wh = 1280, 860; win = Image.new('RGBA', (ww, wh), (0, 0, 0, 0)); d = ImageDraw.Draw(win)
        d.rounded_rectangle([0, 0, ww - 1, wh - 1], 22, fill=(236, 236, 236, 255))
        for i, col in enumerate((RED, YELLOW, GREEN)): d.ellipse([24 + 30 * i, 21, 42 + 30 * i, 39], fill=col + (255,))
        d.rounded_rectangle([150, 12, ww - 150, 48], 18, fill=(255, 255, 255, 255))
        url = 'www.dialess.live'; n = int(len(url) * prog(t, 0.5, 0.9))
        d.text((176, 14), '🔒', font=font(22, 'Regular'), fill=(90, 90, 90, 255)) if False else None
        d.text((176, 15), url[:n] + ('|' if n < len(url) else ''), font=font(24, 'Medium'), fill=(20, 20, 20, 255))
        a_site = prog(t, 1.45, 0.35)
        if a_site > 0:
            m = Image.new('L', (ww, wh - 60), 0); ImageDraw.Draw(m).rounded_rectangle([0, -30, ww - 1, wh - 61], 22, fill=int(255 * a_site))
            win.paste(site(), (0, 60), m)
        nw, nh = int(ww * k), int(wh * k)
        arr = np.asarray(win.resize((nw, nh), Image.BILINEAR))
        blit(fr, arr, 1160 - nw / 2, 540 - nh / 2 + int(700 * (1 - p)), 1.0)
        rise(fr, T('LIVE TODAY', 28, 'Bold', GREEN), 70, 120, t, 0.2); blit(fr, RR(64, 6, 3, GREEN + (255,)), 70, 168, prog(t, .3, .3))
        rise(fr, T('Try it', 96), 70, 200, t, 0.3); rise(fr, T('now.', 96), 70, 310, t, 0.4)
        pip(fr, cam_fr, t, cx=1180, cy=420)
        return fr
    add(Seg('site', 'IMG_1052.MOV', [(0.35, 4.35)], 1.0, draw=d_site))
    # ---- 19 outro
    def d_outro(fr, t, seg):
        blit(fr, LOGO(84), 180, 170, eo(prog(t, 0, .4))); blit(fr, T('Dialess', 60), 284, 174, eo(prog(t, 0, .4)))
        rise(fr, T('A translator helps you understand a call.', 58, 'Semibold', GREY), 180, 330, t, 0.1, dy=40)
        rise(fr, T('Dialess makes', 140), 180, 430, t, 0.45, dy=60); rise(fr, T('the call for you.', 140, 'Bold', BLUE), 180, 590, t, 0.6, dy=60)
        pill = compose(760, 100, [(RR(760, 100, 50, (255, 255, 255, 255)), 0, 0), (T('Try it now:  www.dialess.live', 46, 'Bold', (10, 10, 10)), 56, 20)])
        pop(fr, pill, 180, 820, t, 1.0)
        for i_, (k_, n_) in enumerate((('web', 'Web'), ('iphone', 'iPhone'), ('android', 'Android'))):
            pop(fr, glyph(k_, 60), 1010 + 240 * i_, 840, t, 1.2 + .1 * i_); rise(fr, T(n_, 34, 'Semibold', GREY), 1082 + 240 * i_, 848, t, 1.25 + .1 * i_)
        return fr
    add(Seg('outro', dur=3.0, draw=d_outro))
    # ---- 20 pizza
    add(Seg('pizza', 'IMG_1055.MOV', [(2.1, 5.2)], amb=0.5))
    # ---- 21 end
    def d_end(fr, t, seg):
        pop(fr, LOGO(260), W / 2 - 130, 280, t, 0.0, d=0.5)
        w = T('Dialess', 110); rise(fr, w, W / 2 - w.shape[1] / 2, 580, t, 0.15)
        w2 = T('Calls, without the call.', 46, 'Regular', GREY); rise(fr, w2, W / 2 - w2.shape[1] / 2, 730, t, 0.3)
        pl = compose(520, 88, [(RR(520, 88, 44, (255, 255, 255, 255)), 0, 0), (T('www.dialess.live', 44, 'Bold', (10, 10, 10)), 76, 16)]); pop(fr, pl, W / 2 - 260, 840, t, 0.45)
        w3 = T('Music: Kevin MacLeod (incompetech.com), CC BY 4.0', 20, 'Regular', (90, 90, 90)); blit(fr, w3, W / 2 - w3.shape[1] / 2, 1020, prog(t, .4, .4))
        return fr
    add(Seg('end', dur=1.9, draw=d_end))

    g = 0.0
    for s in E:
        s.g0 = g; g += round(s.dur * FPS) / FPS
    LIVE0[0] = [s for s in E if s.name == 'explain'][0].g0 + 0.4
    return E


CAPS = {
 'desk': [(5.1, 7.8, "Damn, I'm like really starving."), (8.25, 9.7, "I've been working on this hackathon for too long."), (10.0, 12.2, "Maybe there is something in the fridge?")],
 'fridge': [(5.5, 6.45, "Yeah, of course."), (6.9, 7.6, "A pickle."), (9.7, 11.6, "I guess I'm going to have to order the food.")],
 'call': [(0.8, 3.3, "Hello, could I order some pizza, please?"), (5.45, 7.6, "Oh, I'm sorry, maybe you speak English?")],
 'idea': [(0.0, 1.95, "Damn, what do I do now?"), (2.6, 4.62, "Wait, I know. Dialess!")],
 'what': [(0.55, 3.05, "Dialess is the app that makes phone calls for you."), (3.1, 5.45, "In any language. You type what you want,"), (5.5, 8.45, "the AI calls, and you get back what you wanted."), (8.55, 9.55, "That's simple.")],
 'explain': [(0.7, 2.25, "Let me explain what Dialess is"), (2.25, 3.95, "while it's ordering the food for me.")],
 'stats': [(0.0, 2.15, "First, a number: 65%."), (2.2, 4.0, "That's how many Gen Z say that"), (4.0, 6.05, "calling a stranger makes them uncomfortable."), (6.1, 7.8, "Now add a language."),
           (8.2, 12.0, "In Lithuania there are over 200,000 foreign residents."), (12.2, 14.25, "More than double five years ago."), (14.3, 17.82, "In Vilnius it's more than one in ten people.")],
 'eu': [(0.6, 3.95, "And across the EU, 45 million people were born outside of it."), (4.5, 7.0, "So every one of them has to call a doctor,"), (7.0, 9.3, "make an appointment, order some food.")],
 'who': [(9.6, 11.65, "So Dialess is the app for newcomers"), (11.65, 13.75, "and the people who just hate calls."), (14.5, 16.5, "Getting started takes under a minute:"), (16.9, 20.0, "phone number, SMS code, pick your language."), (20.0, 20.8, "That's it.")],
 'credit': [(0.45, 3.65, "And you also get $2 in your balance when you register,"), (4.2, 7.4, "so you can make your first call and test the app.")],
 'demo1': [(4.3, 8.1, "I typed only one sentence: a large pizza, pick-up,"), (8.2, 9.6, "and it made a call card.")],
 'demo2': [(0.6, 4.4, "If they ask something your AI doesn't know, it asks you."), (4.7, 6.9, "Or you can always take over by voice,"), (6.9, 9.45, "if you happen to speak the language."), (9.5, 12.3, "But unfortunately I don't speak Lithuanian.")],
 'done': [(0.85, 2.35, "As you can see, the order is done.")],
 'tech': [(2.5, 4.75, "I have Twilio for making the phone calls,"), (5.1, 8.1, "an ElevenLabs voice agent for the voices,"), (8.6, 13.6, "and Claude for planning the calls and writing the results."), (14.9, 18.35, "Currently I have two platforms: a web app"), (18.5, 22.4, "and the app for phones, both iPhone and Android.")],
 'solo': [(0.3, 3.0, "It was built from scratch, solo, this weekend,"), (3.0, 5.75, "and it's currently live on dialess.live."), (6.2, 7.45, "So go check it out.")],
 'why': [(0.7, 1.75, "So, why me?"), (2.1, 4.95, "Because that hang-up at the beginning was not acting at all."), (5.3, 6.95, "I actually live in Vilnius."), (7.0, 9.75, "I speak Russian and English, but not Lithuanian."),
         (10.1, 11.75, "So I built the app that I needed."), (12.0, 13.05, "I'm the first user."), (13.2, 16.2, "And after this weekend, I'm not planning to stop."),
         (16.5, 19.15, "I'm planning to improve this app as much as possible,"), (19.5, 22.45, "because I think it can actually help people."), (29.0, 31.2, "So please, test it out.")],
 'cases': [(0.8, 2.95, "But remember that this is not the only case"), (2.95, 5.05, "the app should be used for."), (5.1, 6.45, "Use it if you're in loud places,"), (7.6, 9.5, "or if you don't speak the language,"), (9.5, 11.5, "or you're just not in the mood to talk.")],
 'cases2': [(0.0, 3.4, "Booking the dentist, calling the landlord, moving your haircut:"), (3.8, 6.1, "you type what you want in your language,"), (6.1, 7.8, "and Dialess makes the call.")],
 'site': [(0.5, 4.1, "It works today, so try it at dialess.live.")],
 'pizza': [(2.2, 3.8, "But the pizza is really good, though.")],
}
@lru_cache(None)
def capspr(text):
    tx = T(text, 40, 'Semibold'); w = tx.shape[1] + 48; h = 68
    return compose(w, h, [(RR(w, h, 16, (0, 0, 0, 205)), 0, 0), (tx, 24, 8)])
def captions(fr, seg, ts):
    for a, b, text in CAPS.get(seg.name, ()):
        t0, t1 = seg.at(a), seg.at(b) + 0.12
        if t0 <= ts < t1:
            sp = capspr(text); blit(fr, sp, W / 2 - sp.shape[1] / 2, 986, min(1.0, (ts - t0) / 0.08 + 0.3)); return

# ---------------------------------------------------------------- video render
VF = 'scale=1920:1080:flags=lanczos:force_original_aspect_ratio=increase,crop=1920:1080,fps=30,hqdn3d=1.5:1.5:4:4,eq=contrast=1.05:saturation=1.10,unsharp=5:5:0.45:5:5:0,setsar=1'

def render(i):
    E = build(); seg = E[i]
    out = os.path.join(SEGD, 'seg%02d.mp4' % i)
    n = int(round(seg.dur * FPS))
    enc = subprocess.Popen(['ffmpeg', '-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', '%dx%d' % (W, H), '-r', str(FPS), '-i', '-',
                            '-c:v', 'libx264', '-preset', 'fast', '-crf', '17', '-pix_fmt', 'yuv420p', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-colorspace', 'bt709', out], stdin=subprocess.PIPE)
    dec = None
    if seg.src:
        cmd = ['ffmpeg', '-v', 'error']
        for a, b in seg.ranges: cmd += ['-ss', '%.3f' % a, '-to', '%.3f' % b, '-i', os.path.join(SRC, seg.src)]
        fc = ''.join('[%d:v]%s,setpts=PTS-STARTPTS[v%d];' % (k, VF, k) for k in range(len(seg.ranges)))
        fc += ''.join('[v%d]' % k for k in range(len(seg.ranges))) + 'concat=n=%d:v=1:a=0,setpts=PTS/%s,fps=30[v]' % (len(seg.ranges), seg.speed)
        cmd += ['-filter_complex', fc, '-map', '[v]', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-']
        dec = subprocess.Popen(cmd, stdout=subprocess.PIPE, bufsize=W * H * 3 * 2)
    last = None
    def nextframe():
        nonlocal last
        buf = dec.stdout.read(W * H * 3)
        if len(buf) == W * H * 3: last = np.frombuffer(buf, np.uint8).reshape(H, W, 3)
        return last
    first = nextframe() if (dec and seg.hold_first) else None
    for k in range(n):
        t = k / FPS; ts = t - seg.pre
        if dec is None: fr = BG(t)
        elif ts < 0: fr = first.copy() if first is not None else BG()
        else:
            if first is not None: f = first; first = None
            else: f = nextframe()
            fr = f.copy() if f is not None else BG()
        if seg.drawfn: fr = seg.drawfn(fr, ts if dec else t, seg)
        if seg.head: heading(fr, t, *seg.head)
        if dec is not None: captions(fr, seg, ts)
        enc.stdin.write(np.ascontiguousarray(fr).tobytes())
    enc.stdin.close(); enc.wait()
    if dec: dec.stdout.close(); dec.wait()
    return i, n

# ---------------------------------------------------------------- audio
def ff_read(args, ch=1):
    r = subprocess.run(['ffmpeg', '-v', 'error'] + args + ['-f', 'f32le', '-ac', str(ch), '-ar', str(SR), '-'], capture_output=True)
    a = np.frombuffer(r.stdout, np.float32)
    return a.reshape(-1, ch) if ch > 1 else a.copy()
def wav_write(path, x):
    from scipy.io import wavfile
    wavfile.write(path, SR, x.astype(np.float32))
def atempo(x, sp):
    if sp == 1: return x
    tmp = os.path.join(AUD, 'tmp_%d.wav' % os.getpid()); wav_write(tmp, x)
    y = ff_read(['-i', tmp, '-af', 'atempo=%s' % sp]); os.remove(tmp); return y

CHAIN = 'highpass=f=75,equalizer=f=250:t=q:w=1:g=-2,equalizer=f=4200:t=q:w=1.4:g=2.5,highshelf=f=9000:g=2,dynaudnorm=f=200:g=15:p=0.5:m=10,acompressor=threshold=-18dB:ratio=2.5:attack=8:release=140:makeup=1'
CHAIN_SOFT = 'highpass=f=75,equalizer=f=250:t=q:w=1:g=-2,equalizer=f=4200:t=q:w=1.4:g=2,highshelf=f=9000:g=1.5,dynaudnorm=f=300:g=21:p=0.6:m=4,acompressor=threshold=-18dB:ratio=2.2:attack=8:release=140:makeup=1'
KEEP_ISO = {'IMG_1045.MOV', 'IMG_1056.MOV', 'IMG_1051.MOV', 'IMG_1052.MOV', 'IMG_1055.MOV'}   # clips after 2:02: Timothee is happy with these
BLEND = 0.5   # share of the original (lightly denoised) voice mixed back into the isolated voice for the other clips
def clip_audio(name):
    """returns (voice, ambient) float32 arrays of the whole clip. voice = isolated + EQ + levelled."""
    b = os.path.splitext(name)[0]; vp = os.path.join(AUD, b + '_voice.npy'); ap = os.path.join(AUD, b + '_amb.npy')
    if os.path.exists(vp) and os.path.exists(ap): return np.load(vp), np.load(ap)
    raw = ff_read(['-i', os.path.join(SRC, name), '-map', '0:a:0'])
    pk = np.percentile(np.abs(raw), 99.95) + 1e-9; rawn = np.clip(raw * (0.5 / pk), -1, 1)
    t_in = os.path.join(AUD, b + '_in.wav'); t_out = os.path.join(AUD, b + '_iso.wav'); wav_write(t_in, rawn)
    subprocess.run([os.path.join(ROOT, 'iso', 'iso'), t_in, t_out, '100'], check=True, capture_output=True)
    if name in KEEP_ISO:
        v = ff_read(['-i', t_out, '-af', CHAIN])[2704:]
    else:
        iso = ff_read(['-i', t_out])[2704:]
        dn = ff_read(['-i', t_in, '-af', 'highpass=f=75,afftdn=nr=12:nf=-38'])
        L = min(len(iso), len(dn), len(rawn))
        seg_ = slice(SR, min(L, SR * 5)); best = max(range(-3000, 3001, 4), key=lambda k: float(np.dot(rawn[seg_], dn[seg_.start + k:seg_.stop + k]))) if L > SR * 6 else 0
        if best > 0: dn = dn[best:]
        elif best < 0: dn = np.pad(dn, (-best, 0))
        L = min(len(iso), len(dn))
        t_mix = os.path.join(AUD, b + '_mix.wav'); wav_write(t_mix, (1 - BLEND) * iso[:L] + BLEND * dn[:L])
        v = ff_read(['-i', t_mix, '-af', CHAIN_SOFT])
        print('blend', name, 'dn lag', best, flush=True)
    v = np.pad(v, (0, max(0, len(rawn) - len(v))))[:len(rawn)]
    fr = v[:len(v) // 960 * 960].reshape(-1, 960); rms = np.sqrt((fr ** 2).mean(1) + 1e-12)
    act = rms > 0.3 * np.percentile(rms, 92)
    g = min(60.0, (0.085 if name in KEEP_ISO else 0.076) / (np.sqrt((fr[act] ** 2).mean()) + 1e-9))
    v = (v * g).astype(np.float32)
    amb = ff_read(['-i', t_in, '-af', 'highpass=f=110,afftdn=nr=8:nf=-40'])
    amb = np.pad(amb, (0, max(0, len(rawn) - len(amb))))[:len(rawn)].astype(np.float32)
    np.save(vp, v); np.save(ap, amb)
    return v, amb

def fade(x, n=300):
    if len(x) > 2 * n:
        r = np.linspace(0, 1, n, dtype=np.float32); x[:n] *= r; x[-n:] *= r[::-1]
    return x

def seg_audio(seg):
    n = int(round(seg.dur * FPS)) * SR // FPS; out = np.zeros(n, np.float32)
    if seg.name == 'intro':
        _, amb = clip_audio('IMG_1060.MOV'); x = fade(amb[int(3.35 * SR):int(4.85 * SR)].copy() * AMB_GAIN['IMG_1060.MOV'], 2000)
        out[:min(n, len(x))] += x[:n]; return out
    if not seg.src: return out
    v, amb = clip_audio(seg.src); parts = []
    if seg.name == 'desk':
        v = v.copy(); tt = np.arange(len(v)) / SR
        gdb = np.interp(tt, [9.85, 9.95, 10.5, 10.6, 11.05, 11.15, 12.3, 12.4], [-2, 5, 5, -1, -1, 4, 4, -2]); v *= (10 ** (gdb / 20)).astype(np.float32)
    for a, b in seg.ranges:
        x = v[int(a * SR):int(b * SR)].copy() if seg.voice else np.zeros(int((b - a) * SR), np.float32)
        if seg.amb:
            am = amb[int(a * SR):int(b * SR)].copy() * AMB_GAIN.get(seg.src, 1.0) * seg.amb
            if seg.name == 'desk':
                k = np.ones(len(am), np.float32); i0 = int((5.0 - a) * SR); k[i0:] = 0.12; k[max(0, i0 - 14400):i0] = np.linspace(1, .12, min(14400, i0)); am *= k
            x[:len(am)] += am[:len(x)]
        parts.append(fade(x))
    x = atempo(np.concatenate(parts), seg.speed)
    o = int(seg.pre * SR); m = min(len(x), n - o); out[o:o + m] += x[:m]
    return out
AMB_GAIN = {}
_E = None
def _seg_audio_i(i): return seg_audio(_E[i])

def whoosh(dur=0.5, amp=0.05, seed=1):
    from scipy.signal import butter, sosfilt
    rng = np.random.default_rng(seed); L = int(dur * SR); t = np.arange(L) / SR; x = rng.standard_normal(L)
    lo = sosfilt(butter(2, 500, 'low', fs=SR, output='sos'), x); hi = sosfilt(butter(2, [1200, 5000], 'band', fs=SR, output='sos'), x)
    w = t / dur; return ((lo * (1 - w) + hi * w) * np.sin(np.pi * w) ** 2 * amp).astype(np.float32)
def chime():
    L = int(1.2 * SR); t = np.arange(L) / SR; y = np.zeros(L, np.float32)
    for f, d in ((1046.5, 0), (1568.0, 0.11)):
        a = int(d * SR); tt = t[:L - a]; y[a:] += (np.sin(2 * np.pi * f * tt) * np.exp(-tt * 6) * 0.07).astype(np.float32)
    return y
def popsnd():
    L = int(0.25 * SR); t = np.arange(L) / SR
    return (np.sin(2 * np.pi * (300 + 500 * np.exp(-t * 40)) * t) * np.exp(-t * 18) * 0.12).astype(np.float32)

def envelope(n, keys):
    """keys: list of (time, dB). linear interpolation in dB."""
    keys = sorted(keys); ts = np.array([k[0] for k in keys]); ds = np.array([k[1] for k in keys])
    t = np.arange(n) / SR
    return (10 ** (np.interp(t, ts, ds) / 20)).astype(np.float32)

def load_track(fn, skip=0.0):
    x = ff_read(['-ss', str(skip), '-i', os.path.join(ROOT, 'mus', fn)], ch=2)
    m = x.mean(1); fr = m[:len(m) // SR * SR].reshape(-1, SR); r = np.sqrt((fr ** 2).mean(1))
    return x / (np.median(r[r > 0.2 * r.max()]) + 1e-9)   # ~unit RMS

def audio(E):
    total = int(round(sum(int(round(s.dur * FPS)) for s in E) * SR / FPS))
    # ambient gain for the cold open clip: typing clearly audible
    _, amb = clip_audio('IMG_1060.MOV'); seg_typing = amb[int(1.5 * SR):int(4.9 * SR)]
    AMB_GAIN['IMG_1060.MOV'] = float(min(8.0, 0.11 / (np.percentile(np.abs(seg_typing), 99.7) + 1e-9)))
    for nm, lvl in (('IMG_1061.MOV', 0.02), ('IMG_1057.MP4', 0.012), ('IMG_1016.MOV', 0.012), ('IMG_1055.MOV', 0.02)):
        _, a = clip_audio(nm); AMB_GAIN[nm] = float(min(8.0, lvl / (np.sqrt((a ** 2).mean()) + 1e-9)))
    for nm in sorted({x.src for x in E if x.src}): clip_audio(nm)
    global _E; _E = E
    with mp.get_context('fork').Pool(8) as pool: tracks = pool.map(_seg_audio_i, range(len(E)))
    voice = np.zeros(total, np.float32); fx = np.zeros(total, np.float32)
    for s, x in zip(E, tracks):
        o = int(round(s.g0 * SR)); m = min(len(x), total - o); voice[o:o + m] += x[:m]
    def put(x, at):
        o = int(at * SR)
        if o < total: m = min(len(x), total - o); fx[o:o + m] += x[:m]
    by = {s.name: s for s in E}
    for s in E:
        for path, at in s.extra:
            if path == 'busy':
                t = np.arange(int(1.4 * SR)) / SR; put((0.10 * np.sin(2 * np.pi * 425 * t) * (np.mod(t, 0.5) < 0.25)).astype(np.float32), s.g0 + at)
            else:
                y = ff_read(['-i', os.path.join(ROOT, path), '-af', 'highpass=f=350,lowpass=f=3200,acompressor=threshold=-18dB:ratio=4'])
                y = y * (0.07 / (np.sqrt((y ** 2).mean()) + 1e-9)); put(y.astype(np.float32), s.g0 + at)
        for kind, at in s.sfx:
            put(chime() if kind == 'chime' else popsnd(), s.g0 + s.pre + at)
        if s.head: put(whoosh(0.5, 0.045), s.g0 - 0.1); put(whoosh(0.35, 0.03, 2), s.g0 + 0.72)
    put(whoosh(0.5, 0.04, 3), by['what'].g0 + 0.05); put(whoosh(0.6, 0.04, 4), by['site'].g0); put(whoosh(0.5, 0.04, 5), by['outro'].g0 - 0.1)
    # ---- music
    mus = np.zeros((total, 2), np.float32)
    cold = load_track('Sneaky%20Snitch.mp3', 0.0); main = load_track('Wallpaper.mp3', 0.0)
    call = by['call']; idea = by['idea']; t_d = idea.g0 + 3.55
    n1 = min(len(cold), int((call.g0 + 11.4) * SR))
    k1 = [(0, -30), (by['desk'].g0 + 1.2, -30), (by['desk'].g0 + 2.0, -36), (call.g0 - 0.3, -36), (call.g0 + 0.6, -44), (call.g0 + 10.4, -44), (call.g0 + 10.7, -90), (call.g0 + 13, -90)]
    mus[:n1] += cold[:n1] * envelope(n1, k1)[:, None]
    o = int(t_d * SR); n2 = min(len(main), total - o)
    k2 = [(0, -27), (1.2, -27), (2.4, -38)]
    for s in E:
        if s.g0 < t_d: continue
        r = s.g0 - t_d; lvl = {'why': -39, 'outro': -23, 'pizza': -31, 'end': -21, 'site': -30}.get(s.name, -35)
        early = s.g0 < by['why'].g0
        if early: lvl -= 3
        if s.head: k2 += [(r - 0.25, k2[-1][1]), (r + 0.05, -29 if early else -26), (r + 0.75, -29 if early else -26), (r + 1.25, lvl)]
        else: k2 += [(r - 0.2, k2[-1][1]), (r + 0.3, lvl)]
    endt = total / SR - t_d; k2 += [(endt - 1.3, -21), (endt - 0.05, -70)]
    mus[o:o + n2] += main[:n2] * envelope(n2, k2)[:, None]
    mix = mus + (voice + fx)[:, None]
    mix = np.tanh(mix * 1.0)
    return mix, total

def final(E):
    mix, total = audio(E)
    wav = os.path.join(SEGD, 'mix.wav'); wav_write(wav, mix)
    lst = os.path.join(SEGD, 'list.txt')
    with open(lst, 'w') as f:
        for i in range(len(E)): f.write("file 'seg%02d.mp4'\n" % i)
    r = subprocess.run(['ffmpeg', '-nostats', '-i', wav, '-af', 'ebur128=framelog=quiet', '-f', 'null', '-'], capture_output=True, text=True).stderr
    import re
    I = float(re.findall(r'I:\s+([-\d.]+) LUFS', r)[-1]); gain = -15.0 - I
    out = os.path.join(OUT, 'dialess_v4.mp4')
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', lst, '-i', wav, '-map', '0:v', '-map', '1:a', '-c:v', 'copy',
                    '-af', 'volume=%.2fdB,alimiter=limit=0.89:level=disabled' % gain, '-c:a', 'aac', '-b:a', '256k', '-movflags', '+faststart', '-shortest', out], check=True)
    print('final', out, 'dur %.2f' % (total / SR), 'loudness in %.1f gain %.1f' % (I, gain))

if __name__ == '__main__':
    E = build()
    args = sys.argv[1:]
    if 'list' in args:
        for i, s in enumerate(E): print('%2d %-8s g0=%7.2f dur=%6.2f %s' % (i, s.name, s.g0, s.dur, s.src or ''))
        print('TOTAL %.2f' % (E[-1].g0 + E[-1].dur)); sys.exit()
    which = [int(a) for a in args if a.isdigit()]
    if 'audio' not in args:
        todo = which or list(range(len(E)))
        todo.sort(key=lambda i: -E[i].dur)
        with mp.get_context('fork').Pool(5) as pool:
            for i, n in pool.imap_unordered(render, todo): print('seg', i, E[i].name, n, 'frames', flush=True)
    if 'noaudio' not in args: final(E)

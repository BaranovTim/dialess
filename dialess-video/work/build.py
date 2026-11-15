#!/usr/bin/env python3
"""Dialess submission video builder.
Usage: python3 build.py [segment_index ...]   (no args = render all + assemble)
Outputs: work/segs/segNN.mp4, final -> ../out/dialess_cut.mp4
"""
import os, subprocess, sys, json
from PIL import Image, ImageDraw, ImageFont, ImageFilter

ROOT = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(ROOT, '..', 'my-files')
OUT = os.path.join(ROOT, '..', 'out')
SEGS = os.path.join(ROOT, 'segs')
OV = os.path.join(ROOT, 'ov')
DEMO = os.path.expanduser('~/Desktop/dialess/web/media/dialess-demo-portrait.mp4')
for d in (OUT, SEGS, OV):
    os.makedirs(d, exist_ok=True)

W, H, FPS = 1920, 1080, 30
SF = '/System/Library/Fonts/SFNS.ttf'
MONO = '/System/Library/Fonts/SFNSMono.ttf'
INK = (10, 10, 10, 235)
WHITE = (255, 255, 255, 255)
GREY = (190, 190, 190, 255)
DIM = (130, 130, 130, 255)

def font(size, weight='Regular', path=SF):
    f = ImageFont.truetype(path, size)
    try:
        f.set_variation_by_name(weight)
    except Exception:
        pass
    return f

# ---------- overlay PNG makers ----------
def card(name, lines, pad=(44, 34), radius=30, bg=INK, maxw=None):
    """lines: list of (text, size, weight, color, gap_after)"""
    fonts = [font(s, w) for (_, s, w, _, _) in lines]
    sizes = []
    for (t, s, w, c, g), f in zip(lines, fonts):
        bb = f.getbbox(t)
        sizes.append((bb[2] - bb[0], s))
    tw = max(s[0] for s in sizes)
    th = sum(int(s * 1.18) + g for (_, s, _, _, g) in lines)
    cw, ch = tw + pad[0] * 2, th + pad[1] * 2 - lines[-1][4]
    img = Image.new('RGBA', (cw + 40, ch + 40), (0, 0, 0, 0))
    sh = Image.new('RGBA', img.size, (0, 0, 0, 0))
    ImageDraw.Draw(sh).rounded_rectangle([20, 26, 20 + cw, 26 + ch], radius, fill=(0, 0, 0, 70))
    sh = sh.filter(ImageFilter.GaussianBlur(10))
    img.alpha_composite(sh)
    d = ImageDraw.Draw(img)
    d.rounded_rectangle([20, 20, 20 + cw, 20 + ch], radius, fill=bg)
    y = 20 + pad[1]
    for (t, s, w, c, g), f in zip(lines, fonts):
        bb = f.getbbox(t)
        d.text((20 + pad[0] - bb[0], y - bb[1] + int(s * 0.06)), t, font=f, fill=c)
        y += int(s * 1.18) + g
    p = os.path.join(OV, name + '.png')
    img.save(p)
    return p

def stat(name, big, label, source=None):
    lines = [(big, 104, 'Bold', WHITE, 6), (label, 34, 'Regular', GREY, 10 if source else 0)]
    if source:
        lines.append((source, 22, 'Regular', DIM, 0))
    return card(name, lines)

def chip(name, text, size=40):
    return card(name, [(text, size, 'Semibold', WHITE, 0)], pad=(34, 22), radius=999 // 10)

def tag(name, text, size=30):
    return card(name, [(text, size, 'Medium', WHITE, 0)], pad=(26, 16), radius=18)

def lower_third(name, title, sub):
    return card(name, [(title, 46, 'Bold', WHITE, 8), (sub, 30, 'Regular', GREY, 0)], pad=(40, 28))

def logo_png(size=420, color=(255, 255, 255)):
    p = os.path.join(OV, f'logo_{size}.png')
    src = Image.open(os.path.join(ROOT, 'logo.svg.png')).convert('L')
    src = src.resize((size, size), Image.LANCZOS)
    alpha = src.point(lambda v: 255 - v)  # dark logo on white -> alpha
    img = Image.new('RGBA', (size, size), color + (0,))
    img.putalpha(alpha)
    img.save(p)
    return p

def logo_chip():
    p = os.path.join(OV, 'logochip.png')
    f = font(84, 'Bold'); t = 'Dialess'
    bb = f.getbbox(t); tw = bb[2] - bb[0]
    L = 110; w = 50 + L + 26 + tw + 60; h = 170
    img = Image.new('RGBA', (w + 40, h + 40), (0, 0, 0, 0))
    sh = Image.new('RGBA', img.size, (0, 0, 0, 0))
    ImageDraw.Draw(sh).rounded_rectangle([20, 28, 20 + w, 28 + h], 40, fill=(0, 0, 0, 80))
    img.alpha_composite(sh.filter(ImageFilter.GaussianBlur(12)))
    d = ImageDraw.Draw(img)
    d.rounded_rectangle([20, 20, 20 + w, 20 + h], 40, fill=(10, 10, 10, 255))
    img.alpha_composite(Image.open(logo_png(L)), (20 + 50, 20 + (h - L) // 2))
    d.text((20 + 50 + L + 26 - bb[0], 20 + (h - (bb[3] - bb[1])) // 2 - bb[1]), t, font=f, fill=WHITE)
    img.save(p)
    return p

def endcard():
    p = os.path.join(OV, 'endcard.png')
    img = Image.new('RGBA', (W, H), (10, 10, 10, 255))
    lg = Image.open(logo_png(300))
    img.alpha_composite(lg, ((W - 300) // 2, 250))
    d = ImageDraw.Draw(img)
    def center(t, f, y, c):
        bb = f.getbbox(t)
        d.text(((W - (bb[2] - bb[0])) // 2 - bb[0], y), t, font=f, fill=c)
    center('Dialess', font(96, 'Bold'), 590, WHITE)
    center('Calls, without the call.', font(44, 'Regular'), 720, GREY)
    center('www.dialess.live   ·   Web · iPhone · Android', font(32, 'Medium'), 820, DIM)
    img.save(p)
    return p

def panel_assets(pw, ph, r=40):
    m = Image.new('L', (pw, ph), 0)
    ImageDraw.Draw(m).rounded_rectangle([0, 0, pw - 1, ph - 1], r, fill=255)
    mp = os.path.join(OV, 'panel_mask.png'); m.save(mp)
    s = Image.new('RGBA', (pw + 80, ph + 80), (0, 0, 0, 0))
    ImageDraw.Draw(s).rounded_rectangle([40, 50, 40 + pw, 50 + ph], r, fill=(0, 0, 0, 110))
    s = s.filter(ImageFilter.GaussianBlur(18))
    ImageDraw.Draw(s).rounded_rectangle([38, 38, 42 + pw, 42 + ph], r + 2, outline=(20, 20, 20, 255), width=4)
    sp = os.path.join(OV, 'panel_shadow.png'); s.save(sp)
    return mp, sp

PW, PH = 486, 864
PX, PY = 1390, 108
TEXT_X = 90  # left wall area for stat cards

# ---------- edit decision list ----------
# Each segment: src file, ranges [(in,out)], speed, overlays [(png, t0, t1, x, y, anim)],
# panel (demo_in, demo_out, slide_in_bool, t0_in_seg) or None, extra audio list
S = 1.08  # explainer speed-up

def build_edl():
    E = []
    hour = tag('hour30', 'UNFAIR WEEKEND VILNIUS  ·  HOUR 30', 28)
    E.append(dict(src='IMG_1060.MOV', ranges=[(4.8, 11.5)], speed=1.0,
                  ov=[(hour, 0.2, 4.5, 60, 50, 'fade')]))
    pickle = card('pickle', [('Food in fridge:', 34, 'Regular', GREY, 4), ('1 pickle', 72, 'Bold', WHITE, 0)])
    E.append(dict(src='IMG_1061.MOV', ranges=[(1.2, 7.6), (9.4, 11.6)], speed=1.0,
                  ov=[(pickle, 4.3, 7.4, 1250, 380, 'slide')]))
    s1 = card('lt1', [('“Picerija, klausau.”', 40, 'Semibold', WHITE, 4), ('Pizzeria, I’m listening.', 26, 'Regular', DIM, 0)])
    s2 = card('lt2', [('“Ką? Nesupratau.”', 40, 'Semibold', WHITE, 4), ('What? I didn’t understand.', 26, 'Regular', DIM, 0)])
    s3 = card('lt3', [('“Ne, angliškai nekalbu. Viso gero.”', 40, 'Semibold', WHITE, 4), ('No, I don’t speak English. Bye.', 26, 'Regular', DIM, 0)])
    pad = 1.8
    # IMG_1057: words "hello..." 0.8-3.12, gap 3.12-5.49, "sorry maybe you speak English" 5.49-7.46
    E.append(dict(src='IMG_1057.MP4', ranges=[(0.3, 11.2)], speed=1.0, freeze_start=pad,
                  ov=[(s1, 0.15, 1.9, 'cx', 880, 'fade'),
                      (s2, 3.3 + pad - 0.3 + 0.1, 5.4 + pad - 0.3, 'cx', 880, 'fade'),
                      (s3, 7.5 + pad - 0.3, 10.6 + pad - 0.3, 'cx', 880, 'fade')],
                  extra=[('lt/lt1.aiff', 0.2, 'phone'), ('lt/lt2.aiff', 3.35 + pad - 0.3, 'phone'),
                         ('lt/lt3.aiff', 7.55 + pad - 0.3, 'phone'), ('busy', 10.5 + pad - 0.3, 'beep')]))
    lg = logo_chip()
    E.append(dict(src='IMG_1016.MOV', ranges=[(0.0, 4.62)], speed=1.0,
                  ov=[(lg, 3.75, 4.62, 'cx', 120, 'pop')]))
    t1 = card('what', [('Dialess', 64, 'Bold', WHITE, 8), ('An AI makes the phone call for you.', 34, 'Regular', GREY, 4), ('In any language.', 34, 'Regular', GREY, 0)])
    E.append(dict(src='IMG_1058.MOV', ranges=[(0.55, 9.2)], speed=S,
                  ov=[(t1, 0.6, 7.9, TEXT_X, 90, 'slide')]))
    E.append(dict(src='IMG_1018.MOV', ranges=[(0.7, 3.75)], speed=S, ov=[]))
    a = stat('st65', '65%', 'of Gen Z feel uncomfortable calling a stranger', 'YouGov, 2026')
    b = stat('st217', '217,290', 'foreign residents in Lithuania', 'Migration Department, 2025')
    c = stat('st2x', '2×', 'more than five years ago', 'LRT, 2026')
    d = stat('st10', '1 in 10', 'people in Vilnius is foreign-born', 'LRT, 2026')
    E.append(dict(src='IMG_1017.MOV', ranges=[(0.0, 17.82)], speed=S,
                  ov=[(a, 1.0 / S, 5.9 / S, TEXT_X, 90, 'slide'), (b, 8.2 / S, 12.1 / S, TEXT_X, 90, 'slide'),
                      (c, 12.2 / S, 14.1 / S, TEXT_X, 90, 'slide'), (d, 14.2 / S, 17.82 / S, TEXT_X, 90, 'slide')]))
    e = stat('st447', '44.7M', 'people in the EU were born outside it', 'Eurostat, 2024')
    f = card('who', [('Built for', 30, 'Regular', GREY, 6), ('Newcomers', 54, 'Bold', WHITE, 4), ('& anyone who hates calls', 34, 'Regular', GREY, 0)])
    g = card('onb', [('First use: under a minute', 34, 'Semibold', WHITE, 12),
                     ('1  Phone number', 32, 'Regular', GREY, 6), ('2  SMS code', 32, 'Regular', GREY, 6), ('3  Pick your language', 32, 'Regular', GREY, 0)])
    E.append(dict(src='IMG_1048.MOV', ranges=[(0.6, 20.5)], speed=S,
                  ov=[(e, 0.3, 8.9 / S, TEXT_X, 90, 'slide'), (f, 9.6 / S, 14.2 / S, TEXT_X, 90, 'slide'),
                      (g, 14.7 / S, 19.9 / S, TEXT_X, 90, 'slide')],
                  panel=(5.0, 16.0, True, 9.0 / S)))
    h = card('credit', [('$2', 84, 'Bold', WHITE, 4), ('free balance for your first call', 32, 'Regular', GREY, 0)])
    E.append(dict(src='IMG_1049.MOV', ranges=[(0.45, 7.1)], speed=S,
                  ov=[(h, 0.6, 6.0, TEXT_X, 90, 'slide')], panel=(16.0, 27.0, False, 0)))
    i = card('onesent', [('One sentence in', 30, 'Regular', GREY, 6), ('“Large pizza, pick-up.”', 46, 'Bold', WHITE, 6), ('→ a call card you confirm', 30, 'Regular', GREY, 0)])
    E.append(dict(src='IMG_1019.MOV', ranges=[(0.75, 9.6)], speed=S,
                  ov=[(i, 3.9 / S, 8.6 / S, TEXT_X, 90, 'slide')], panel=(25.0, 40.0, False, 0)))
    j = card('ask', [('AI doesn’t know?', 42, 'Bold', WHITE, 6), ('It asks you. One tap.', 32, 'Regular', GREY, 0)])
    k = card('voice', [('Or take over by voice', 42, 'Bold', WHITE, 0)])
    E.append(dict(src='IMG_1020.MOV', ranges=[(0.6, 13.65)], speed=S,
                  ov=[(j, 0.2, 4.4 / S, TEXT_X, 90, 'slide'), (k, 4.8 / S, 9.4 / S, TEXT_X, 90, 'slide')],
                  panel=(40.0, 67.0, False, 0)))
    dn = card('done', [('✓ Order placed', 46, 'Bold', (120, 220, 140, 255), 0)])
    E.append(dict(src='IMG_1021.MOV', ranges=[(0.0, 5.55)], speed=S,
                  ov=[(dn, 0.8, 5.0, TEXT_X, 90, 'slide')], panel=(67.0, 76.0, False, 0, True)))
    st = [card('tw', [('Twilio', 46, 'Bold', WHITE, 2), ('the phone call', 28, 'Regular', GREY, 0)]),
          card('el', [('ElevenLabs', 46, 'Bold', WHITE, 2), ('the voice agent', 28, 'Regular', GREY, 0)]),
          card('cl', [('Claude', 46, 'Bold', WHITE, 2), ('plans the call, writes the result', 28, 'Regular', GREY, 0)]),
          card('pl', [('Web  ·  iPhone  ·  Android', 40, 'Bold', WHITE, 0)])]
    # IMG_1023 ranges: drop intro "So now let's learn..." keep from 2.3; cut gap 13.6-14.9
    r23 = [(2.3, 13.6), (14.9, 22.2)]
    def t23(x):  # source time -> seg time
        o = 0
        for a0, a1 in r23:
            if x <= a1:
                return (o + max(0, x - a0)) / S
            o += a1 - a0
        return o / S
    E.append(dict(src='IMG_1023.MOV', ranges=r23, speed=S,
                  ov=[(st[0], t23(2.6), t23(22.2), 1380, 120, 'slide'), (st[1], t23(5.3), t23(22.2), 1380, 290, 'slide'),
                      (st[2], t23(8.9), t23(22.2), 1380, 460, 'slide'), (st[3], t23(15.0), t23(22.2), 1380, 660, 'slide')]))
    sl = card('solo', [('Built solo. From scratch.', 46, 'Bold', WHITE, 4), ('This weekend.', 46, 'Bold', WHITE, 12), ('Live now  ·  www.dialess.live', 32, 'Regular', GREY, 0)])
    E.append(dict(src='IMG_1047.MOV', ranges=[(0.4, 6.9)], speed=S,
                  ov=[(sl, 0.3, 6.2 / S, TEXT_X, 90, 'slide')]))
    lt = lower_third('whyme', 'Timothee  ·  founder & first user', 'Lives in Vilnius · speaks Russian & English, not Lithuanian')
    E.append(dict(src='IMG_1045.MOV', ranges=[(0.7, 16.0), (19.6, 22.3), (29.0, 30.7)], speed=S,
                  ov=[(lt, 4.6 / S, 12.5 / S, 60, 820, 'slide')]))
    u = [chip('u1', 'Loud places'), chip('u2', 'Don’t speak the language'), chip('u3', 'Not in the mood to talk')]
    r56 = [(0.8, 6.35), (7.6, 11.06)]
    E.append(dict(src='IMG_1056.MOV', ranges=r56, speed=S,
                  ov=[(u[0], 4.4 / S, 9.0, TEXT_X, 110, 'slide'), (u[1], 5.9 / S, 9.0, TEXT_X, 240, 'slide'),
                      (u[2], 7.6 / S, 9.0, TEXT_X, 370, 'slide')]))
    v = [chip('v1', 'Book the dentist'), chip('v2', 'Call the landlord'), chip('v3', 'Move your haircut')]
    E.append(dict(src='IMG_1051.MOV', ranges=[(0.0, 7.5)], speed=S,
                  ov=[(v[0], 0.1, 7.0, TEXT_X, 110, 'slide'), (v[1], 0.95 / S, 7.0, TEXT_X, 240, 'slide'),
                      (v[2], 2.0 / S, 7.0, TEXT_X, 370, 'slide')]))
    url = card('url', [('www.dialess.live', 64, 'Bold', WHITE, 6), ('Works today  ·  Web · iPhone · Android', 30, 'Regular', GREY, 0)])
    E.append(dict(src='IMG_1052.MOV', ranges=[(0.5, 3.95)], speed=1.0,
                  ov=[(url, 0.1, 3.45, TEXT_X, 90, 'slide')]))
    E.append(dict(src='IMG_1055.MOV', ranges=[(0.0, 5.3)], speed=1.0, ov=[]))
    E.append(dict(endcard=endcard(), dur=3.0))
    return E

# ---------- rendering ----------
def run(cmd):
    r = subprocess.run(cmd, capture_output=True, text=True)
    if r.returncode != 0:
        print(' '.join(cmd)); print(r.stderr[-3000:]); sys.exit(1)

VOICE = 'highpass=f=80,afftdn=nf=-28:tn=1,equalizer=f=200:t=q:w=1:g=-2,equalizer=f=3500:t=q:w=1.2:g=2.5,acompressor=threshold=-22dB:ratio=3:attack=8:release=120:makeup=3,loudnorm=I=-16:TP=-1.5:LRA=7,aresample=48000,asetpts=N/SR/TB'

def render(idx, seg):
    out = os.path.join(SEGS, f'seg{idx:02d}.mp4')
    if 'endcard' in seg:
        run(['ffmpeg', '-v', 'error', '-y', '-loop', '1', '-t', str(seg['dur']), '-i', seg['endcard'],
             '-f', 'lavfi', '-t', str(seg['dur']), '-i', 'anullsrc=r=48000:cl=stereo',
             '-vf', f'format=yuv420p,fps={FPS},fade=t=in:st=0:d=0.5', '-c:v', 'libx264', '-preset', 'veryfast',
             '-crf', '18', '-c:a', 'aac', '-b:a', '192k', '-shortest', out])
        return out
    src = os.path.join(SRC, seg['src'])
    sp = seg['speed']
    inputs, fc = [], []
    n = len(seg['ranges'])
    for k, (a, b) in enumerate(seg['ranges']):
        inputs += ['-ss', f'{a:.3f}', '-to', f'{b:.3f}', '-i', src]
    vparts = []
    for k in range(n):
        fc.append(f'[{k}:v]scale={W}:{H}:force_original_aspect_ratio=increase,crop={W}:{H},fps={FPS},setsar=1,setpts=PTS-STARTPTS[v{k}]')
        fc.append(f'[{k}:a:0]aresample=48000,aformat=channel_layouts=stereo,asetpts=PTS-STARTPTS[a{k}]')
        vparts.append(f'[v{k}][a{k}]')
    fc.append(''.join(vparts) + f'concat=n={n}:v=1:a=1[vc][ac]')
    vchain = f'[vc]setpts=PTS/{sp}' if sp != 1 else '[vc]null'
    achain = f'[ac]{VOICE}' + (f',atempo={sp}' if sp != 1 else '')
    fz = seg.get('freeze_start', 0)
    if fz:
        vchain += f',tpad=start_mode=clone:start_duration={fz}'
        achain += f',adelay={int(fz*1000)}:all=1'
    fc.append(vchain + '[base0]')
    fc.append(achain + '[voice]')
    nin = n
    cur = 'base0'
    # panel
    pan = seg.get('panel')
    if pan:
        d0, d1, slide, t0 = pan[0], pan[1], pan[2], pan[3]
        slide_out = len(pan) > 4 and pan[4]
        segdur = sum(b - a for a, b in seg['ranges']) / sp + fz
        mp, shp = panel_assets(PW, PH)
        inputs += ['-ss', f'{d0:.3f}', '-to', f'{d1:.3f}', '-i', DEMO, '-i', mp, '-i', shp]
        di, mi, si = nin, nin + 1, nin + 2
        nin += 3
        visible = segdur - t0
        rate = (d1 - d0) / visible
        fc.append(f'[{di}:v]fps={FPS},setpts=(PTS-STARTPTS)/{rate:.4f},scale={PW}:{PH},format=rgba,setpts=PTS+{t0:.3f}/TB[dv]')
        fc.append(f'[{mi}:v]format=gray,loop=-1:size=1,setpts=N/{FPS}/TB[mk]')
        fc.append(f'[dv][mk]alphamerge[dp]')
        if slide:
            xexp = f"if(lt(t,{t0}),{W},{PX}+({W}-{PX})*pow(max(0,1-(t-{t0})/0.45),3))"
        elif slide_out:
            te = segdur - 0.45
            xexp = f"if(lt(t,{te:.3f}),{PX},{PX}+({W}-{PX})*pow(min(1,(t-{te:.3f})/0.45),3))"
        else:
            xexp = str(PX)
        fc.append(f'[{si}:v]format=rgba,loop=-1:size=1,setpts=N/{FPS}/TB[shl]')
        fc.append(f"[{cur}][shl]overlay=x='{xexp}-40':y={PY-40}:shortest=1:eval=frame[pb1]")
        fc.append(f"[pb1][dp]overlay=x='{xexp}':y={PY}:eof_action=repeat:eval=frame[pb2]")
        cur = 'pb2'
    # overlays
    for oi, (png, t0, t1, x, y, anim) in enumerate(seg.get('ov', [])):
        im = Image.open(png); ow, oh = im.size
        inputs += ['-loop', '1', '-i', png]
        k = nin; nin += 1
        if x == 'cx':
            x = (W - ow) // 2
        fo = max(t0, t1 - 0.3)
        fc.append(f'[{k}:v]format=rgba,fade=t=in:st={t0:.3f}:d=0.3:alpha=1,fade=t=out:st={fo:.3f}:d=0.3:alpha=1[o{oi}]')
        if anim == 'slide':
            xe = f"{x}-60*pow(max(0,1-(t-{t0:.3f})/0.4),3)"
            ye = str(y)
        elif anim == 'pop':
            xe, ye = str(x), f"{y}+40*pow(max(0,1-(t-{t0:.3f})/0.35),3)"
        else:
            xe, ye = str(x), str(y)
        fc.append(f"[{cur}][o{oi}]overlay=x='{xe}':y='{ye}':enable='between(t,{t0:.3f},{t1:.3f})':shortest=1:eval=frame[c{oi}]")
        cur = f'c{oi}'
    fc.append('[voice]anull[aout]')
    fc.append(f'[{cur}]format=yuv420p[vout]')
    cmd = ['ffmpeg', '-v', 'error', '-y', '-hwaccel', 'videotoolbox'] + inputs + [
        '-filter_complex', ';'.join(fc), '-map', '[vout]', '-map', '[aout]',
        '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '18', '-r', str(FPS),
        '-c:a', 'aac', '-b:a', '192k', '-ar', '48000', '-shortest', out]
    run(cmd)
    if seg.get('extra'):
        mix_extras(out, seg['extra'])
    return out

def mix_extras(out, extras):
    tmp = out.replace('.mp4', '_v.mp4')
    os.replace(out, tmp)
    inputs, fc, amix = ['-i', tmp], [], ['[0:a]']
    for ei, (path, at, kind) in enumerate(extras):
        if path == 'busy':
            inputs += ['-f', 'lavfi', '-t', '1.6', '-i', "aevalsrc='0.25*sin(2*PI*425*t)*lt(mod(t,0.5),0.25)':s=48000"]
        else:
            inputs += ['-i', os.path.join(ROOT, path)]
        flt = 'aresample=48000,aformat=channel_layouts=stereo'
        if kind == 'phone':
            flt += ',highpass=f=350,lowpass=f=3200,acompressor=threshold=-18dB:ratio=4,loudnorm=I=-19:TP=-2,aresample=48000,asetpts=N/SR/TB'
        flt += f',adelay={int(at*1000)}:all=1'
        fc.append(f'[{ei+1}:a]{flt}[x{ei}]')
        amix.append(f'[x{ei}]')
    fc.append(''.join(amix) + f'amix=inputs={len(amix)}:duration=first:normalize=0[a]')
    run(['ffmpeg', '-v', 'error', '-y'] + inputs + ['-filter_complex', ';'.join(fc), '-map', '0:v', '-map', '[a]',
         '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-ar', '48000', out])
    os.remove(tmp)

def assemble(n):
    lst = os.path.join(SEGS, 'list.txt')
    with open(lst, 'w') as f:
        for i in range(n):
            f.write(f"file 'seg{i:02d}.mp4'\n")
    tmp = os.path.join(SEGS, 'joined.mp4')
    run(['ffmpeg', '-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', lst, '-c', 'copy', tmp])
    final = os.path.join(OUT, 'dialess_cut.mp4')
    run(['ffmpeg', '-v', 'error', '-y', '-i', tmp, '-c:v', 'copy',
         '-af', 'loudnorm=I=-15:TP=-1.5:LRA=9', '-c:a', 'aac', '-b:a', '192k', '-ar', '48000',
         '-movflags', '+faststart', final])
    return final

if __name__ == '__main__':
    E = build_edl()
    which = [int(a) for a in sys.argv[1:] if a.isdigit()]
    todo = which or range(len(E))
    for i in todo:
        print('render', i, E[i].get('src', 'endcard'), flush=True)
        render(i, E[i])
    if not which or 'assemble' in sys.argv:
        print(assemble(len(E)))

#!/usr/bin/env python3
"""Synthesised (royalty-free, made here) music bed + UI sound effects, mixed onto out/dialess_cut.mp4.
Run after build.py:  python3 music.py   -> out/dialess_final.mp4
"""
import os, subprocess, json
import numpy as np
from scipy.io import wavfile
from scipy.signal import butter, sosfilt
import build

SR = 48000
ROOT = build.ROOT
rng = np.random.default_rng(7)

def segdurs():
    E = build.build_edl()
    d = []
    for i in range(len(E)):
        p = os.path.join(build.SEGS, f'seg{i:02d}.mp4')
        r = subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', p], capture_output=True, text=True)
        d.append(float(r.stdout))
    return E, d

def lp(x, f, order=2):
    return sosfilt(butter(order, f, 'low', fs=SR, output='sos'), x)

def hp(x, f, order=2):
    return sosfilt(butter(order, f, 'high', fs=SR, output='sos'), x)

def note(m):
    return 440.0 * 2 ** ((m - 69) / 12)

def music(total, start, end_card_start):
    n = int(total * SR)
    out = np.zeros((n, 2))
    bpm = 88; beat = 60 / bpm; bar = beat * 4
    # Am9, Fmaj7, Cmaj7/E, G6sus  (MIDI)
    chords = [[45, 57, 60, 64, 67, 71], [41, 57, 60, 64, 65, 69], [40, 55, 59, 60, 64, 67], [43, 55, 59, 62, 64, 67]]
    arp = [[69, 72, 76, 79], [69, 72, 76, 77], [67, 71, 72, 76], [67, 71, 74, 79]]
    t0 = start
    ci = 0
    while t0 < total:
        dur = bar * 2
        ch = chords[ci % 4]
        L = int((dur + 1.5) * SR)
        t = np.arange(L) / SR
        env = np.minimum(1, t / 0.8) * np.exp(-np.maximum(0, t - dur) / 0.5)
        pad = np.zeros((L, 2))
        for k, m in enumerate(ch):
            f = note(m)
            for det, pan in ((-0.12, 0.3), (0.12, 0.7)):
                ff = f * 2 ** (det / 12 * 0.1)
                w = (2 * ((ff * t) % 1) - 1)  # saw
                amp = 0.06 if m < 50 else 0.035
                pad[:, 0] += w * amp * (1 - pan)
                pad[:, 1] += w * amp * pan
        pad[:, 0] = lp(pad[:, 0], 900); pad[:, 1] = lp(pad[:, 1], 900)
        pad *= env[:, None]
        # soft pluck arpeggio, 8th notes
        ap = arp[ci % 4]
        for s in range(16):
            ts = s * beat / 2
            m = ap[s % 4] + (12 if s % 8 == 7 else 0)
            Lp = int(1.2 * SR); tp = np.arange(Lp) / SR
            pl = np.sin(2 * np.pi * note(m) * tp) * np.exp(-tp * 5) * 0.05
            pl += np.sin(2 * np.pi * note(m) * 2 * tp) * np.exp(-tp * 9) * 0.012
            a = int(ts * SR)
            pan = 0.35 + 0.3 * ((s % 4) / 3)
            seg = pad[a:a + Lp]
            seg[:, 0] += pl[:len(seg)] * (1 - pan)
            seg[:, 1] += pl[:len(seg)] * pan
        # soft kick + hat for gentle pulse
        for b in range(8):
            a = int(b * beat * SR)
            Lk = int(0.35 * SR); tk = np.arange(Lk) / SR
            kick = np.sin(2 * np.pi * (50 + 60 * np.exp(-tk * 30)) * tk) * np.exp(-tk * 9) * 0.10
            pad[a:a + Lk] += kick[:len(pad[a:a + Lk])][:, None]
            ah = int((b + 0.5) * beat * SR)
            Lh = int(0.06 * SR)
            hat = hp(rng.standard_normal(Lh), 7000) * np.exp(-np.arange(Lh) / SR * 60) * 0.02
            pad[ah:ah + Lh] += hat[:len(pad[ah:ah + Lh])][:, None]
        a = int(t0 * SR)
        e = min(n, a + L)
        out[a:e] += pad[:e - a]
        t0 += dur; ci += 1
    # fade in, tail fade at end
    t = np.arange(n) / SR
    g = np.clip((t - start) / 2.5, 0, 1)
    g *= np.clip((total - t) / 2.0, 0, 1)
    # slightly louder on end card
    g *= np.where(t >= end_card_start, 1.8, 1.0)
    out *= g[:, None]
    return out

def whoosh(dur=0.45, amp=0.12):
    L = int(dur * SR); t = np.arange(L) / SR
    x = rng.standard_normal(L)
    # sweep band by mixing lowpassed versions with moving weight
    lo = lp(x, 600); hi = hp(lp(x, 5000), 1500)
    w = t / dur
    y = lo * (1 - w) + hi * w
    env = np.sin(np.pi * np.clip(t / dur, 0, 1)) ** 2
    return y * env * amp

def chime():
    L = int(1.2 * SR); t = np.arange(L) / SR
    y = np.zeros(L)
    for f, d in ((1046.5, 0), (1568.0, 0.11)):
        a = int(d * SR); tt = t[:L - a]
        y[a:] += np.sin(2 * np.pi * f * tt) * np.exp(-tt * 6) * 0.10
    return y

def pop():
    L = int(0.25 * SR); t = np.arange(L) / SR
    return np.sin(2 * np.pi * (300 + 500 * np.exp(-t * 40)) * t) * np.exp(-t * 18) * 0.18

def add(buf, x, at):
    a = int(at * SR)
    if a >= len(buf): return
    e = min(len(buf), a + len(x))
    if x.ndim == 1:
        buf[a:e] += x[:e - a][:, None]
    else:
        buf[a:e] += x[:e - a]

def main():
    E, d = segdurs()
    starts = np.concatenate([[0], np.cumsum(d)])
    total = starts[-1]
    mstart = starts[3] + 3.6  # with "Dialess!" moment
    buf = music(total, mstart, starts[19])
    buf *= 10 ** (-6 / 20)
    # SFX
    for i, seg in enumerate(E):
        for ov in seg.get('ov', []):
            png, t0 = ov[0], ov[1]
            name = os.path.basename(png)
            if name in ('lt1.png', 'lt2.png', 'lt3.png', 'hour30.png'):
                continue
            if name == 'logochip.png':
                add(buf, pop(), starts[i] + t0); continue
            if name == 'done.png':
                add(buf, chime(), starts[i] + t0); continue
            add(buf, whoosh(0.4, 0.07), starts[i] + t0 - 0.1)
        if seg.get('panel') and seg['panel'][2]:
            add(buf, whoosh(0.55, 0.12), starts[i] + seg['panel'][3] - 0.15)
    wav = os.path.join(ROOT, 'music_sfx.wav')
    buf = np.clip(buf, -1, 1)
    wavfile.write(wav, SR, (buf * 32767).astype(np.int16))
    src = os.path.join(build.OUT, 'dialess_cut.mp4')
    dst = os.path.join(build.OUT, 'dialess_final.mp4')
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', src, '-i', wav, '-filter_complex',
                    '[1:a]volume=1.0[m];[0:a][m]amix=inputs=2:duration=first:normalize=0,alimiter=limit=0.89[a]',
                    '-map', '0:v', '-map', '[a]', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', dst], check=True)
    print(dst, total, 'music from', mstart)

if __name__ == '__main__':
    main()

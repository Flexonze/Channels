"""Writes and plays the music for one video.

The score follows the video second by second. While the timer runs it holds
back: a pulse, a bass, a filtered figure that slowly opens up, then a breath of
silence. The answer lands on the beat and the full band comes in. It steps
back whenever the host talks and goes quiet under a song clip. Every level
changes the chords and adds a layer, and each episode gets its own tune.

Everything is synthesized here from oscillators and noise, so there is nothing
to license and nothing for Content ID to match. One style for each art
direction: photo, neon, retro, minimal, sticker.

Reads a job as JSON on stdin:
  {"style": "photo", "seed": "...", "seconds": 540.0, "loop": false, "shift": 0,
   "segments": [{"kind": "question", "at": 4.0, "len": 12.0, "reveal": 8.0, "level": 0}],
   "voice": [[4.2, 6.1]], "clips": [[..]], "out": "/path.wav"}
loop: the music wraps around without a seam; shift: seconds to start into it.
scripts/lib/score.ts calls it. Needs the project virtualenv (numpy, scipy, numba).
"""

import hashlib
import json
import os
import sys

import numpy as np
import soundfile as sf
from numba import njit
from scipy.signal import butter, oaconvolve, sosfilt

SR = 48000
BEAT = 0.5  # 120 beats a minute, the grid in src/episode/timeline.ts
STEP = BEAT / 4  # a sixteenth
BAR = BEAT * 4


def hz(m):
    return 440.0 * 2 ** ((m - 69) / 12)


def rng_for(*parts):
    return np.random.default_rng(int(hashlib.sha1("|".join(map(str, parts)).encode()).hexdigest()[:12], 16))


# ---------- oscillators and filters ----------


@njit(cache=True)
def saw(freq, n, phase):
    """Sawtooth with its edges rounded (polyBLEP), so high notes don't alias."""
    out = np.empty(n)
    p = phase
    for i in range(n):
        dt = freq[i] / 48000.0
        v = 2.0 * p - 1.0
        if p < dt:
            t = p / dt
            v -= t + t - t * t - 1.0
        elif p > 1.0 - dt:
            t = (p - 1.0) / dt
            v -= t * t + t + t + 1.0
        out[i] = v
        p += dt
        if p >= 1.0:
            p -= 1.0
    return out


@njit(cache=True)
def svf(x, cut, q):
    """Low-pass filter whose cutoff can move every sample."""
    out = np.empty_like(x)
    a = b = 0.0
    k = 1.0 / q
    for i in range(len(x)):
        g = np.tan(np.pi * min(cut[i], 20000.0) / 48000.0)
        h = 1.0 / (1.0 + g * (g + k))
        v1 = h * (a + g * (x[i] - b))
        v2 = b + g * v1
        a = 2.0 * v1 - a
        b = 2.0 * v2 - b
        out[i] = v2
    return out


@njit(cache=True)
def smooth(x, up, down):
    """Follow a curve with separate speeds for rising and falling."""
    out = np.empty_like(x)
    y = x[0]
    for i in range(len(x)):
        y += (x[i] - y) * (up if x[i] > y else down)
        out[i] = y
    return out


def axis(sec):
    return np.arange(int(sec * SR)) / SR


def env(sec, a=0.004, d=0.2, s=0.0, r=0.03):
    """Attack, exponential fall to a sustain level, release at the end."""
    t = axis(sec)
    e = np.minimum(1, t / a) * (s + (1 - s) * np.exp(-np.maximum(0, t - a) / d))
    n = min(len(t), int(r * SR))
    e[-n:] *= np.linspace(1, 0, n)
    return e


def band(x, lo, hi, order=2):
    return sosfilt(butter(order, [lo, hi], "bandpass", fs=SR, output="sos"), x)


def high(x, f, order=2):
    return sosfilt(butter(order, f, "highpass", fs=SR, output="sos"), x)


def low(x, f, order=2):
    return sosfilt(butter(order, f, "lowpass", fs=SR, output="sos"), x)


def wide(left, right=None):
    return np.stack([left, left if right is None else right], 1)


def pulse(f, n, width, phase=0.0):
    c = np.full(n, f)
    return 0.5 * (saw(c, n, phase) - saw(c, n, (phase + width) % 1.0))


def stack(m, sec, voices, spread, rng, bend=0.0):
    """Several slightly detuned saws across the stereo field."""
    n = int(sec * SR)
    t = axis(sec)
    out = np.zeros((n, 2))
    for i in range(voices):
        off = 0.0 if voices == 1 else (i / (voices - 1) * 2 - 1)
        f = hz(m + off * spread + bend * np.exp(-t / 0.03))
        s = saw(np.broadcast_to(f, n).copy(), n, rng.random())
        pan = 0.5 + off * 0.42
        out[:, 0] += s * np.cos(pan * np.pi / 2)
        out[:, 1] += s * np.sin(pan * np.pi / 2)
    return out / np.sqrt(voices)


def filtered(x, cut, q=0.8):
    c = np.broadcast_to(cut, len(x)).copy()
    return np.stack([svf(x[:, 0].copy(), c, q), svf(x[:, 1].copy(), c, q)], 1)


# ---------- instruments: each returns a stereo note ----------


def bass_saw(m, sec, bright, rng):
    t = axis(sec)
    x = stack(m, sec, 2, 0.05, rng) * 0.7 + wide(np.sin(2 * np.pi * hz(m) * t)) * 0.8
    cut = 140 + bright * np.exp(-t / 0.11)
    return np.tanh(filtered(x, cut, 1.3) * 1.5) * env(sec, 0.004, 0.5, 0.55)[:, None] * 0.75


def bass_sub(m, sec, bright, rng):
    t = axis(sec)
    f = hz(m)
    ph = 2 * np.pi * np.cumsum(f * (1 + 0.6 * np.exp(-t / 0.012))) / SR
    x = np.sin(ph) + 0.22 * np.sin(2 * ph) * np.exp(-t / 0.15) + 0.08 * np.sin(3 * ph)
    return wide(np.tanh(x * 1.4) * env(sec, 0.005, 0.45, 0.6)) * 0.8


def bass_funk(m, sec, bright, rng):
    """Plucked electric bass: FM with a fast-fading snap."""
    t = axis(sec)
    f = hz(m)
    snap = (1.2 + bright / 900) * np.exp(-t / 0.045) + 0.5 * np.exp(-t / 0.35)
    x = np.sin(2 * np.pi * f * t + snap * np.sin(2 * np.pi * f * t)) + 0.35 * np.sin(2 * np.pi * f * 2 * t) * np.exp(-t / 0.12)
    return wide(np.tanh(x * 1.25) * env(sec, 0.003, 0.4, 0.35)) * 0.75


def epiano(m, sec, rng):
    t = axis(sec)
    f = hz(m)
    tine = np.sin(2 * np.pi * f * 14 * t) * np.exp(-t / 0.05) * 0.35
    x = np.sin(2 * np.pi * f * t + 0.9 * np.exp(-t / 0.5) * np.sin(2 * np.pi * f * t) + tine)
    x = x * env(sec, 0.004, 1.1, 0.12, 0.12)
    trem = 0.18 * np.sin(2 * np.pi * 4.0 * t + rng.random() * 6)
    return np.stack([x * (1 + trem), x * (1 - trem)], 1) * 0.4


def stab(m, sec, rng):
    """Brassy synth chord note: the filter blares open and closes."""
    t = axis(sec)
    x = stack(m, sec, 5, 0.14, rng, bend=-0.5)
    return filtered(x, 1100 + 7000 * np.minimum(1, t / 0.018) * np.exp(-t / 0.2), 0.9) * env(sec, 0.006, 0.3, 0.35, 0.06)[:, None] * 0.34


def pad(m, sec, rng):
    x = stack(m, sec, 5, 0.12, rng)
    return filtered(x, 4200.0, 0.7) * env(sec, min(0.12, sec / 4), 9, 0.9, min(0.3, sec / 3))[:, None] * 0.2


def organ(m, sec, rng):
    t = axis(sec)
    f = hz(m)
    x = sum(g * np.sin(2 * np.pi * f * h * t + i) for i, (h, g) in enumerate([(0.5, 0.5), (1, 1), (1.5, 0.35), (2, 0.6), (3, 0.28), (4, 0.22)]))
    click = high(rng.standard_normal(len(t)), 3000) * np.exp(-t / 0.004) * 0.25
    spin = 0.22 * np.sin(2 * np.pi * 6.3 * t)
    x = np.tanh(x * 0.5 + click) * env(sec, 0.005, 2, 0.85, 0.04)
    return np.stack([x * (1 + spin), x * (1 - spin)], 1) * 0.3


def strings(m, sec, rng):
    """Short bowed note, the ticking figure under a news bulletin."""
    t = axis(sec)
    x = stack(m, sec, 4, 0.09, rng)
    x = filtered(x, 1800 + 4200 * np.exp(-t / 0.07), 0.8)
    return x * env(sec, 0.012, 0.11, 0.1, 0.03)[:, None] * 0.42


def clav(m, sec, rng):
    t = axis(sec)
    n = len(t)
    x = pulse(hz(m), n, 0.18, rng.random())
    wah = 700 + 2300 * np.exp(-t / 0.05)
    y = svf(x, wah, 3.2) - 0.35 * svf(x, np.full(n, 350.0), 0.8)
    return wide(np.tanh(y * 1.3) * env(sec, 0.002, 0.09, 0.05, 0.02)) * 0.34


def pluck(m, sec, rng):
    t = axis(sec)
    x = stack(m, sec, 3, 0.08, rng)
    return filtered(x, 700 + 6000 * np.exp(-t / 0.07), 1.2) * env(sec, 0.002, 0.14, 0.05, 0.03)[:, None] * 0.4


def arp(m, sec, rng):
    t = axis(sec)
    x = 0.6 * pulse(hz(m), len(t), 0.35, rng.random()) + 0.4 * pulse(hz(m + 0.07), len(t), 0.5, rng.random())
    return wide(svf(x, 900 + 5600 * np.exp(-t / 0.09), 1.6) * env(sec, 0.002, 0.16, 0.12, 0.03)) * 0.34


def kalimba(m, sec, rng):
    t = axis(sec)
    f = hz(m)
    x = np.sin(2 * np.pi * f * t + 0.5 * np.exp(-t / 0.04) * np.sin(2 * np.pi * f * 5.4 * t)) * np.exp(-t / 0.28)
    x += 0.2 * np.sin(2 * np.pi * f * 3 * t) * np.exp(-t / 0.05)
    pan = 0.5 + 0.25 * np.sin(m * 1.7)
    return np.stack([x * np.cos(pan * np.pi / 2), x * np.sin(pan * np.pi / 2)], 1) * env(sec, 0.002, 5, 1, 0.04)[:, None] * 0.55


def bell(m, sec, rng):
    t = axis(sec)
    f = hz(m)
    x = np.sin(2 * np.pi * f * t + 1.3 * np.exp(-t / 0.18) * np.sin(2 * np.pi * f * 3.5 * t)) * np.exp(-t / 0.4)
    return wide(x * env(sec, 0.002, 5, 1, 0.05)) * 0.34


def lead(m, sec, rng):
    t = axis(sec)
    n = len(t)
    f = hz(m + 0.12 * np.sin(2 * np.pi * 5.4 * t) * np.minimum(1, t / 0.25) - 0.6 * np.exp(-t / 0.025))
    x = 0.6 * saw(f, n, 0.0) + 0.5 * saw(f * 1.004, n, 0.3)
    return wide(svf(x, np.full(n, 4200.0), 0.9) * env(sec, 0.012, 0.8, 0.6, 0.08)) * 0.26


# ---------- drums ----------


def kick(rng, deep=48.0, punch=1.0):
    t = axis(0.42)
    ph = 2 * np.pi * np.cumsum(deep + 170 * np.exp(-t / 0.022) + 40 * np.exp(-t / 0.09)) / SR
    x = np.sin(ph) * np.exp(-t / 0.15) + high(rng.standard_normal(len(t)), 2500) * np.exp(-t / 0.003) * 0.3 * punch
    return wide(np.tanh(x * 1.9) * env(0.42, 0.0008, 9, 1, 0.05)) * 0.9


def snare(rng, tone=190.0, tail=0.12):
    t = axis(0.36)
    body = np.sin(2 * np.pi * np.cumsum(tone * (1 + 0.5 * np.exp(-t / 0.012))) / SR) * np.exp(-t / 0.07)
    a, b = (band(rng.standard_normal(len(t)), 900, 9500) * np.exp(-t / tail) for _ in range(2))
    return np.tanh(np.stack([body * 0.8 + a * 0.9, body * 0.8 + b * 0.9], 1) * 1.3) * env(0.36, 0.0008, 9, 1, 0.05)[:, None] * 0.55


def clap(rng):
    t = axis(0.34)
    e = sum(np.where(t >= d, np.exp(-(t - d) / 0.007), 0) for d in (0, 0.011, 0.023)) * 0.6 + np.where(t >= 0.03, np.exp(-(t - 0.03) / 0.075), 0)
    return np.stack([band(rng.standard_normal(len(t)), 800, 5200) * e for _ in range(2)], 1) * 0.62


METAL = [205.3, 304.4, 369.6, 522.7, 800.0, 1200.0]


def hat(rng, open_=False):
    sec = 0.34 if open_ else 0.07
    t = axis(sec)
    x = sum(np.sign(np.sin(2 * np.pi * f * 1.34 * t + rng.random() * 6)) for f in METAL) / 6 + rng.standard_normal(len(t)) * 0.5
    x = high(x, 7200, 4) * np.exp(-t / (0.11 if open_ else 0.018)) * env(sec, 0.0008, 9, 1, 0.02)
    return np.stack([x * 0.9, x * 0.7], 1) * 0.42


def shaker(rng):
    t = axis(0.1)
    x = band(rng.standard_normal(len(t)), 4500, 12000) * np.sin(np.pi * np.minimum(1, t / 0.1)) ** 2
    return np.stack([x * 0.55, x * 0.9], 1) * 0.36


def rim(rng):
    t = axis(0.08)
    x = (np.sin(2 * np.pi * 1720 * t) + 0.7 * np.sin(2 * np.pi * 820 * t)) * np.exp(-t / 0.009) + high(rng.standard_normal(len(t)), 3000) * np.exp(-t / 0.002) * 0.4
    return np.stack([x * 0.85, x * 0.6], 1) * 0.5


def conga(rng, f=210.0):
    t = axis(0.24)
    x = np.sin(2 * np.pi * np.cumsum(f * (1 + 0.16 * np.exp(-t / 0.02))) / SR) * np.exp(-t / 0.065) + band(rng.standard_normal(len(t)), 600, 3500) * np.exp(-t / 0.008) * 0.5
    return np.stack([x * 0.6, x * 0.9], 1) * 0.5


def cowbell(rng):
    t = axis(0.2)
    x = pulse(562.0, len(t), 0.5) + pulse(845.0, len(t), 0.5)
    return np.stack([band(x, 500, 3200) * np.exp(-t / 0.055)] * 2, 1) * 0.28


def tom(rng, f):
    t = axis(0.4)
    x = np.sin(2 * np.pi * np.cumsum(f * (1 + 0.9 * np.exp(-t / 0.035))) / SR) * np.exp(-t / 0.13)
    return wide(np.tanh(x * 1.5) * env(0.4, 0.001, 9, 1, 0.05)) * 0.6


def crash(rng, sec=1.9):
    t = axis(sec)
    side = [high(rng.standard_normal(len(t)), 4200) * np.exp(-t / 0.5) for _ in range(2)]
    metal = high(sum(np.sin(2 * np.pi * f * 7.3 * t + i) for i, f in enumerate(METAL)), 4000) * np.exp(-t / 0.35) * 0.12
    return np.stack([s + metal for s in side], 1) * env(sec, 0.001, 9, 1, 0.3)[:, None] * 0.3


def riser(rng, sec):
    t = axis(sec)
    p = t / sec
    x = np.stack([rng.standard_normal(len(t)) for _ in range(2)], 1)
    x = filtered(x, 300 + 7500 * p**2, 2.2)
    return high(x.T, 250).T * (p**2.4)[:, None] * 0.3


def boom(rng):
    t = axis(1.1)
    x = np.sin(2 * np.pi * np.cumsum(38 + 60 * np.exp(-t / 0.06)) / SR) * np.exp(-t / 0.32)
    return wide(np.tanh(x * 1.5) * env(1.1, 0.002, 9, 1, 0.2)) * 0.6


# ---------- harmony: everything in C major and A minor, like the sound effects ----------

CHORDS = {
    "Am7": (33, [57, 60, 64, 67]),
    "Fmaj7": (29, [57, 60, 64, 65]),
    "C": (36, [55, 60, 64, 67]),
    "Cmaj7": (36, [55, 59, 62, 64]),
    "G": (31, [55, 59, 62, 67]),
    "G7": (31, [53, 59, 62, 65]),
    "Em7": (28, [55, 59, 62, 64]),
    "Dm7": (26, [57, 60, 62, 65]),
    "Dm9": (26, [53, 57, 60, 64]),
    "F": (29, [53, 57, 60, 65]),
    "Am": (33, [57, 60, 64, 69]),
}
PROGRESSIONS = {
    "photo": [["Am", "Am", "F", "G"], ["Am", "F", "Dm7", "Em7"], ["F", "G", "Am", "Am"], ["Dm7", "F", "Am", "G"]],
    "neon": [["Am7", "Fmaj7", "C", "G"], ["Fmaj7", "G", "Am7", "Em7"], ["Am7", "Em7", "Fmaj7", "G"], ["Dm7", "Am7", "Fmaj7", "G"]],
    "retro": [["Dm7", "G7", "Cmaj7", "Am7"], ["Fmaj7", "Em7", "Dm7", "G7"], ["Am7", "Dm7", "G7", "Cmaj7"], ["Fmaj7", "G7", "Em7", "Am7"]],
    "minimal": [["Am7", "Dm9", "Fmaj7", "Em7"], ["Dm9", "Em7", "Am7", "Am7"], ["Fmaj7", "Cmaj7", "Dm9", "Em7"], ["Am7", "Fmaj7", "Dm9", "G7"]],
    "sticker": [["C", "Am7", "Fmaj7", "G"], ["Fmaj7", "G", "Em7", "Am7"], ["Am7", "Fmaj7", "C", "G"], ["Dm7", "G7", "C", "Am7"]],
}
SCALE = [60, 62, 64, 67, 69, 72, 74, 76, 79, 81]  # C major pentatonic, for tunes

# Sixteen steps a bar. Digits are loudness, dots are rests. "wait" plays under
# the timer, "full" once the answer is out.
STYLES = {
    "photo": {
        "bass": bass_saw, "bright": 1500, "figure": strings, "chord": stab, "tune": pluck, "swing": 0.0,
        "wait": {"kick": "8.......6.......", "hat": "4.3.4.3.4.3.4.35", "bass": "7.......5...5...", "figure": ["7.5.6.5.7.5.6.5.", "7.557.557.557.55"]},
        "full": {"kick": "9..6..8...7.6...", "snare": "....9.......9..3", "hat": "63536353635363.5", "open": "..............5.", "bass": "8.6..7.68.6..7.7", "figure": ["7.5.6.5.7.5.6.5.", "7.557.557.557.55"], "chord": "8.....7.........", "tune": True},
    },
    "neon": {
        "bass": bass_saw, "bright": 1100, "figure": arp, "chord": pad, "tune": lead, "swing": 0.0, "hold": True,
        "wait": {"kick": "8.......7.......", "hat": "..3...3...3...3.", "bass": "6.5.6.5.6.5.6.5.", "figure": ["6...5...6...5...", "6.5.5.5.6.5.5.5."], "chord": "5..............."},
        "full": {"kick": "9...9...9...9...", "snare": "....9.......9...", "hat": "..5.3.5...5.3.53", "bass": "8666866686668666", "figure": ["6.5.6.5.6.5.6.5.", "6455645564556455"], "chord": "7...............", "tune": True},
    },
    "retro": {
        "bass": bass_funk, "bright": 900, "figure": clav, "chord": organ, "tune": bell, "swing": 0.014,
        "wait": {"kick": "8.......8.......", "hat": "5.3.5.3.5.3.5.3.", "conga": "..5..4.5..5..45.", "bass": "8.....6.7.......", "figure": ["..6...5...6..5..", "6.35..6.35.6.35."]},
        "full": {"kick": "9...9...9...9...", "clap": "....8.......8...", "hat": "5.3.5.3.5.3.5.3.", "open": "..6...6...6...6.", "conga": "4.5..4.54.5..454", "cowbell": "5.....4...4.....", "bass": "8..87..78..87.67", "figure": ["6.35..6.35.6.35.", "6.35.36.35.6.353"], "chord": "..7..7....7.....", "tune": True},
    },
    "minimal": {
        "bass": bass_sub, "bright": 400, "figure": kalimba, "chord": epiano, "tune": kalimba, "swing": 0.01, "hold": True,
        "wait": {"kick": "6.......6.......", "shaker": "3.4.3.4.3.4.3.4.", "bass": "7.........5.....", "figure": ["6..5..4...5.....", "6..5..4.5..4..5."]},
        "full": {"kick": "8...8...8...8...", "rim": "...6..5....6....", "shaker": "4353435343534353", "open": "..3...3...3...3.", "bass": "8..6....7..6..5.", "figure": ["6..5..4.5..4..5.", "6.45..4.5.45..5."], "chord": "7.....5.........", "tune": True},
    },
    "sticker": {
        "bass": bass_funk, "bright": 1300, "figure": pluck, "chord": epiano, "tune": bell, "swing": 0.016,
        "wait": {"kick": "8.......6.......", "rim": "....6.......6...", "hat": "4.4.4.4.4.4.4.4.", "bass": "8.....5.6.......", "figure": ["6...5.4...5.4...", "6..5..4.6..5..4."]},
        "full": {"kick": "9.....7.8.7.....", "clap": "....9.......9...", "hat": "5354535453545354", "open": "......5.......5.", "shaker": "..4...4...4...4.", "bass": "8..7..8.5.8..7.5", "figure": ["6..5..6..5..6.5.", "6.56.56.56.56.5."], "chord": "7..6......6.....", "tune": True},
    },
}


# ---------- the band ----------


class Mix:
    def __init__(self, seconds):
        self.n = int(seconds * SR) + 4 * SR
        self.bus = {k: np.zeros((self.n, 2)) for k in ("drums", "bass", "keys", "figure", "tune", "fx")}
        self.kicks = []
        self.cache = {}

    def note(self, key, make):
        if key not in self.cache:
            self.cache[key] = make()
        return self.cache[key]

    def put(self, bus, x, at, gain=1.0):
        i = int(at * SR)
        if i < 0 or i >= self.n:
            return
        m = min(len(x), self.n - i)
        self.bus[bus][i : i + m] += x[:m] * gain


def vel(c):
    return (int(c) / 9) ** 1.4


def tune_for(rng):
    """A two-bar tune: a short idea, then the same idea answered."""
    steps = sorted(rng.choice([0, 3, 4, 6, 8, 10, 11, 14], size=int(rng.integers(3, 6)), replace=False))
    at = int(rng.integers(3, 7))
    idea = []
    for s in steps:
        at = int(np.clip(at + rng.choice([-2, -1, -1, 1, 1, 2]), 1, len(SCALE) - 2))
        idea.append((int(s), at))
    reply = [(16 + s, int(np.clip(p + (0 if i < len(idea) - 1 else rng.choice([-2, 2])), 0, len(SCALE) - 1))) for i, (s, p) in enumerate(idea)]
    return idea + reply


def compose(job):
    style = STYLES[job["style"]]
    seed = job["seed"]
    loop = job.get("loop", False)
    length = job["seconds"]
    # A loop is played twice and the second pass kept, so every echo and
    # filter is already where it will be when it comes round again.
    passes = 2 if loop else 1
    mix = Mix(length * passes)
    r0 = rng_for(seed, "band")
    progs = [PROGRESSIONS[job["style"]][i] for i in r0.permutation(4)]
    tunes = [tune_for(rng_for(seed, "tune", i)) for i in range(4)]
    fig_shape = r0.permutation([0, 1, 2, 3])

    segs = job["segments"]
    steps = int(round(length / STEP))

    def where(t):
        for s in segs:
            if s["at"] - 1e-6 <= t < s["at"] + s["len"] - 1e-6:
                return s
        return segs[-1]

    clips = job.get("clips", [])

    for p in range(passes):
        base = p * length
        for i in range(steps):
            t = i * STEP
            s = where(t)
            lvl = s.get("level", 0)
            bar, st = divmod(i, 16)
            rng = rng_for(seed, i)
            into = t - s["at"]
            asking = s["kind"] == "question" and into < s["reveal"] - 1e-6
            left = s["reveal"] - into if asking else 0
            clip = any(a - 0.1 <= t < b for a, b in clips)
            # The last bar of the long video is one held chord.
            ending = not loop and t >= length - BAR - 1e-6
            on_card = s["kind"] == "level"
            part = style["wait"] if asking else style["full"]
            late = asking and left <= BAR + 1e-6
            # A breath before the answer: the last eighth is empty.
            hush = asking and left <= STEP * 2 + 1e-6
            last_of_card = (on_card or s["kind"] == "intro") and s["at"] + s["len"] - t <= STEP * 2 + 1e-6
            prog = progs[lvl % 4]
            # A loop turns over every two bars, so its chords change twice a bar.
            root, voicing = CHORDS[prog[(i // 8) % 4] if loop else prog[bar % 4]]
            at = max(0.0, base + t + (style["swing"] if st % 2 else 0) + rng.normal(0, 0.0015))
            hit = lambda: 1 + rng.normal(0, 0.06)

            if ending:
                if st == 0 and bar == steps // 16 - 1:
                    for m in voicing[:3] + [72]:
                        mix.put("keys", mix.note(("end", m), lambda m=m: epiano(m, 3.2, rng) + pad(m, 3.2, rng)), at, 0.9)
                    mix.put("bass", mix.note(("endb",), lambda: style["bass"](36, 2.5, 600, rng)), at, 0.8)
                    mix.put("drums", crash(rng), at, 0.8)
                    mix.put("drums", kick(rng), at)
                continue
            if clip:
                continue

            if not hush and not last_of_card:
                drums = part
                for name, make in (("kick", kick), ("snare", snare), ("clap", clap), ("hat", hat), ("shaker", shaker), ("rim", rim), ("conga", conga), ("cowbell", cowbell)):
                    c = drums.get(name, "." * 16)[st]
                    # Shorts keep a pulse on every beat: no slow start, and the
                    # first thing heard is a beat.
                    if loop and asking and name == "kick" and st % 4 == 0:
                        c = "7"
                    if name == "kick" and on_card and st >= 8:
                        c = "."
                    if c != ".":
                        x = mix.note((name, i % 3), lambda make=make: make(rng_for(name, i % 3)))
                        mix.put("drums", x, at, vel(c) * hit())
                        if name == "kick":
                            mix.kicks.append((at, vel(c)))
                c = drums.get("open", "." * 16)[st]
                if c != ".":
                    mix.put("drums", mix.note(("open", i % 2), lambda: hat(rng_for("open", i % 2), True)), at, vel(c) * hit() * 0.9)
                # Later levels push harder while the timer runs.
                if asking and lvl >= 1 and st % 4 == 2:
                    mix.put("drums", mix.note(("shaker", st % 3), lambda: shaker(rng_for("s", st))), at, 0.35 + 0.08 * lvl)
                if asking and lvl >= 2 and st in (4, 12):
                    mix.put("drums", mix.note(("rimx",), lambda: rim(rng_for("r"))), at, 0.5)
                if asking and lvl >= 3 and st in (7, 10, 15):
                    mix.put("drums", mix.note(("tomx", st), lambda: tom(rng_for("t"), {7: 98, 10: 82, 15: 110}[st])), at, 0.4)
                # The last bar before an answer fills up with sixteenths.
                if late:
                    k = 1 - left / BAR
                    mix.put("drums", mix.note(("hat", i % 3), lambda: hat(rng_for("hat", i % 3))), at, 0.18 + 0.4 * k)

            c = part.get("bass", "." * 16)[st]
            if c != "." and not hush and not last_of_card:
                octave = 12 if (not asking and st % 4 == 2 and job["style"] in ("retro", "neon")) else 0
                fifth = 7 if (not asking and st in (11, 13) and job["style"] in ("photo", "retro", "sticker")) else 0
                m = root + (12 if root < 30 else 0) + octave + fifth
                sec = STEP * (1.8 if not asking else 3.4) if job["style"] != "minimal" else STEP * 3
                bright = style["bright"] * (0.45 if asking else 1)
                mix.put("bass", mix.note(("bass", m, round(sec, 3), asking), lambda: style["bass"](m, sec, bright, rng)), at, vel(c) * hit())

            fig = part["figure"][1 if lvl >= 2 else 0][st]
            if fig != "." and not hush and not last_of_card:
                order = [voicing[j] for j in fig_shape]
                m = order[(i // (1 if job["style"] in ("neon", "minimal") else 2)) % 4] + 12
                if lvl >= 3 and (i // 2) % 4 == 3:
                    m += 12
                sec = STEP * (3 if job["style"] in ("minimal", "neon") else 1.6)
                mix.put("figure", mix.note(("fig", m, sec), lambda: style["figure"](m, sec, rng)), at, vel(fig) * hit())

            c = part.get("chord", "." * 16)[st]
            if c != "." and not hush and not last_of_card:
                sec = (BAR / 2 if loop else BAR) * 0.98 if style.get("hold") else STEP * 2.6
                for m in voicing:
                    mix.put("keys", mix.note(("ch", m, round(sec, 3)), lambda m=m: style["chord"](m, sec, rng_for("ch", m))), at, vel(c))
            if loop and style.get("hold") and st == 8 and not hush and part.get("chord"):
                for m in voicing:
                    mix.put("keys", mix.note(("ch", m, round(BAR / 2 * 0.98, 3)), lambda m=m: style["chord"](m, BAR / 2 * 0.98, rng_for("ch", m))), at, vel("6"))

            # The tune comes out when there's room for it: after the answer,
            # on the cards and at the end.
            if part.get("tune") and not asking and not last_of_card:
                for ts, deg in tunes[lvl % 4]:
                    if ts == (bar % 2) * 16 + st:
                        mix.put("tune", mix.note(("tune", deg), lambda: style["tune"](SCALE[deg] + 12 * (job["style"] in ("retro", "sticker")), 0.42, rng)), at, 0.8 * hit())

        # ---------- moments ----------
        for k, s in enumerate(segs):
            rng = rng_for(seed, "moment", k)
            at = base + s["at"]
            lvl = s.get("level", 0)
            if s["kind"] == "question":
                rv = at + s["reveal"]
                if any(a <= s["at"] + s["reveal"] - 0.6 < b for a, b in clips):
                    continue
                rise = min(BAR if lvl < 2 else BAR * 1.5, s["reveal"] * 0.5)
                mix.put("fx", mix.note(("rise", rise, k % 3), lambda: riser(rng, rise - STEP)), rv - rise, 0.5 + 0.1 * lvl)
                if lvl >= 2:
                    for j in range(6):
                        mix.put("drums", mix.note(("roll", j % 2), lambda: snare(rng_for("roll", j % 2), 210, 0.06)), rv - STEP * 2 - BEAT * 0.75 + j * STEP, 0.12 + 0.05 * j)
                # The answer: a low thump, the chord, and now and then a crash.
                i = int(round((s["at"] + s["reveal"]) / STEP))
                root, voicing = CHORDS[progs[lvl % 4][(i // 8) % 4 if loop else (i // 16) % 4]]
                mix.put("fx", mix.note(("boom",), lambda: boom(rng_for("boom"))), rv, 0.7)
                for m in voicing:
                    mix.put("keys", mix.note(("hit", m), lambda m=m: stab(m, 0.5, rng_for("hit", m)) if job["style"] in ("photo", "neon") else style["chord"](m, 0.6, rng_for("hit", m))), rv, 0.75)
                if s.get("first") or k % 4 == 0:
                    mix.put("drums", mix.note(("crash",), lambda: crash(rng_for("crash"))), rv, 0.5)
            elif s["kind"] in ("level", "intro", "outro"):
                mix.put("drums", mix.note(("crash",), lambda: crash(rng_for("crash"))), at, 0.8)
                mix.put("fx", mix.note(("boom",), lambda: boom(rng_for("boom"))), at, 0.8)
                if s["kind"] != "outro":
                    # Toms tumble into the first question.
                    end = at + s["len"]
                    for j, f in enumerate((150, 150, 120, 120, 95, 95)):
                        mix.put("drums", mix.note(("fill", f), lambda f=f: tom(rng_for("fill"), f)), end - STEP * 2 - (6 - j) * STEP, 0.45 + 0.06 * j)
    return mix, style


# ---------- the desk ----------


def curve(n, points, default):
    """A control curve from (start, end, value), in seconds."""
    c = np.full(n, default, dtype=np.float64)
    for a, b, v in points:
        c[max(0, int(a * SR)) : max(0, int(b * SR))] = v
    return c


def room(seed, sec, dark):
    rng = rng_for("room", seed)
    t = axis(sec)
    ir = np.stack([low(high(rng.standard_normal(len(t)), 220), dark) for _ in range(2)], 1) * np.exp(-t / (sec / 5.5))[:, None]
    ir[: int(0.012 * SR)] *= np.linspace(0, 1, int(0.012 * SR))[:, None]
    return ir / np.sqrt(np.sum(ir**2, axis=0))


# How loud each part sits, by style.
LEVELS = {
    "photo": {"kick": 0.62, "tops": 1.5, "bass": 0.5, "keys": 1.7, "figure": 1.5, "tune": 1.5},
    "neon": {"kick": 0.62, "tops": 1.5, "bass": 0.42, "keys": 2.0, "figure": 1.5, "tune": 1.6},
    "retro": {"kick": 0.62, "tops": 1.3, "bass": 0.5, "keys": 1.5, "figure": 1.6, "tune": 1.5},
    "minimal": {"kick": 0.66, "tops": 1.7, "bass": 0.5, "keys": 1.2, "figure": 1.3, "tune": 1.3},
    "sticker": {"kick": 0.62, "tops": 1.4, "bass": 0.5, "keys": 1.5, "figure": 1.6, "tune": 1.4},
}

# How records balance from bass to treble, in dB of the whole: the middle of
# 40 chart hits from the 2010s, with a little less where a singer would be.
EDGES = [30, 80, 200, 500, 1500, 4000, 9000, 16000]
RECORD = np.array([-5.0, -7.2, -8.2, -9.2, -13.0, -16.5, -21.0])


def tone(x, where):
    """Lean the mix toward a record's balance, most of the way and no further
    than 7 dB in any one place."""
    m = x[where].mean(1)
    size = SR * 2
    f = np.fft.rfftfreq(size, 1 / SR)
    p = np.zeros(len(RECORD))
    for i in range(0, max(1, len(m) - size), size):
        s = np.abs(np.fft.rfft(m[i : i + size] * np.hanning(len(m[i : i + size])), size)) ** 2
        p += np.array([s[(f >= a) & (f < b)].sum() for a, b in zip(EDGES, EDGES[1:])])
    have = 10 * np.log10(p / p.sum() + 1e-12)
    fix = np.clip((RECORD - have) * 0.8, -7, 7)
    mids = np.sqrt(np.array(EDGES[:-1]) * np.array(EDGES[1:]))
    taps = 4097
    ff = np.fft.rfftfreq(taps - 1, 1 / SR)
    gain = 10 ** (np.interp(np.log(np.maximum(ff, 20)), np.log(mids), fix) / 20)
    ir = np.roll(np.fft.irfft(gain), taps // 2)[:taps] * np.hanning(taps - 1)
    return np.stack([oaconvolve(x[:, c], ir, "same") for c in range(2)], 1)


@njit(cache=True)
def follow(x, up, down):
    out = np.empty_like(x)
    y = 0.0
    for i in range(len(x)):
        y += (x[i] - y) * (up if x[i] > y else down)
        out[i] = y
    return out


def glue(x):
    """Gentle compression over everything, so the parts sound played together."""
    lv = np.sqrt(follow((x**2).mean(1), 1 / (0.012 * SR), 1 / (0.16 * SR)) + 1e-9)
    over = np.maximum(1.0, lv / 10 ** (-21 / 20))
    return x * (over**-0.45)[:, None]


def chorus(x, amount):
    """Two slowly wandering copies, one on each side, for width."""
    n = len(x)
    t = np.arange(n) / SR
    m = x.mean(1)
    i = np.arange(n, dtype=np.float64)
    left = np.interp(i - (0.011 + 0.0016 * np.sin(2 * np.pi * 0.43 * t)) * SR, i, m)
    right = np.interp(i - (0.017 + 0.0016 * np.sin(2 * np.pi * 0.37 * t + 2)) * SR, i, m)
    return x + np.stack([left, -right], 1) * amount


def desk(job, mix):
    n = mix.n
    loop = job.get("loop", False)
    length = job["seconds"]
    passes = [0, length] if loop else [0]
    b = mix.bus

    # Bass, chords and the figure dip with each kick, so the low end breathes.
    dip = np.ones(n)
    t = axis(0.32)
    shape = 1 - 0.55 * np.exp(-t / 0.085)
    for at, v in mix.kicks:
        i = int(at * SR)
        m = min(len(shape), n - i)
        dip[i : i + m] = np.minimum(dip[i : i + m], 1 - (1 - shape[:m]) * min(1, v * 1.1))
    b["bass"] *= (0.35 + 0.65 * dip)[:, None]
    b["keys"] *= dip[:, None]
    b["figure"] *= (0.4 + 0.6 * dip)[:, None]

    # While the timer runs, the chords and the figure sound like they're behind
    # a door that slowly opens. The answer throws it open.
    door = np.full(n, 15000.0)
    for off in passes:
        for s in job["segments"]:
            if s["kind"] != "question":
                continue
            a, z = int((off + s["at"]) * SR), int((off + s["at"] + s["reveal"]) * SR)
            if z <= n:
                shut = 1500 if loop else 650
                door[a:z] = shut * (4800 / shut) ** (np.linspace(0, 1, z - a) ** 1.6)
    door = smooth(door, 0.004, 0.0006)
    for k in ("keys", "figure"):
        b[k] = filtered(b[k], door, 0.75)

    # Echo on the figure and the tune, a dotted eighth, bouncing side to side.
    d = int(STEP * 3 * SR)
    send = b["figure"] * 0.22 + b["tune"] * 0.3
    echo = np.zeros_like(send)
    for k in range(1, 5):
        tap = send[: n - d * k] * 0.5**k
        echo[d * k :] += tap[:, ::-1] if k % 2 else tap
    echo = low(high(echo.T, 300).T.T, 5200).T

    wet = b["keys"] * 0.22 + b["figure"] * 0.16 + b["tune"] * 0.3 + echo * 0.4 + b["fx"] * 0.25
    snares = high(b["drums"].T, 500).T * 0.07
    size = {"photo": 1.2, "neon": 2.4, "retro": 1.1, "minimal": 2.2, "sticker": 1.0}[job["style"]]
    ir = room(job["style"], size, 5200)
    verb = np.stack([oaconvolve(wet[:, c] + snares[:, c], ir[:, c])[:n] for c in range(2)], 1) * 0.55

    # Under the host the tune and the bright parts step back further than the
    # rhythm, so the groove carries on and the words stay clear.
    talk = np.ones(n)
    for off in passes:
        for a, z in job.get("voice", []):
            talk[max(0, int((off + a - 0.14) * SR)) : max(0, int((off + z + 0.12) * SR))] = 0.0
    talk = smooth(talk, 1 / (0.28 * SR), 1 / (0.035 * SR))
    under = lambda db: (10 ** (db / 20)) ** (1 - talk)

    g = LEVELS[job["style"]]
    for k in ("keys", "figure"):
        b[k] = chorus(b[k], 0.5 if k == "keys" else 0.35)
    lows, tops = low(b["drums"].T, 180).T, high(b["drums"].T, 180).T
    out = (lows * g["kick"] + tops * g["tops"]) * under(-10)[:, None]
    out += b["bass"] * (g["bass"] * under(-8))[:, None]
    out += b["keys"] * (g["keys"] * under(-13))[:, None]
    out += b["figure"] * (g["figure"] * under(-13))[:, None]
    out += (b["tune"] * g["tune"] + echo * 1.2) * under(-18)[:, None]
    out += (b["fx"] + verb * 1.2) * under(-12)[:, None]

    clip = np.ones(n)
    for off in passes:
        for a, z in job.get("clips", []):
            clip[max(0, int((off + a - 0.15) * SR)) : max(0, int((off + z + 0.1) * SR))] = 0.0
    out *= smooth(clip, 1 / (0.1 * SR), 1 / (0.03 * SR))[:, None]

    out = high(out.T, 32).T
    # Bring the open sections to one level, then round off the peaks.
    start = int((length if loop else 0) * SR)
    keep = out[start : start + int(round(length * SR))]
    free = talk[start : start + len(keep)] > 0.95
    keep = tone(keep, free if free.mean() > 0.1 else np.ones(len(keep), bool))
    level = np.sqrt(np.mean(keep[free] ** 2)) if free.any() else np.sqrt(np.mean(keep**2))
    keep = glue(keep * (10 ** (-20.5 / 20) / level))
    keep = np.tanh(keep * 2.2) / 2.2
    if loop:
        keep = np.roll(keep, -int(round(job.get("shift", 0) * SR)), axis=0)
    else:
        f = int(0.8 * SR)
        keep[-f:] *= np.linspace(1, 0, f)[:, None] ** 1.5
    return keep


def main():
    job = json.load(sys.stdin)
    mix, _ = compose(job)
    out = desk(job, mix)
    os.makedirs(os.path.dirname(job["out"]), exist_ok=True)
    sf.write(job["out"], out, SR, subtype="PCM_16")
    print(json.dumps({"out": job["out"], "seconds": round(len(out) / SR, 3), "peak": round(float(np.abs(out).max()), 3)}))


if __name__ == "__main__":
    main()

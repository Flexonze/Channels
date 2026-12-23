"""Synthesizes the channel's sound effects into public/audio/sfx/.

Everything is generated from sine waves and noise, so there are no license
questions. Run: python3 scripts/make-sfx.py
"""

import os
import wave

import numpy as np

SR = 44100
OUT = os.path.join(os.path.dirname(__file__), "..", "public", "audio", "sfx")
rng = np.random.default_rng(7)


def t_axis(sec):
    return np.arange(int(sec * SR)) / SR


def lowpass(x, cutoff):
    """One-pole lowpass. cutoff may be a scalar or a per-sample array (Hz)."""
    cutoff = np.broadcast_to(cutoff, x.shape)
    a = np.exp(-2 * np.pi * cutoff / SR)
    y = np.empty_like(x)
    acc = 0.0
    for i in range(len(x)):
        acc = (1 - a[i]) * x[i] + a[i] * acc
        y[i] = acc
    return y


def note(freq, sec, decay, harmonics=((1, 1.0),), attack=0.004):
    t = t_axis(sec)
    x = sum(g * np.sin(2 * np.pi * freq * h * t) for h, g in harmonics)
    env = np.minimum(1, t / attack) * np.exp(-t * decay)
    return x * env


def place(buf, x, at):
    i = int(at * SR)
    buf[i : i + len(x)] += x[: len(buf) - i]
    return buf


def write(name, x, peak=0.85):
    x = x / (np.max(np.abs(x)) + 1e-9) * peak
    fade = min(len(x), int(0.005 * SR))
    x[-fade:] *= np.linspace(1, 0, fade)
    data = (np.clip(x, -1, 1) * 32767).astype(np.int16)
    with wave.open(os.path.join(OUT, name), "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes(data.tobytes())
    print(name, f"{len(x) / SR:.2f}s")


def tick(freq):
    t = t_axis(0.09)
    body = note(freq, 0.09, 70, ((1, 1.0), (2.01, 0.35)))
    click = rng.standard_normal(len(t)) * np.exp(-t * 600) * 0.6
    return body + lowpass(click, 6000)


def pop():
    t = t_axis(0.16)
    f = 520 * np.exp(-t * 28) + 170
    x = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * 26)
    x += lowpass(rng.standard_normal(len(t)), 3000) * np.exp(-t * 300) * 0.5
    return x


def whoosh(sec=0.42):
    t = t_axis(sec)
    shape = np.sin(np.pi * np.minimum(1, t / sec)) ** 2
    cutoff = 400 + 3800 * np.sin(np.pi * t / sec) ** 1.5
    n = lowpass(rng.standard_normal(len(t)), cutoff)
    n -= lowpass(n, 250)  # take the rumble out
    return n * shape


def correct():
    buf = np.zeros(int(1.1 * SR))
    bell = ((1, 1.0), (2, 0.28), (3, 0.08))
    place(buf, note(1046.5, 1.0, 5, bell), 0.0)  # C6
    place(buf, note(1568.0, 1.0, 4, bell), 0.085)  # G6
    return buf


def sting():
    buf = np.zeros(int(1.0 * SR))
    pluck = ((1, 1.0), (2, 0.4), (3, 0.18), (4, 0.06))
    for i, f in enumerate([523.25, 659.25, 783.99, 1046.5]):
        place(buf, note(f, 0.8, 7 if i < 3 else 4, pluck), i * 0.065)
    return buf


def times_up():
    buf = np.zeros(int(0.5 * SR))
    place(buf, note(392.0, 0.45, 9, ((1, 1.0), (2, 0.5), (3, 0.3))), 0)
    return buf


def coin():
    """Two quick bright notes: points going up."""
    buf = np.zeros(int(0.45 * SR))
    place(buf, note(1318.5, 0.09, 12, ((1, 1.0), (2, 0.2))), 0.0)
    place(buf, note(1975.5, 0.35, 11, ((1, 1.0), (2, 0.2))), 0.07)
    return buf


def buzz():
    """A friendly "nope" for a fake: two falling, slightly rough notes."""
    buf = np.zeros(int(0.6 * SR))
    rough = ((1, 1.0), (2, 0.6), (3, 0.45), (4, 0.2), (5, 0.12))
    place(buf, lowpass(note(220.0, 0.2, 6, rough), 1800), 0.0)
    place(buf, lowpass(note(174.6, 0.4, 7, rough), 1500), 0.16)
    return buf


def half():
    """Double points are over: one soft step down."""
    buf = np.zeros(int(0.4 * SR))
    place(buf, note(880.0, 0.12, 14), 0.0)
    place(buf, note(659.3, 0.28, 12), 0.09)
    return buf


# Each level starts higher and runs longer. All in C major, the score's key.
RUNS = {
    2: [523.25, 659.25, 783.99, 1046.5],
    3: [659.25, 783.99, 880.0, 1046.5, 1318.5],
    4: [783.99, 880.0, 1046.5, 1318.5, 1568.0, 2093.0],
}


def level(n):
    notes = RUNS[n]
    buf = np.zeros(int((0.9 + 0.07 * len(notes)) * SR))
    pluck = ((1, 1.0), (2, 0.45), (3, 0.22), (4, 0.08))
    for i, f in enumerate(notes):
        place(buf, note(f, 0.8, 8 if i < len(notes) - 1 else 3.5, pluck), i * 0.07)
    return buf


os.makedirs(OUT, exist_ok=True)
write("tick.wav", tick(1900), peak=0.7)
write("tick-last.wav", tick(2500), peak=0.8)
write("pop.wav", pop(), peak=0.8)
write("whoosh.wav", whoosh(), peak=0.6)
write("correct.wav", correct(), peak=0.75)
write("sting.wav", sting(), peak=0.75)
write("times-up.wav", times_up(), peak=0.6)
write("coin.wav", coin(), peak=0.6)
write("buzz.wav", buzz(), peak=0.7)
write("half.wav", half(), peak=0.6)
for n in (2, 3, 4):
    write(f"level-{n}.wav", level(n), peak=0.75)

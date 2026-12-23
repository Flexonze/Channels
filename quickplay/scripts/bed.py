"""Turns a generated track into a loop, and lays loops under a video.

Reads a job as JSON on stdin, one of:
  {"do": "loop", "in": "track.mp3", "out": "loop.wav"}
    finds the beat, sets it to exactly 120 beats a minute and to C major or
    A minor, like the sound effects, cuts a whole number of bars where the end
    runs into the start, and evens the balance and the level.
  {"do": "mix", "tracks": {"groove": "/loop.wav"}, "plan": [{"at": 0, "track": "groove"}], ...}
    with seconds, loop, shift, segments, voice, clips and out as in
    scripts/score.py. The music holds back while the timer runs, ducks a beat
    before the answer, opens on it, and steps back under the host and the clips.
scripts/lib/soundtrack.ts calls it. Needs the project virtualenv.
"""

import json
import os
import subprocess
import sys
import tempfile

import numpy as np
import soundfile as sf
from scipy.signal import butter, resample_poly, sosfiltfilt, sosfilt

from score import tone

SR = 48000
BEAT = 0.5
BAR = BEAT * 4
HOP = 240  # 5 ms


def load(file):
    x, sr = sf.read(file, always_2d=True)
    x = np.repeat(x, 2, 1) if x.shape[1] == 1 else x[:, :2]
    return x if sr == SR else resample_poly(x, SR // 100, sr // 100, axis=0)


def low(x, f):
    return sosfilt(butter(2, f, "lowpass", fs=SR, output="sos"), x, axis=0)


def spectrum(x):
    m = x.mean(1)
    size = 2048
    n = (len(m) - size) // HOP
    w = np.hanning(size)
    return np.stack([np.abs(np.fft.rfft(m[i * HOP : i * HOP + size] * w)) for i in range(n)]), np.fft.rfftfreq(size, 1 / SR)


def onsets(s):
    flux = np.maximum(0, np.diff(np.log1p(s * 20), axis=0)).sum(1)
    flux = np.concatenate([[0], flux])
    k = 200
    return np.maximum(0, flux - np.convolve(np.pad(flux, k // 2, "edge"), np.ones(k) / k, "same")[k // 2 : k // 2 + len(flux)])


def grid(env, bpms):
    """The tempo and first beat (seconds) whose beats catch the most onsets."""
    best = (-1.0, 0.0, 0.0)
    soft = np.convolve(env, np.hanning(7) / 4, "same")
    for bpm in bpms:
        step = 60 / bpm / (HOP / SR)
        for phase in np.arange(0, step, 1.0):
            at = np.arange(phase, len(soft) - 1, step).round().astype(int)
            v = soft[at].mean()
            if v > best[0]:
                best = (v, bpm, phase * HOP / SR)
    return best


def bars(s, f, beat0):
    """One colour vector a beat: 24 bands of level and 12 of harmony."""
    per = BEAT / (HOP / SR)
    edges = np.geomspace(40, 14000, 25)
    bands = np.stack([np.log1p(s[:, (f >= a) & (f < b)].sum(1) * 5) if ((f >= a) & (f < b)).any() else np.zeros(len(s)) for a, b in zip(edges, edges[1:])], 1)
    use = (f > 100) & (f < 2000)
    pc = np.round(12 * np.log2(f[use] / 440)).astype(int) % 12
    chroma = np.stack([s[:, use][:, pc == k].sum(1) for k in range(12)], 1)
    chroma /= chroma.sum(1, keepdims=True) + 1e-9
    first = beat0 / (HOP / SR)
    n = int((len(s) - first) / per)
    cut = lambda m, i: m[int(first + i * per) : int(first + (i + 1) * per)].mean(0)
    return np.stack([cut(bands, i) for i in range(n)]), np.stack([cut(chroma, i) for i in range(n)])


def alike(b, c, i, j, beats):
    """How alike the music is after beat i and after beat j, 0 to 1."""
    if min(i, j) < 0 or max(i, j) + beats > len(b):
        return -1.0
    x, y = b[i : i + beats].ravel() - b.mean(), b[j : j + beats].ravel() - b.mean()
    p, q = c[i : i + beats].ravel(), c[j : j + beats].ravel()
    cos = lambda u, v: float(u @ v / (np.linalg.norm(u) * np.linalg.norm(v) + 1e-9))
    return 0.5 * cos(x, y) + 0.5 * cos(p, q)


NAMES = ["A", "A#", "B", "C", "C#", "D", "D#", "E", "F", "F#", "G", "G#"]
# How much each note of a key is used (Krumhansl and Kessler).
MAJOR = np.array([6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88])
MINOR = np.array([6.33, 2.68, 3.52, 5.38, 2.60, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17])


def key_of(x):
    """The key, and the semitones from it to C major or A minor."""
    m = x.mean(1)
    size = 32768  # fine enough to tell low notes apart
    s = sum(np.abs(np.fft.rfft(m[i : i + size] * np.hanning(size))) for i in range(0, len(m) - size, size // 2))
    f = np.fft.rfftfreq(size, 1 / SR)
    c = np.zeros(12)
    for k in range(-24, 25):
        f0 = 440 * 2 ** (k / 12)
        c[k % 12] += np.sqrt(np.mean(s[(f > f0 * 2 ** (-0.25 / 12)) & (f < f0 * 2 ** (0.25 / 12))] ** 2))
    fits = [(np.corrcoef(np.roll(t, k), c)[0, 1], k, name, home) for t, name, home in ((MAJOR, "major", 3), (MINOR, "minor", 0)) for k in range(12)]
    _, k, name, home = max(fits)
    return f"{NAMES[k]} {name}", (home - k + 6) % 12 - 6


def make_loop(job):
    x = load(job["in"])
    s, f = spectrum(x)
    env = onsets(s)
    _, bpm, _ = grid(env, np.arange(112, 128.01, 0.5))
    _, bpm, _ = grid(env, np.arange(bpm - 0.6, bpm + 0.61, 0.02))
    ratio = 120 / bpm
    if abs(bpm - 120) > 6:
        raise SystemExit(f"the track is at {bpm:.1f} beats a minute, not 120")
    key, shift = key_of(x)
    # Further than this and it starts to sound processed.
    shift = shift if abs(shift) <= 3 else 0
    up = 2 ** (shift / 12)
    if abs(bpm - 120) > 0.03 or shift:
        with tempfile.TemporaryDirectory() as d:
            a, b = os.path.join(d, "a.wav"), os.path.join(d, "b.wav")
            sf.write(a, x, SR, subtype="FLOAT")
            subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-i", a, "-af", f"asetrate={round(SR * up)},aresample={SR},atempo={ratio * SR / round(SR * up):.8f}" if shift else f"atempo={ratio:.8f}", "-c:a", "pcm_f32le", b], check=True)
            x = load(b)
        s, f = spectrum(x)
        env = onsets(s)
    _, _, beat0 = grid(env, [120.0])
    b, c = bars(s, f, beat0)
    # The bar starts where the harmony changes and the low end hits.
    turn = np.concatenate([[0], np.abs(np.diff(c, axis=0)).sum(1)])
    deep = b[:, :6].mean(1)
    z = lambda v: (v - v.mean()) / (v.std() + 1e-9)
    hit = z(turn) + 0.5 * z(deep)
    phase = int(np.argmax([hit[k::4].mean() for k in range(4)]))
    # The longest loop whose end runs cleanly into its start, or failing that
    # the cleanest.
    best = None
    for length in (32, 28, 24, 20, 16):
        starts = [phase + bar * 4 for bar in range(14) if phase + (bar + length) * 4 + 4 <= len(b)]
        if not starts:
            continue
        join, i = max((alike(b, c, i, i + length * 4, 4), i) for i in starts)
        if best is None or join > best[0]:
            best = (join, i, length)
        if join >= 0.92:
            best = (join, i, length)
            break
    if best is None:
        raise SystemExit("too short for a loop")
    join, i, length = best
    a = int(round((beat0 + i * BEAT) * SR))
    n = int(length * BAR * SR)
    fade = int(0.09 * SR)
    # A hair before the beat, so no attack is clipped.
    a = max(0, a - int(0.006 * SR))
    y = x[a : a + n].copy()
    w = np.linspace(0, 1, fade)[:, None]
    y[:fade] = y[:fade] * np.sin(w * np.pi / 2) + x[a + n : a + n + fade] * np.cos(w * np.pi / 2)
    # Wrapped around, so the filter leaves the join alone.
    wrap = SR
    z3 = np.concatenate([y[-wrap:], y, y[:wrap]])
    y = tone(z3, np.ones(len(z3), bool))[wrap:-wrap]
    y *= 10 ** (-18 / 20) / np.sqrt(np.mean(y**2))
    peak = np.abs(y).max()
    y = np.tanh(y * 1.4) / 1.4 if peak > 0.7 else y
    level = [float(20 * np.log10(np.sqrt(np.mean(y[k : k + int(8 * SR)] ** 2)) + 1e-9)) for k in range(0, n - int(4 * SR), int(8 * SR))]
    os.makedirs(os.path.dirname(job["out"]), exist_ok=True)
    sf.write(job["out"], y, SR, subtype="PCM_16")
    print(json.dumps({"bpm": round(float(bpm), 2), "bars": length, "seconds": n / SR, "from": round(a / SR, 2), "join": round(join, 3), "levels": [round(v, 1) for v in level], "key": key, "moved": shift, "now": key_of(y)[0]}))


def smooth(x, up, down):
    """One-pole smoothing, with its own speed each way."""
    out = np.empty_like(x)
    y = x[0]
    # Control curves only need a point a millisecond.
    for i, v in enumerate(x):
        y += (v - y) * (up if v > y else down)
        out[i] = y
    return out


def mix(job):
    length = job["seconds"]
    loop = job.get("loop", False)
    n = int(round(length * SR))
    tracks = {k: load(v) for k, v in job["tracks"].items()}

    def play(name, start, count):
        t = tracks[name]
        return t[(start + np.arange(count)) % len(t)]

    if loop:
        name = job["plan"][0]["track"]
        t = tracks[name]
        s, f = spectrum(np.concatenate([t, t[: int(BAR * 2 * SR)]]))
        b, c = bars(s, f, 0.0)
        beats, turn = len(t) // int(BEAT * SR), int(round(length / BEAT))
        # Start on the bar where jumping back from the end is least heard.
        p = max(range(0, beats, 4), key=lambda i: alike(b, c, i, (i + turn) % beats, 4))
        fade = int(0.09 * SR)
        x = play(name, p * int(BEAT * SR), n + fade).copy()
        w = np.linspace(0, 1, fade)[:, None]
        x[:fade] = x[:fade] * np.sin(w * np.pi / 2) + x[n : n + fade] * np.cos(w * np.pi / 2)
        x = x[:n]
        join = alike(b, c, p, (p + turn) % beats, 4)
    else:
        join = None
        x = np.zeros((n, 2))
        plan = job["plan"]
        tail = int(0.4 * SR)
        for i, part in enumerate(plan):
            a = int(round(part["at"] * SR))
            z = int(round(plan[i + 1]["at"] * SR)) if i + 1 < len(plan) else n
            y = play(part["track"], 0, min(n, z + tail) - a).copy()
            if z < n:
                y[z - a :] *= np.linspace(1, 0, len(y) - (z - a))[:, None] ** 1.5
            x[a : a + len(y)] += y

    # Control curves, a point a millisecond. A loop is worked out over three
    # turns and the middle one kept, so it wraps as well.
    ms = int(round(length * 1000))
    turns = 3 if loop else 1
    hold, gain, talk, clip = (np.full(ms * turns, v, dtype=np.float64) for v in (0.0, 0.0, 1.0, 1.0))
    at = lambda sec: max(0, int(round(sec * 1000)))
    most, least = (0.5, 0.05) if loop else (0.72, 0.12)
    for k in range(turns):
        off = k * length
        for q in job["segments"]:
            if q["kind"] != "question":
                continue
            a, z = at(off + q["at"]), at(off + q["at"] + q["reveal"])
            hold[a:z] = most + (least - most) * np.linspace(0, 1, z - a) ** 1.4
            gain[max(0, z - int(BEAT * 1000)) : z] = -9.0
        for a, z in job.get("voice", []):
            talk[at(off + a - 0.14) : at(off + z + 0.12)] = 0.0
        for a, z in job.get("clips", []):
            clip[at(off + a - 0.15) : at(off + z + 0.1)] = 0.0
    hold = smooth(hold, 1 / 120, 1 / 12)
    gain = smooth(gain, 1 / 6, 1 / 45)
    talk = smooth(talk, 1 / 420, 1 / 45)
    clip = smooth(clip, 1 / 100, 1 / 30)
    mid = slice(ms, ms * 2) if loop else slice(0, ms)
    t = np.arange(n) / SR * 1000
    full = lambda v: np.interp(t, np.arange(ms), v[mid])[:, None]
    hold, gain, talk, clip = full(hold), full(gain), full(talk), full(clip)

    # Held back: the top comes off and the low end stays, like a band playing
    # softly. Filtered both ways in time, so the two versions stay in step.
    wrap = int(SR)
    wide = np.concatenate([x[-wrap:], x, x[:wrap]]) if loop else np.pad(x, ((wrap, wrap), (0, 0)))
    dark = sosfiltfilt(butter(1, 900, "lowpass", fs=SR, output="sos"), wide, axis=0)[wrap:-wrap]
    x = x * (1 - hold) + (dark * 0.85 + x * 0.12) * hold

    free = (talk[:, 0] > 0.95) & (clip[:, 0] > 0.95)
    x *= 10 ** (gain / 20)
    level = np.sqrt(np.mean(x[free] ** 2)) if free.mean() > 0.03 else np.sqrt(np.mean(x**2))
    # Lowered on 2026-12-16, after the person found it loud: about 19 dB under
    # the host, and a little less on its own so it doesn't jump back up.
    x *= 10 ** (-23 / 20) / level
    x *= 10 ** (-16.5 * (1 - talk) / 20) * clip
    x = np.tanh(x * 1.6) / 1.6
    if loop:
        x = np.roll(x, -int(round(job.get("shift", 0) * SR)), axis=0)
    else:
        f = int(0.8 * SR)
        x[-f:] *= np.linspace(1, 0, f)[:, None] ** 1.5
    os.makedirs(os.path.dirname(job["out"]), exist_ok=True)
    sf.write(job["out"], x, SR, subtype="PCM_16")
    print(json.dumps({"out": job["out"], "seconds": round(len(x) / SR, 3), "peak": round(float(np.abs(x).max()), 3), **({"join": round(join, 3)} if loop else {})}))


job = json.load(sys.stdin)
make_loop(job) if job["do"] == "loop" else mix(job)

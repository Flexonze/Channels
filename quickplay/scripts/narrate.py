"""Records the host's lines with Ming-3.0-tts, an open voice model (MIT) that
runs on this Mac, or finishes takes recorded elsewhere (scripts/lib/eleven.ts).

Each line gets a few takes. Whisper writes down what it hears in each, and the
liveliest take that says the right words is kept, the way an editor would.

Reads a job as JSON on stdin:
  {"model": "...", "voice": "US_James", "takes": 2, "lines": [{"text": "...", "out": "/path.wav"}]}
A line with "files" uses those recordings as its takes and the model isn't loaded.
A line's "show" is how it's written on screen, when that differs from how it's
read out. Writes a WAV per line, with a .json beside it: seconds, turn (when
the second sentence starts), words (each word on screen and when it's said,
for the captions) and what Whisper heard.
Needs the project virtualenv (see CLAUDE.md). scripts/lib/voice.ts calls it.
"""

import difflib
import json
import os
import re
import sys
import warnings

warnings.filterwarnings("ignore")
os.environ.setdefault("TOKENIZERS_PARALLELISM", "false")

import mlx.core as mx
import mlx_whisper
import numpy as np
import soundfile as sf
from scipy.signal import butter, resample_poly, sosfilt

WHISPER = "mlx-community/whisper-small-mlx"
TARGET_RMS = 10 ** (-19 / 20)
PEAK = 10 ** (-1.5 / 20)


def loudness(x, sr):
    """Level of each 20 ms, as RMS."""
    n = int(0.02 * sr)
    k = len(x) // n
    return np.sqrt(np.mean(x[: k * n].reshape(k, n) ** 2, axis=1) + 1e-12), n


def tidy(x, sr):
    """Trim the ends, take out rumble, even the level gently, soften the edges."""
    x = sosfilt(butter(2, 75, "highpass", fs=sr, output="sos"), x)
    lv, n = loudness(x, sr)
    loud = np.where(lv > max(0.008, lv.max() * 0.04))[0]
    if len(loud) == 0:
        raise ValueError("silent")
    x = x[max(0, loud[0] * n - int(0.04 * sr)) : min(len(x), (loud[-1] + 1) * n + int(0.12 * sr))]
    # A light 2:1 compressor, slow enough to leave the delivery alone.
    lv, n = loudness(x, sr)
    ref = np.sqrt(np.mean(lv[lv > lv.max() * 0.1] ** 2))
    gain = np.where(lv > ref, (ref / lv) ** 0.5, 1.0)
    gain = np.convolve(np.pad(gain, 4, "edge"), np.ones(9) / 9, "valid")
    x = x * np.interp(np.arange(len(x)), (np.arange(len(gain)) + 0.5) * n, gain)
    lv, _ = loudness(x, sr)
    x = x * (TARGET_RMS / np.sqrt(np.mean(lv[lv > lv.max() * 0.1] ** 2)))
    knee = PEAK * 0.75
    over = np.abs(x) > knee
    x[over] = np.sign(x[over]) * (knee + (PEAK - knee) * np.tanh((np.abs(x[over]) - knee) / (PEAK - knee)))
    a, b = int(0.01 * sr), int(0.06 * sr)
    x[:a] *= np.linspace(0, 1, a)
    x[-b:] *= np.linspace(1, 0, b) ** 2
    return x


def movement(x, sr):
    """How far the pitch travels, in semitones: flat reading scores low."""
    y = resample_poly(x, 1, max(1, round(sr / 11025)))
    r = sr / max(1, round(sr / 11025))
    n, hop, out = int(0.045 * r), int(0.015 * r), []
    for i in range(0, len(y) - n, hop):
        w = y[i : i + n] - np.mean(y[i : i + n])
        if np.sqrt(np.mean(w**2)) < 0.02:
            continue
        c = np.correlate(w, w, "full")[n - 1 :]
        lo, hi = int(r / 380), int(r / 70)
        k = lo + int(np.argmax(c[lo:hi]))
        if c[k] > 0.5 * c[0]:
            out.append(r / k)
    if len(out) < 6:
        return 0.0
    st = 12 * np.log2(np.array(out) / np.median(out))
    st = st[np.abs(st) < 12]
    return float(np.percentile(st, 92) - np.percentile(st, 8))


UNITS = "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen".split()
TENS = "x x twenty thirty forty fifty sixty seventy eighty ninety".split()


def say(n):
    if n < 20:
        return UNITS[n]
    if n < 100:
        return TENS[n // 10] + (UNITS[n % 10] if n % 10 else "")
    if 1100 <= n < 2000 and n % 100:
        return say(n // 100) + say(n % 100)
    if n < 1000:
        return UNITS[n // 100] + "hundred" + (say(n % 100) if n % 100 else "")
    return say(n // 1000) + "thousand" + (say(n % 1000) if n % 1000 else "")


def plain(s):
    s = re.sub(r"\d+", lambda m: say(int(m[0])) if int(m[0]) < 1_000_000 else m[0], s.replace(",", "").lower())
    return re.sub(r"[^a-z]", "", s.replace("&", "and").replace("okay", "ok"))


def listen(x, sr):
    y = resample_poly(x, 160, sr // 100).astype(np.float32)
    r = mlx_whisper.transcribe(y, path_or_hf_repo=WHISPER, language="en", temperature=0.0, condition_on_previous_text=False, word_timestamps=True)
    return r["text"].strip(), [w for s in r["segments"] for w in s.get("words", [])]


def turn(text, words):
    """When the second sentence starts, in seconds."""
    m = re.search(r"[.!?:]\s+(?=\S)", text)
    if not m or not words:
        return None
    first = len(plain(text[: m.start()]))
    seen = 0
    for w in words:
        if seen >= first * 0.8 and seen > 0:
            return float(w["start"])
        seen += len(plain(w["word"]))
    return None


def timed(show, words, seconds):
    """When each word on screen is said, in seconds. Whisper may have spelled a
    name its own way, so the two are lined up letter by letter, and a word it
    missed gets a time between its neighbours."""
    tokens = show.split()
    letters, starts = "", []
    for k in tokens:
        starts.append(len(letters))
        letters += plain(k)
    heard, when = "", []
    for w in words:
        s = plain(w["word"])
        heard += s
        when += [float(w["start"]) + (float(w["end"]) - float(w["start"])) * i / max(1, len(s)) for i in range(len(s))]
    spots = [(a + i, when[b + i]) for a, b, n in difflib.SequenceMatcher(None, letters, heard, autojunk=False).get_matching_blocks() for i in range(n)]
    if not spots:
        spots = [(0, 0.0)]
    xs, ts = [p for p, _ in spots] + [max(len(letters), spots[-1][0] + 1)], [t for _, t in spots] + [max(seconds, spots[-1][1])]
    at = np.maximum.accumulate(np.interp(starts, xs, ts))
    return [[k, round(float(t), 3)] for k, t in zip(tokens, at)]


def main():
    job = json.load(sys.stdin)
    model = None
    if any("files" not in line for line in job["lines"]):
        from mlx_audio.tts.utils import load_model

        model = load_model(job["model"])
    for line in job["lines"]:
        want = plain(line["text"])
        files = line.get("files")
        best = None
        for take in range(len(files) if files else job.get("takes", 2) + 2):
            if files:
                raw, sr = sf.read(files[take], always_2d=True)
                raw = raw.mean(axis=1)
            else:
                # Two spare takes, only for a line that hasn't come out right yet.
                if take >= job.get("takes", 2) and best and best["match"] > 0.8:
                    break
                mx.random.seed(11 + take * 17)
                sr = model.sample_rate
                raw = np.concatenate([np.array(r.audio, dtype=np.float64).reshape(-1) for r in model.generate(text=line["text"], voice=job["voice"])])
            try:
                x = tidy(raw, sr)
            except ValueError:
                continue
            heard, words = listen(x, sr)
            match = difflib.SequenceMatcher(None, want, plain(heard)).ratio()
            # A take that trails off into nothing runs long for its words.
            slow = len(x) / sr / max(1.2, len(line["text"]) / 13)
            score = min(match, 0.92) * 10 + min(movement(x, sr), 14) * 0.12 - max(0, slow - 1.4) * 4
            if best is None or score > best["score"]:
                best = {"score": score, "match": match, "moves": movement(x, sr), "sr": sr, "x": x, "heard": heard, "turn": turn(line["text"], words), "words": timed(line.get("show", line["text"]), words, len(x) / sr), "take": take}
        if best is None:
            raise SystemExit(f"no usable take of: {line['text']}")
        os.makedirs(os.path.dirname(line["out"]), exist_ok=True)
        sf.write(line["out"], best["x"], best["sr"], subtype="PCM_16")
        info = {"seconds": round(len(best["x"]) / best["sr"], 3), "moves": round(best["moves"], 1), "turn": best["turn"], "show": line.get("show", line["text"]), "words": best["words"], "heard": best["heard"], "match": round(best["match"], 2), "take": best["take"]}
        with open(re.sub(r"\.wav$", ".json", line["out"]), "w") as f:
            json.dump(info, f)
        print(json.dumps({"out": line["out"], **info}), flush=True)


main()

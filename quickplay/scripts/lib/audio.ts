import {execFileSync, spawnSync} from 'node:child_process';
import fs from 'node:fs';
import {fail} from './util';

// YouTube plays everything back near -14 LUFS.
export const LOUDNESS = -14;
// The master must end at or below this true peak. qa fails above -0.5, so
// this leaves room for players that decode the AAC slightly hotter.
const PEAK_MAX = -1;

// Integrated loudness (LUFS) and true peak (dBTP). ffmpeg prints the ebur128
// summary on stderr; earlier lines are running values from the start of the
// file, so take the last match. framelog=quiet drops those running lines: ten a
// second, they passed Node's 1 MB limit on the first 16 minute video
// (2026-12-22) and cut off the summary, so its peak came back as NaN.
export const loudnessOf = (file: string) => {
  const r = spawnSync('ffmpeg', ['-nostats', '-i', file, '-filter_complex', 'ebur128=peak=true:framelog=quiet', '-f', 'null', '-'], {encoding: 'utf8', maxBuffer: 1 << 26});
  const text = r.stderr ?? '';
  const lastOf = (re: RegExp) => Number([...text.matchAll(re)].pop()?.[1]);
  const [I, peak] = [lastOf(/I:\s+(-?[\d.]+) LUFS/g), lastOf(/Peak:\s+(-?[\d.]+) dBFS/g)];
  // Never a NaN: every comparison with one is false, so it reads as in range.
  if (!Number.isFinite(I) || !Number.isFinite(peak)) throw new Error(`could not measure the loudness of ${file} (loudness ${I}, peak ${peak})${r.error ? `: ${r.error.message}` : ''}`);
  return {I, peak};
};

// Apple's AAC encoder (macOS only). ffmpeg's own encoder smears transients:
// on 2026-11-24-movies it missed the source by more than 0.4 at 211 spots,
// one on nearly every timer tick, with spikes reaching +5.7 dBTP after a
// -1.5 dB limiter. Apple's missed at 5 and overshot by 0.7 dB.
let aacEncoder: string | undefined;
const encoder = () =>
  (aacEncoder ??= /\baac_at\b/.test(spawnSync('ffmpeg', ['-hide_banner', '-encoders'], {encoding: 'utf8'}).stdout) ? 'aac_at' : 'aac');

// One fixed gain sets the loudness, then a lookahead limiter, run at 4x the
// sample rate so it also catches peaks between samples, holds the sfx stings
// and whooshes under the ceiling. This replaced single-pass loudnorm, whose
// slow gain riding let a sting over music reach +0.1 dBFS.
const encode = (raw: string, file: string, gainDb: number, ceilingDb: number) => {
  const limit = Math.pow(10, ceilingDb / 20).toFixed(4);
  const af = `volume=${gainDb.toFixed(2)}dB,aresample=192000,alimiter=limit=${limit}:level=false:latency=true,aresample=48000`;
  execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-i', raw, '-c:v', 'copy', '-af', af, '-c:a', encoder(), '-b:a', '192k', '-movflags', '+faststart', file]);
};

// The limiter ceiling starts here and is never raised above it. AAC adds
// about 0.7 dB of peak on top, which lands near -1.3 dBTP.
const START_CEILING = -2;
const TRIES = 6;

// Master a raw render to LOUDNESS with its true peak under PEAK_MAX. AAC
// encoding can push peaks back up and heavy limiting can pull the loudness
// down, so measure the result and correct until both are in range.
export const master = (raw: string, file: string) => {
  const src = loudnessOf(raw);
  let gain = LOUDNESS - src.I;
  let ceiling = START_CEILING;
  const tries: string[] = [];
  for (let attempt = 1; attempt <= TRIES; attempt++) {
    encode(raw, file, gain, ceiling);
    const out = loudnessOf(file);
    tries.push(`gain ${gain.toFixed(1)} dB, ceiling ${ceiling.toFixed(1)} dB -> ${out.I} LUFS, ${out.peak} dBTP`);
    const peakOk = out.peak <= PEAK_MAX;
    const loudOk = Math.abs(out.I - LOUDNESS) <= 0.5;
    if (peakOk && loudOk) {
      fs.rmSync(raw);
      return out;
    }
    // Move the ceiling toward a peak 0.3 dB under the limit, in both
    // directions: a ceiling that only goes down turns every later try's
    // extra gain into limiting, and the loudness never catches up.
    ceiling = Math.min(START_CEILING, ceiling + (PEAK_MAX - 0.3 - out.peak));
    if (!loudOk) gain += LOUDNESS - out.I;
  }
  return fail(`mastering ${file} missed ${LOUDNESS} LUFS / ${PEAK_MAX} dBTP after ${TRIES} tries (${encoder()}):\n  ${tries.join('\n  ')}\nThe raw render is kept at ${raw}`);
};

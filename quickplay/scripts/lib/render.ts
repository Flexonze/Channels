import {execFileSync} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {bundle} from '@remotion/bundler';
import {makeCancelSignal, renderMedia, renderStill, selectComposition} from '@remotion/renderer';
import type {VideoConfig} from 'remotion';
import {longTimeline, shortTimeline} from '../../src/episode/timeline';
import type {ShortKind} from '../../src/episode/types';
import {master} from './audio';
import {episodeDir, EpisodeFile} from './data';
import {writeScore} from './score';
import {PUBLIC, ROOT} from './util';

// Remotion serves files from one public dir. Each render gets a small
// staging dir with the shared assets plus this episode's files at ep/,
// so the bundle never copies other episodes.
const STAND_IN = 'audio/music/pixel-peeker-polka-faster.mp3'; // for stills of an episode whose music isn't written yet
const stage = (ep: EpisodeFile) => {
  const dir = path.join(episodeDir(ep.id), '.stage');
  fs.rmSync(dir, {recursive: true, force: true});
  fs.mkdirSync(path.join(dir, 'audio', 'music'), {recursive: true});
  fs.cpSync(path.join(PUBLIC, 'audio', 'sfx'), path.join(dir, 'audio', 'sfx'), {recursive: true});
  fs.cpSync(path.join(PUBLIC, 'brand'), path.join(dir, 'brand'), {recursive: true});
  fs.copyFileSync(path.join(PUBLIC, STAND_IN), path.join(dir, STAND_IN));
  const assets = path.join(episodeDir(ep.id), 'assets');
  if (fs.existsSync(assets)) fs.cpSync(assets, path.join(dir, 'ep'), {recursive: true});
  return dir;
};

// Same paging as src/compositions/Sheet.tsx (not imported: it loads fonts at import time).
const sheetPages = (ep: EpisodeFile) => Math.ceil(ep.questions.length / (ep.questions[0]?.media.kind === 'screens' ? 12 : 20));

export const bundleFor = async (ep: EpisodeFile) => bundle({entryPoint: path.join(ROOT, 'src', 'index.ts'), publicDir: stage(ep)});

export const cleanup = (ep: EpisodeFile) => fs.rmSync(path.join(episodeDir(ep.id), '.stage'), {recursive: true, force: true});

export const renderSheet = async (ep: EpisodeFile) => {
  const serveUrl = await bundleFor(ep);
  const out = path.join(episodeDir(ep.id), 'review');
  fs.mkdirSync(out, {recursive: true});
  const files: string[] = [];
  for (let page = 0; page < sheetPages(ep); page++) {
    const inputProps = {ep, page};
    const composition = await selectComposition({serveUrl, id: 'Sheet', inputProps});
    const file = path.join(out, `sheet-${page + 1}.png`);
    await renderStill({composition, serveUrl, inputProps, output: file});
    files.push(file);
  }
  cleanup(ep);
  return files;
};

// Two browser tabs and Apple's hardware encoder. Rendering on every core is
// faster but runs the fans at full speed for minutes, and someone is often at
// this computer.
const QUIET = {concurrency: 2, hardwareAcceleration: 'if-possible' as const, videoBitrate: '6M'};

// When the Mac falls asleep, the browser that draws the frames dies, and
// Remotion then waits for it forever. qp keeps the Mac awake while it works,
// but a closed lid still wins. So a video is drawn in pieces, each in a new browser, and a piece that
// stands still is drawn again. The sound is made in one go, so it has no joins.
const PIECE = 2700; // frames: 90 seconds
const STALL = 45_000;
const TRIES = 6;

type Signal = ReturnType<typeof makeCancelSignal>['cancelSignal'];
const unstuck = async (name: string, render: (alive: (at: number) => void, cancelSignal: Signal) => Promise<unknown>) => {
  for (let attempt = 1; ; attempt++) {
    const {cancelSignal, cancel} = makeCancelSignal();
    let seen = -1;
    let last = Date.now();
    let watch: NodeJS.Timeout | undefined;
    const stalled = new Promise<never>((_, reject) => {
      watch = setInterval(() => {
        if (Date.now() - last < STALL) return;
        cancel();
        reject(new Error(`stood still at ${Math.round(seen)}`));
      }, 2000);
    });
    const running = render((at) => {
      if (at === seen) return;
      seen = at;
      last = Date.now();
    }, cancelSignal);
    running.catch(() => undefined); // a cancelled render may reject after we've moved on
    try {
      await Promise.race([running, stalled]);
      return;
    } catch (e) {
      if (attempt >= TRIES) throw e;
      console.log(`  ${name}: ${(e as Error).message.split('\n')[0]}. Drawing it again (try ${attempt + 1} of ${TRIES}).`);
    } finally {
      clearInterval(watch);
    }
  }
};

// Draws a composition into one lossless-sound .mov.
const draw = async (name: string, composition: VideoConfig, serveUrl: string, inputProps: Record<string, unknown>, parts: string, raw: string) => {
  fs.mkdirSync(parts, {recursive: true});
  const total = composition.durationInFrames;
  const common = {composition, serveUrl, inputProps, overwrite: true, concurrency: QUIET.concurrency};
  const files: string[] = [];
  const count = Math.ceil(total / PIECE);
  for (let i = 0; i < count; i++) {
    const file = path.join(parts, `${name}-${String(i).padStart(2, '0')}.mp4`);
    const frameRange: [number, number] = [i * PIECE, Math.min(total, (i + 1) * PIECE) - 1];
    await unstuck(`${name} ${i + 1}/${count}`, (alive, cancelSignal) =>
      renderMedia({...common, ...QUIET, codec: 'h264', muted: true, frameRange, outputLocation: file, cancelSignal, onProgress: ({renderedFrames, encodedFrames}) => alive(renderedFrames + encodedFrames)}),
    );
    files.push(file);
    if (count > 1) console.log(`  ${name}: ${i + 1} of ${count} pieces`);
  }
  const sound = path.join(parts, `${name}.wav`);
  await unstuck(`${name} sound`, (alive, cancelSignal) => renderMedia({...common, codec: 'wav', outputLocation: sound, cancelSignal, onProgress: ({renderedFrames, progress}) => alive(renderedFrames + progress)}));
  const list = path.join(parts, `${name}.txt`);
  fs.writeFileSync(list, files.map((f) => `file '${f}'`).join('\n') + '\n');
  execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', list, '-i', sound, '-map', '0:v', '-map', '1:a', '-c', 'copy', '-shortest', raw]);
};

export type Only = 'long' | 'shorts' | 'thumbs' | ShortKind;

export const renderEpisode = async (ep: EpisodeFile, only?: Only) => {
  if (!ep.mode) throw new Error(`${ep.id} was made before the weekday games and its scenes are gone; it can't be rendered again`);
  // Always written fresh: it follows the timeline to the frame, and any change
  // to a question or a line moves that.
  if (only !== 'thumbs') writeScore(ep);
  const serveUrl = await bundleFor(ep);
  const out = path.join(episodeDir(ep.id), 'out');
  fs.mkdirSync(out, {recursive: true});
  const parts = path.join(episodeDir(ep.id), '.parts');
  const shorts = (ep.shorts ?? []).map((s) => s.kind);
  const videos: {id: 'Long' | 'Short'; short?: ShortKind; name: string}[] = [
    ...(!only || only === 'long' ? [{id: 'Long' as const, name: 'long'}] : []),
    ...shorts.filter((k) => !only || only === 'shorts' || only === k).map((k) => ({id: 'Short' as const, short: k, name: `short-${k}`})),
  ];
  try {
    for (const v of videos) {
      const inputProps = {ep, ...(v.short ? {short: v.short} : {})};
      const composition = await selectComposition({serveUrl, id: v.id, inputProps});
      const file = path.join(out, `${v.name}.mp4`);
      // Lossless audio in the raw render (PCM needs a .mov), so the AAC
      // encode in master() is the only lossy step.
      const raw = file.replace(/\.mp4$/, '.raw.mov');
      const started = Date.now();
      await draw(v.name, composition, serveUrl, inputProps, parts, raw);
      const {I, peak} = master(raw, file);
      console.log(`${file} (${(composition.durationInFrames / 30).toFixed(1)} s video, ${I} LUFS, peak ${peak} dBTP, rendered in ${Math.round((Date.now() - started) / 1000)} s)`);
    }
    if (!only || only === 'thumbs' || only === 'long') await still(serveUrl, 'Thumbnail', {ep}, path.join(out, 'thumb.png'));
    for (const k of shorts.filter((x) => !only || only === 'thumbs' || only === 'shorts' || only === x)) await still(serveUrl, 'ShortThumbnail', {ep, short: k}, path.join(out, `thumb-${k}.png`));
    console.log(`${out}/thumb*.png`);
  } finally {
    cleanup(ep);
    fs.rmSync(parts, {recursive: true, force: true});
  }
};

// Finishes videos whose render is done but whose mastering failed: the raw
// render is kept then (out/<name>.raw.mov), and drawing it again takes up to
// 40 minutes. Refuses one that no longer fits the episode.
export const masterKept = (ep: EpisodeFile) => {
  const out = path.join(episodeDir(ep.id), 'out');
  const frames: Record<string, number> = {long: longTimeline(ep).duration, ...Object.fromEntries((ep.shorts ?? []).map((s) => [`short-${s.kind}`, shortTimeline(ep, s).duration]))};
  const kept = Object.keys(frames).filter((n) => fs.existsSync(path.join(out, `${n}.raw.mov`)));
  if (!kept.length) throw new Error(`${ep.id} has no unmastered render in ${out}`);
  for (const name of kept) {
    const raw = path.join(out, `${name}.raw.mov`);
    const seconds = Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', raw]).toString());
    if (Math.abs(seconds - frames[name] / 30) > 0.6) throw new Error(`${raw} is ${seconds.toFixed(1)} s and the episode now wants ${(frames[name] / 30).toFixed(1)} s, so it has to be rendered again`);
    const file = path.join(out, `${name}.mp4`);
    const {I, peak} = master(raw, file);
    console.log(`${file} (mastered from the kept render, ${I} LUFS, peak ${peak} dBTP)`);
  }
};

const still = async (serveUrl: string, id: string, inputProps: Record<string, unknown>, output: string) => {
  const composition = await selectComposition({serveUrl, id, inputProps});
  await renderStill({composition, serveUrl, inputProps, output});
};

// Stills of chosen frames, for checking a layout without a full render.
export const renderFrames = async (ep: EpisodeFile, what: 'long' | 'thumbs' | ShortKind, frames: number[]) => {
  const serveUrl = await bundleFor(ep);
  const out = path.join(episodeDir(ep.id), 'review');
  fs.mkdirSync(out, {recursive: true});
  const files: string[] = [];
  try {
    if (what === 'thumbs') {
      files.push(path.join(out, 'thumb.png'));
      await still(serveUrl, 'Thumbnail', {ep}, files[0]);
      for (const s of ep.shorts ?? []) {
        files.push(path.join(out, `thumb-${s.kind}.png`));
        await still(serveUrl, 'ShortThumbnail', {ep, short: s.kind}, files[files.length - 1]);
      }
      return files;
    }
    const inputProps = {ep, ...(what === 'long' ? {} : {short: what})};
    const composition = await selectComposition({serveUrl, id: what === 'long' ? 'Long' : 'Short', inputProps});
    for (const frame of frames) {
      const file = path.join(out, `${what}-frame-${frame}.png`);
      await renderStill({composition, serveUrl, inputProps, frame: Math.min(frame, composition.durationInFrames - 1), output: file});
      files.push(file);
    }
  } finally {
    cleanup(ep);
  }
  return files;
};
